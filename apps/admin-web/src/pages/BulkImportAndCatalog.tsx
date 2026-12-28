import { useEffect, useState } from 'react';
import {
  Plus, Trash2, Upload, Download, FileSpreadsheet, CheckCircle2, AlertTriangle, Package, Layers,
} from 'lucide-react';
import { api, API_BASE, getToken, formatINR, resolveAsset } from '../lib/api';
import { StatusBadge } from '../components/UI';

export function CategoriesView({ notify }: { notify: (msg: string, type?: 'ok' | 'err') => void }) {
  const [cats, setCats] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  async function load() { setCats(await api('/categories?includeInactive=true')); }
  useEffect(() => { load(); }, []);

  async function addCat(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/categories', { method: 'POST', body: JSON.stringify({ name, imageUrl: imageUrl || null }) });
      setName(''); setImageUrl('');
      notify('Category added!');
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function delCat(id: string) {
    await api(`/categories/${id}`, { method: 'DELETE' });
    notify('Category removed');
    load();
  }

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold">Global Product Categories</h2>
      <form onSubmit={addCat} className="rw-card p-5 flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[200px]">
          <label className="text-xs font-semibold text-slate-500 uppercase">Category Name</label>
          <input className="rw-input mt-1" required placeholder="e.g. Organic Produce" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex-1 min-w-[220px]">
          <label className="text-xs font-semibold text-slate-500 uppercase">Image URL (optional)</label>
          <input className="rw-input mt-1" placeholder="https://..." value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
        </div>
        <button className="rw-btn-primary" type="submit"><Plus className="w-4 h-4" /> Add Category</button>
      </form>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cats.map((c) => (
          <div key={c.id} className="rw-card p-4 flex items-center gap-3">
            <img src={resolveAsset(c.imageUrl)} alt={c.name} className="w-12 h-12 rounded-xl object-cover bg-slate-100" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold truncate">{c.name}</p>
              <p className="text-xs text-slate-500">{c._count?.products || 0} products · {c._count?.vendors || 0} shops</p>
            </div>
            <button onClick={() => delCat(c.id)} className="text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProductsView({ approvalsOnly = false, notify }: { approvalsOnly?: boolean; notify: (msg: string, type?: 'ok' | 'err') => void }) {
  const [products, setProducts] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    vendorId: '', categoryId: '', name: '', description: '', brand: '', sku: '',
    regularPrice: '', sellingPrice: '', stockQuantity: '25', unit: 'pcs', imageUrl: '',
    variants: [] as Array<{ name: string; sku: string; regularPrice: string; sellingPrice: string; stockQuantity: string }>,
  });

  async function load() {
    const [p, v, c] = await Promise.all([
      api(approvalsOnly ? '/products?approvalStatus=PENDING' : '/products'),
      api('/vendors'),
      api('/categories'),
    ]);
    setProducts(p);
    setVendors(v);
    setCategories(c);
  }
  useEffect(() => { load(); }, [approvalsOnly]);

  function addVariantRow() {
    setForm((f) => ({
      ...f,
      variants: [...f.variants, { name: '', sku: `${f.sku || 'VAR'}-V${f.variants.length + 1}`, regularPrice: f.regularPrice || '100', sellingPrice: f.sellingPrice || '90', stockQuantity: '20' }],
    }));
  }

  async function createProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/products', {
        method: 'POST',
        body: JSON.stringify({
          vendorId: form.vendorId,
          categoryId: form.categoryId,
          name: form.name,
          description: form.description || null,
          brand: form.brand || null,
          sku: form.sku,
          regularPrice: Number(form.regularPrice),
          sellingPrice: Number(form.sellingPrice),
          stockQuantity: Number(form.stockQuantity),
          unit: form.unit,
          images: form.imageUrl ? [form.imageUrl] : [],
          variants: form.variants.map((v) => ({
            name: v.name,
            sku: v.sku,
            regularPrice: Number(v.regularPrice),
            sellingPrice: Number(v.sellingPrice),
            stockQuantity: Number(v.stockQuantity),
          })),
        }),
      });
      setShowCreate(false);
      notify('Product created successfully!');
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function approveProduct(id: string, status: 'APPROVED' | 'REJECTED') {
    await api(`/products/${id}/approval`, { method: 'PATCH', body: JSON.stringify({ approvalStatus: status }) });
    notify(`Product ${status.toLowerCase()}!`);
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{approvalsOnly ? 'Product Approvals' : 'Products & Variants'}</h2>
          <p className="text-sm text-slate-500">Manage normal products, multi-variant packs, stock & approvals.</p>
        </div>
        {!approvalsOnly && (
          <button className="rw-btn-primary" onClick={() => setShowCreate(!showCreate)}>
            <Plus className="w-4 h-4" /> Add Product
          </button>
        )}
      </div>

      {showCreate && (
        <form onSubmit={createProduct} className="rw-card p-6 space-y-4">
          <h3 className="font-bold flex items-center gap-2"><Package className="w-5 h-5 text-rwBlue" /> Create Product</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select className="rw-input" required value={form.vendorId} onChange={(e) => setForm({ ...form, vendorId: e.target.value })}>
              <option value="">Select Vendor *</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.shopName}</option>)}
            </select>
            <select className="rw-input" required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">Select Category *</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input className="rw-input" required placeholder="Product Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="rw-input" required placeholder="SKU *" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            <input className="rw-input" placeholder="Brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
            <input className="rw-input" required type="number" step="0.01" placeholder="Regular Price (MRP) *" value={form.regularPrice} onChange={(e) => setForm({ ...form, regularPrice: e.target.value })} />
            <input className="rw-input" required type="number" step="0.01" placeholder="Selling Price *" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} />
            <input className="rw-input" required type="number" placeholder="Stock Qty *" value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })} />
            <input className="rw-input" placeholder="Unit (kg/g/L/pcs)" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
            <input className="rw-input sm:col-span-2" placeholder="Image URL" value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
          </div>

          <div className="border-t pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1"><Layers className="w-3.5 h-3.5" /> Product Variants (Optional)</span>
              <button type="button" className="rw-btn-ghost py-1 px-3 text-xs" onClick={addVariantRow}>+ Add Variant</button>
            </div>
            {form.variants.map((v, i) => (
              <div key={i} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <input className="rw-input py-1.5 text-xs" placeholder="Variant (e.g. 500 g)" value={v.name} onChange={(e) => { const arr = [...form.variants]; arr[i].name = e.target.value; setForm({ ...form, variants: arr }); }} />
                <input className="rw-input py-1.5 text-xs" placeholder="SKU" value={v.sku} onChange={(e) => { const arr = [...form.variants]; arr[i].sku = e.target.value; setForm({ ...form, variants: arr }); }} />
                <input className="rw-input py-1.5 text-xs" type="number" placeholder="MRP" value={v.regularPrice} onChange={(e) => { const arr = [...form.variants]; arr[i].regularPrice = e.target.value; setForm({ ...form, variants: arr }); }} />
                <input className="rw-input py-1.5 text-xs" type="number" placeholder="Price" value={v.sellingPrice} onChange={(e) => { const arr = [...form.variants]; arr[i].sellingPrice = e.target.value; setForm({ ...form, variants: arr }); }} />
                <input className="rw-input py-1.5 text-xs" type="number" placeholder="Stock" value={v.stockQuantity} onChange={(e) => { const arr = [...form.variants]; arr[i].stockQuantity = e.target.value; setForm({ ...form, variants: arr }); }} />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="rw-btn-ghost" onClick={() => setShowCreate(false)}>Cancel</button>
            <button type="submit" className="rw-btn-primary">Save Product</button>
          </div>
        </form>
      )}

      <div className="rw-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Shop</th>
              <th className="px-4 py-3">SKU</th>
              <th className="px-4 py-3">Price / Variants</th>
              <th className="px-4 py-3">Stock</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {products.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 flex items-center gap-3">
                  <img src={resolveAsset(p.images?.[0]?.url)} alt="" className="w-10 h-10 rounded-lg object-cover bg-slate-100" />
                  <div>
                    <p className="font-semibold">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.category?.name}</p>
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-600">{p.vendor?.shopName}</td>
                <td className="px-4 py-3 font-mono text-xs">{p.sku}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold">{formatINR(p.sellingPrice)}</p>
                  {p.variants?.length > 0 && <p className="text-xs text-rwBlue">{p.variants.length} variants</p>}
                </td>
                <td className="px-4 py-3">{p.stockQuantity} {p.unit}</td>
                <td className="px-4 py-3"><StatusBadge status={p.approvalStatus} /></td>
                <td className="px-4 py-3 text-right space-x-2">
                  {p.approvalStatus !== 'APPROVED' && (
                    <button className="rw-btn-primary py-1 px-2.5 text-xs" onClick={() => approveProduct(p.id, 'APPROVED')}>Approve</button>
                  )}
                  {p.approvalStatus === 'PENDING' && (
                    <button className="rw-btn-pink py-1 px-2.5 text-xs" onClick={() => approveProduct(p.id, 'REJECTED')}>Reject</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BulkImportView({ notify }: { notify: (msg: string, type?: 'ok' | 'err') => void }) {
  const [vendors, setVendors] = useState<any[]>([]);
  const [vendorId, setVendorId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  async function load() {
    const [v, j] = await Promise.all([api('/vendors'), api('/products/bulk-import/jobs')]);
    setVendors(v);
    if (!vendorId && v[0]) setVendorId(v[0].id);
    setJobs(j);
  }
  useEffect(() => { load(); }, []);

  async function handlePreview() {
    if (!file || !vendorId) return notify('Select a shop and Excel/CSV file first.', 'err');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('vendorId', vendorId);
      const data = await api('/products/bulk-import/preview', { method: 'POST', body: fd });
      setPreview(data);
      notify(`Validated ${data.totalRows} rows (${data.validCount} valid, ${data.invalidCount} invalid)`);
    } catch (e: any) { notify(e.message, 'err'); }
    setBusy(false);
  }

  async function handleExecute() {
    if (!file || !vendorId) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('vendorId', vendorId);
      await api('/products/bulk-import/execute', { method: 'POST', body: fd });
      notify('Background bulk import job started!');
      setPreview(null);
      setTimeout(load, 1500);
    } catch (e: any) { notify(e.message, 'err'); }
    setBusy(false);
  }

  function downloadErrors(jobId: string) {
    fetch(`${API_BASE}/products/bulk-import/jobs/${jobId}/errors`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((r) => r.blob())
      .then((b) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = `import-errors-${jobId.slice(0, 8)}.xlsx`;
        a.click();
      });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Excel Bulk Product Import</h2>
          <p className="text-sm text-slate-500">Download template, preview validation, detect duplicate SKUs & track background import jobs.</p>
        </div>
        <a href={`${API_BASE}/products/bulk-import/template`} className="rw-btn-ghost">
          <Download className="w-4 h-4" /> Download Sample Excel
        </a>
      </div>

      <div className="rw-card p-6 space-y-4">
        <div className="grid sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="text-xs font-semibold uppercase text-slate-500">Target Vendor Shop</label>
            <select className="rw-input mt-1" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.shopName}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold uppercase text-slate-500">Upload Excel / CSV File</label>
            <input type="file" accept=".xlsx,.xls,.csv" className="rw-input mt-1 py-2" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          <button disabled={busy || !file} onClick={handlePreview} className="rw-btn-primary">
            <FileSpreadsheet className="w-4 h-4" /> Validate & Preview
          </button>
        </div>

        {preview && (
          <div className="border-t pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-3 text-sm">
                <span className="font-semibold text-emerald-600 flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> {preview.validCount} Valid</span>
                <span className="font-semibold text-rose-600 flex items-center gap-1"><AlertTriangle className="w-4 h-4" /> {preview.invalidCount} Invalid</span>
              </div>
              <button disabled={busy} onClick={handleExecute} className="rw-btn-pink">
                <Upload className="w-4 h-4" /> Import Valid Records
              </button>
            </div>
            <div className="overflow-x-auto max-h-72 rounded-xl border">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left">Row</th>
                    <th className="px-3 py-2 text-left">Product</th>
                    <th className="px-3 py-2 text-left">SKU</th>
                    <th className="px-3 py-2 text-left">Variant</th>
                    <th className="px-3 py-2 text-right">Price</th>
                    <th className="px-3 py-2 text-right">Stock</th>
                    <th className="px-3 py-2 text-left">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {preview.rows.map((r: any) => (
                    <tr key={r.rowNumber} className={r.valid ? '' : 'bg-rose-50/60'}>
                      <td className="px-3 py-2">{r.rowNumber}</td>
                      <td className="px-3 py-2 font-medium">{r.name || '—'}</td>
                      <td className="px-3 py-2 font-mono">{r.sku || '—'}</td>
                      <td className="px-3 py-2">{r.variantName || 'Default'}</td>
                      <td className="px-3 py-2 text-right">{formatINR(r.price)}</td>
                      <td className="px-3 py-2 text-right">{r.stock}</td>
                      <td className="px-3 py-2">
                        {r.valid ? <span className="text-emerald-600 font-medium">OK {r.warnings?.length ? `(${r.warnings[0]})` : ''}</span> : <span className="text-rose-600 font-medium">{r.errors.join(', ')}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="rw-card overflow-x-auto">
        <div className="px-5 py-3 border-b flex justify-between items-center">
          <h3 className="font-bold text-sm">Import Job History</h3>
          <button className="text-xs text-rwBlue font-semibold" onClick={load}>Refresh</button>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
            <tr>
              <th className="px-4 py-2.5">File</th>
              <th className="px-4 py-2.5">Shop</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Progress</th>
              <th className="px-4 py-2.5">Counts</th>
              <th className="px-4 py-2.5 text-right">Error Report</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {jobs.map((j) => (
              <tr key={j.id}>
                <td className="px-4 py-3 font-medium">{j.fileName}</td>
                <td className="px-4 py-3 text-slate-600">{j.vendor?.shopName || '—'}</td>
                <td className="px-4 py-3"><StatusBadge status={j.status} /></td>
                <td className="px-4 py-3">{j.processedRows} / {j.totalRows}</td>
                <td className="px-4 py-3 text-xs">✅ {j.successCount} · ⏭ {j.skippedCount} · ❌ {j.failedCount}</td>
                <td className="px-4 py-3 text-right">
                  {j.failedCount > 0 && (
                    <button onClick={() => downloadErrors(j.id)} className="rw-btn-ghost py-1 px-2.5 text-xs">Download</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

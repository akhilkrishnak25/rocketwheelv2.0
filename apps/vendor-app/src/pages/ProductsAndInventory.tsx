import { useEffect, useState } from 'react';
import {
  Plus, Search, Trash2, Edit3, Package, AlertTriangle, Download, Upload,
  Barcode, Layers, History,
} from 'lucide-react';
import { api, API_BASE, formatINR, getToken, resolveAsset } from '../lib/api';
import { CATEGORY_FIELDS } from '../lib/i18n';

export function ProductsTab({ products, categories, vendor, notify, onRefresh }: any) {
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [meta, setMeta] = useState<Record<string, any>>({});
  const [variants, setVariants] = useState<Array<{ name: string; sku: string; regularPrice: string; sellingPrice: string; stockQuantity: string }>>([]);
  const [form, setForm] = useState({
    name: '', sku: '', barcode: '', brand: '', categoryId: vendor?.shopCategoryId || '',
    description: '', regularPrice: '', sellingPrice: '', purchaseCost: '', stockQuantity: '25',
    unit: 'pcs', taxPercent: '5', batchNumber: '', expiryDate: '', imageUrl: '',
    isFeatured: false, isBestSeller: false,
  });
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [bulkPreview, setBulkPreview] = useState<any>(null);

  const activeCatSlug = categories.find((c: any) => c.id === form.categoryId)?.slug || vendor?.shopCategory?.slug || 'general-stores';
  const catFields = CATEGORY_FIELDS[activeCatSlug] || CATEGORY_FIELDS['general-stores'];

  function openAdd() {
    setEditing(null);
    setForm({
      name: '', sku: `RW-${Date.now().toString(36).toUpperCase().slice(-5)}`, barcode: '', brand: '',
      categoryId: vendor?.shopCategoryId || categories[0]?.id || '', description: '',
      regularPrice: '', sellingPrice: '', purchaseCost: '', stockQuantity: '25', unit: 'pcs',
      taxPercent: '5', batchNumber: '', expiryDate: '', imageUrl: '', isFeatured: false, isBestSeller: false,
    });
    setMeta({});
    setVariants([]);
    setShowForm(true);
  }

  function openEdit(p: any) {
    setEditing(p);
    setForm({
      name: p.name, sku: p.sku, barcode: p.barcode || '', brand: p.brand || '', categoryId: p.categoryId,
      description: p.description || '', regularPrice: String(p.regularPrice), sellingPrice: String(p.sellingPrice),
      purchaseCost: p.purchaseCost != null ? String(p.purchaseCost) : '', stockQuantity: String(p.stockQuantity),
      unit: p.unit, taxPercent: String(p.taxPercent || 0), batchNumber: p.batchNumber || '',
      expiryDate: p.expiryDate ? String(p.expiryDate).slice(0, 10) : '', imageUrl: p.images?.[0]?.url || '',
      isFeatured: Boolean(p.isFeatured), isBestSeller: Boolean(p.isBestSeller),
    });
    setMeta(p.categorySpecificMeta || {});
    setVariants((p.variants || []).map((v: any) => ({
      name: v.name, sku: v.sku, regularPrice: String(v.regularPrice), sellingPrice: String(v.sellingPrice), stockQuantity: String(v.stockQuantity),
    })));
    setShowForm(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        regularPrice: Number(form.regularPrice),
        sellingPrice: Number(form.sellingPrice),
        purchaseCost: form.purchaseCost ? Number(form.purchaseCost) : null,
        stockQuantity: Number(form.stockQuantity),
        taxPercent: Number(form.taxPercent || 0),
        expiryDate: form.expiryDate || null,
        categorySpecificMeta: meta,
        images: form.imageUrl ? [form.imageUrl] : [],
        variants: variants.filter((v) => v.name && v.sku).map((v) => ({
          name: v.name, sku: v.sku, regularPrice: Number(v.regularPrice), sellingPrice: Number(v.sellingPrice), stockQuantity: Number(v.stockQuantity),
        })),
      };
      if (editing) {
        await api(`/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Product updated!');
      } else {
        await api('/products', { method: 'POST', body: JSON.stringify(payload) });
        notify('Product added!');
      }
      setShowForm(false);
      onRefresh();
    } catch (err: any) { notify(err.message, true); }
  }

  async function remove(id: string) {
    await api(`/products/${id}`, { method: 'DELETE' });
    notify('Product removed.');
    onRefresh();
  }

  async function previewExcel() {
    if (!excelFile) return;
    const fd = new FormData();
    fd.append('file', excelFile);
    try {
      const data = await api('/products/bulk-import/preview', { method: 'POST', body: fd });
      setBulkPreview(data);
      notify(`Validated ${data.totalRows} rows (${data.validCount} valid)`);
    } catch (e: any) { notify(e.message, true); }
  }

  async function executeExcel() {
    if (!excelFile) return;
    const fd = new FormData();
    fd.append('file', excelFile);
    try {
      await api('/products/bulk-import/execute', { method: 'POST', body: fd });
      notify('Excel import started in background!');
      setBulkPreview(null);
      setExcelFile(null);
      setTimeout(onRefresh, 1500);
    } catch (e: any) { notify(e.message, true); }
  }

  const filtered = products.filter((p: any) =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="rw-input !pl-9 py-2 text-xs" placeholder="Search name or SKU..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <button onClick={openAdd} className="px-3.5 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold flex items-center gap-1">
          <Plus className="w-4 h-4" /> Add Product
        </button>
      </div>

      {/* Bulk Excel Upload Card */}
      <div className="rw-card p-3.5 flex flex-wrap items-center gap-2 text-xs">
        <a href={`${API_BASE}/products/bulk-import/template`} className="rw-btn-ghost py-1.5 px-2.5 text-xs"><Download className="w-3.5 h-3.5" /> Template</a>
        <input type="file" accept=".xlsx,.xls,.csv" className="text-[11px] flex-1 min-w-[140px]" onChange={(e) => setExcelFile(e.target.files?.[0] || null)} />
        <button onClick={previewExcel} disabled={!excelFile} className="rw-btn-ghost py-1.5 px-2.5 text-xs disabled:opacity-40"><Upload className="w-3.5 h-3.5" /> Validate</button>
        {bulkPreview && (
          <button onClick={executeExcel} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">Import {bulkPreview.validCount} Valid</button>
        )}
      </div>

      {/* Category-Aware Product Form */}
      {showForm && (
        <form onSubmit={save} className="rw-card p-4 space-y-3 border-2 border-[#FF6B00]/40">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-sm flex items-center gap-1.5"><Package className="w-4 h-4 text-[#FF6B00]" /> {editing ? 'Edit Product' : 'New Product'}</h3>
            <button type="button" onClick={() => setShowForm(false)} className="text-xs text-slate-500">Cancel</button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <input className="rw-input text-xs py-2" required placeholder="Product Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <select className="rw-input text-xs py-2" required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">Category *</option>
              {categories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input className="rw-input text-xs py-2" required placeholder="SKU *" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            <input className="rw-input text-xs py-2" placeholder="Barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
            <input className="rw-input text-xs py-2" placeholder="Brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
            <input className="rw-input text-xs py-2" placeholder="Unit (kg/g/L/pcs)" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
            <input className="rw-input text-xs py-2" required type="number" step="0.01" placeholder="MRP *" value={form.regularPrice} onChange={(e) => setForm({ ...form, regularPrice: e.target.value })} />
            <input className="rw-input text-xs py-2" required type="number" step="0.01" placeholder="Selling Price *" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} />
            <input className="rw-input text-xs py-2" type="number" step="0.01" placeholder="Purchase Cost (Profit)" value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })} />
            <input className="rw-input text-xs py-2" required type="number" placeholder="Stock Qty *" value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })} />
            <input className="rw-input text-xs py-2" placeholder="Batch No." value={form.batchNumber} onChange={(e) => setForm({ ...form, batchNumber: e.target.value })} />
            <input className="rw-input text-xs py-2" type="date" placeholder="Expiry Date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
            <input className="rw-input text-xs py-2 col-span-2 sm:col-span-3" placeholder="Image URL" value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
          </div>

          {/* Dynamic Category-Specific Fields */}
          <div className="rounded-xl bg-orange-50/70 dark:bg-slate-800 p-3 space-y-2">
            <p className="text-[10px] font-bold uppercase text-[#FF6B00]">{activeCatSlug.toUpperCase()} Specific Details</p>
            <div className="grid grid-cols-2 gap-2">
              {catFields.map((f) => (
                f.type === 'boolean' ? (
                  <label key={f.key} className="flex items-center gap-2 text-xs font-medium">
                    <input type="checkbox" checked={Boolean(meta[f.key])} onChange={(e) => setMeta({ ...meta, [f.key]: e.target.checked })} />
                    {f.label}
                  </label>
                ) : f.type === 'select' ? (
                  <select key={f.key} className="rw-input py-1.5 text-xs" value={meta[f.key] || ''} onChange={(e) => setMeta({ ...meta, [f.key]: e.target.value })}>
                    <option value="">{f.label}</option>
                    {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input key={f.key} type={f.type} className="rw-input py-1.5 text-xs" placeholder={f.placeholder || f.label} value={meta[f.key] || ''} onChange={(e) => setMeta({ ...meta, [f.key]: e.target.value })} />
                )
              ))}
            </div>
          </div>

          {/* Variants */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1"><Layers className="w-3.5 h-3.5" /> Variants</span>
              <button type="button" onClick={() => setVariants([...variants, { name: '', sku: `${form.sku}-V${variants.length + 1}`, regularPrice: form.regularPrice || '100', sellingPrice: form.sellingPrice || '90', stockQuantity: '20' }])} className="text-xs font-bold text-[#FF6B00]">+ Add Variant</button>
            </div>
            {variants.map((v, i) => (
              <div key={i} className="grid grid-cols-4 gap-1.5">
                <input className="rw-input py-1 text-[11px]" placeholder="Size/Wt" value={v.name} onChange={(e) => { const a = [...variants]; a[i].name = e.target.value; setVariants(a); }} />
                <input className="rw-input py-1 text-[11px]" placeholder="SKU" value={v.sku} onChange={(e) => { const a = [...variants]; a[i].sku = e.target.value; setVariants(a); }} />
                <input className="rw-input py-1 text-[11px]" type="number" placeholder="Price" value={v.sellingPrice} onChange={(e) => { const a = [...variants]; a[i].sellingPrice = e.target.value; setVariants(a); }} />
                <input className="rw-input py-1 text-[11px]" type="number" placeholder="Stock" value={v.stockQuantity} onChange={(e) => { const a = [...variants]; a[i].stockQuantity = e.target.value; setVariants(a); }} />
              </div>
            ))}
          </div>

          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#FF6B00] text-white font-bold text-xs">{editing ? 'Update Product' : 'Save Product'}</button>
        </form>
      )}

      {/* Product List */}
      <div className="space-y-2.5">
        {filtered.map((p: any) => (
          <div key={p.id} className="rw-card p-3 flex items-center gap-3">
            <img src={resolveAsset(p.images?.[0]?.url)} alt="" className="w-14 h-14 rounded-xl object-cover bg-slate-100 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm truncate">{p.name}</p>
              <p className="text-[11px] text-slate-500">SKU: {p.sku} • Stock: <b className={p.stockQuantity <= 10 ? 'text-rose-600' : 'text-emerald-600'}>{p.stockQuantity} {p.unit}</b></p>
              <p className="text-xs font-extrabold text-[#FF6B00]">{formatINR(p.sellingPrice)} {p.variants?.length > 0 && <span className="text-[10px] text-slate-400 font-normal">({p.variants.length} variants)</span>}</p>
            </div>
            <div className="flex gap-1.5">
              <button onClick={() => openEdit(p)} className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><Edit3 className="w-4 h-4" /></button>
              <button onClick={() => remove(p.id)} className="p-2 rounded-lg bg-rose-50 text-rose-600"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function InventoryTab({ notify }: { notify: (m: string, e?: boolean) => void }) {
  const [data, setData] = useState<any>(null);
  const [barcode, setBarcode] = useState('');
  const [adjust, setAdjust] = useState({ productId: '', type: 'STOCK_IN', quantity: '10', batchNumber: '', expiryDate: '', note: '' });

  async function load() {
    try { setData(await api('/vendor-hub/inventory')); } catch (e: any) { notify(e.message, true); }
  }
  useEffect(() => { load(); }, []);

  async function submitAdjust(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/vendor-hub/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({ ...adjust, quantity: Number(adjust.quantity), expiryDate: adjust.expiryDate || null }),
      });
      notify('Stock updated & logged!');
      setAdjust({ ...adjust, note: '' });
      load();
    } catch (err: any) { notify(err.message, true); }
  }

  async function findByBarcode() {
    try {
      const p = await api(`/vendor-hub/products/barcode/${encodeURIComponent(barcode)}`);
      setAdjust({ ...adjust, productId: p.id });
      notify(`Matched: ${p.name} (Stock: ${p.stockQuantity})`);
    } catch (err: any) { notify(err.message, true); }
  }

  if (!data) return <div className="p-8 text-center text-sm text-slate-400">Loading inventory...</div>;

  return (
    <div className="space-y-4">
      {/* Alert Summary */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rw-card p-3 bg-amber-50/60 dark:bg-amber-950/30"><p className="text-[10px] font-bold uppercase text-amber-700">Low Stock</p><p className="text-xl font-extrabold">{data.alerts.lowStock.length}</p></div>
        <div className="rw-card p-3 bg-rose-50/60 dark:bg-rose-950/30"><p className="text-[10px] font-bold uppercase text-rose-700">Out of Stock</p><p className="text-xl font-extrabold">{data.alerts.outOfStock.length}</p></div>
        <div className="rw-card p-3 bg-orange-50/60 dark:bg-orange-950/30"><p className="text-[10px] font-bold uppercase text-[#FF6B00]">Expiring 30d</p><p className="text-xl font-extrabold">{data.alerts.expiringSoon.length}</p></div>
      </div>

      {/* Barcode Quick Lookup */}
      <div className="rw-card p-3 flex gap-2">
        <Barcode className="w-5 h-5 text-[#FF6B00] mt-2 shrink-0" />
        <input className="rw-input py-2 text-xs" placeholder="Scan or enter barcode / SKU..." value={barcode} onChange={(e) => setBarcode(e.target.value)} />
        <button onClick={findByBarcode} className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-[#FF6B00] text-white text-xs font-bold">Find</button>
      </div>

      {/* Manual Adjustment Form */}
      <form onSubmit={submitAdjust} className="rw-card p-4 space-y-2.5">
        <h3 className="font-bold text-sm flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-[#FF6B00]" /> Stock Adjustment (Batch / Wastage / In / Out)</h3>
        <div className="grid grid-cols-2 gap-2">
          <select className="rw-input text-xs py-2 col-span-2" required value={adjust.productId} onChange={(e) => setAdjust({ ...adjust, productId: e.target.value })}>
            <option value="">Select Product *</option>
            {data.products.map((p: any) => <option key={p.id} value={p.id}>{p.name} — Stock: {p.stockQuantity}</option>)}
          </select>
          <select className="rw-input text-xs py-2" value={adjust.type} onChange={(e) => setAdjust({ ...adjust, type: e.target.value })}>
            <option value="STOCK_IN">Stock In (+)</option>
            <option value="STOCK_OUT">Stock Out (-)</option>
            <option value="DAMAGED">Damaged (-)</option>
            <option value="WASTAGE">Wastage (-)</option>
            <option value="ADJUSTMENT">Manual Adj (-)</option>
          </select>
          <input className="rw-input text-xs py-2" required type="number" min="1" placeholder="Quantity" value={adjust.quantity} onChange={(e) => setAdjust({ ...adjust, quantity: e.target.value })} />
          <input className="rw-input text-xs py-2" placeholder="Batch No." value={adjust.batchNumber} onChange={(e) => setAdjust({ ...adjust, batchNumber: e.target.value })} />
          <input className="rw-input text-xs py-2" type="date" value={adjust.expiryDate} onChange={(e) => setAdjust({ ...adjust, expiryDate: e.target.value })} />
          <input className="rw-input text-xs py-2 col-span-2" placeholder="Reason / Note" value={adjust.note} onChange={(e) => setAdjust({ ...adjust, note: e.target.value })} />
        </div>
        <button type="submit" className="w-full py-2.5 rounded-xl bg-[#FF6B00] text-white text-xs font-bold">Record Stock Movement</button>
      </form>

      {/* Transaction History */}
      <div className="rw-card p-4 space-y-2">
        <h3 className="font-bold text-sm flex items-center gap-1.5"><History className="w-4 h-4 text-slate-500" /> Stock Movement Ledger</h3>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
          {data.transactions.map((tx: any) => (
            <div key={tx.id} className="py-2 flex justify-between items-center">
              <div>
                <p className="font-semibold">{tx.product?.name} <span className="text-[10px] text-slate-400">({tx.type})</span></p>
                <p className="text-[10px] text-slate-500">{tx.note} {tx.batchNumber && `• Batch ${tx.batchNumber}`}</p>
              </div>
              <div className="text-right">
                <p className={`font-bold ${tx.quantityDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{tx.quantityDiff > 0 ? `+${tx.quantityDiff}` : tx.quantityDiff}</p>
                <p className="text-[10px] text-slate-400">After: {tx.stockAfter}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

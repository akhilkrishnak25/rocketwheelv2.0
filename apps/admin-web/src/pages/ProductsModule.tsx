import { useEffect, useState } from 'react';
import {
  Search, Package, Edit3, Trash2, Eye, Plus,
} from 'lucide-react';
import { api, formatINR, resolveAsset } from '../lib/api';
import { ConfirmDialog, EmptyState, ImageUploader, PageHeader, SideDrawer, SkeletonRows, StatusBadge } from '../components/UI';

export function ProductsModule({ approvalsOnly = false, notify }: { approvalsOnly?: boolean; notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [products, setProducts] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [subFilter, setSubFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [viewing, setViewing] = useState<any>(null);
  const [confirmToggle, setConfirmToggle] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState<any>(null);

  const [form, setForm] = useState({
    vendorId: '', categoryId: '', subcategoryId: '', name: '', description: '', brand: '',
    sku: '', regularPrice: '', sellingPrice: '', stockQuantity: '20', unit: 'pcs',
    isAvailable: true, imageUrl: null as string | null,
  });

  async function loadMeta() {
    const [v, c] = await Promise.all([api('/vendors').catch(() => []), api('/categories?includeInactive=true').catch(() => [])]);
    setVendors(Array.isArray(v) ? v : []);
    setCategories(Array.isArray(c) ? c : []);
  }

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (approvalsOnly) params.set('approvalStatus', 'PENDING');
      if (search.trim()) params.set('search', search.trim());
      if (vendorFilter) params.set('vendorId', vendorFilter);
      if (catFilter) params.set('categoryId', catFilter);
      if (subFilter) params.set('subcategoryId', subFilter);
      if (statusFilter === 'ACTIVE') params.set('isAvailable', 'true');
      if (statusFilter === 'INACTIVE') params.set('isAvailable', 'false');
      const url = params.toString() ? `/products?${params.toString()}` : '/products';
      setProducts(await api(url));
    } catch (e: any) { notify(e.message, 'err'); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadMeta(); }, []);
  useEffect(() => {
    const t = setTimeout(() => load(), 180);
    return () => clearTimeout(t);
  }, [approvalsOnly, search, vendorFilter, catFilter, subFilter, statusFilter]);

  function openAdd() {
    setEditing(null);
    setForm({
      vendorId: vendors[0]?.id || '', categoryId: categories[0]?.id || '', subcategoryId: '',
      name: '', description: '', brand: '', sku: `RW-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      regularPrice: '', sellingPrice: '', stockQuantity: '25', unit: 'pcs', isAvailable: true, imageUrl: null,
    });
    setDrawerOpen(true);
  }

  function openEdit(p: any) {
    setEditing(p);
    setForm({
      vendorId: p.vendorId, categoryId: p.categoryId, subcategoryId: p.subcategoryId || '',
      name: p.name, description: p.description || '', brand: p.brand || '', sku: p.sku,
      regularPrice: String(p.regularPrice), sellingPrice: String(p.sellingPrice),
      stockQuantity: String(p.stockQuantity), unit: p.unit, isAvailable: Boolean(p.isAvailable),
      imageUrl: p.images?.[0]?.url || null,
    });
    setDrawerOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        vendorId: form.vendorId,
        categoryId: form.categoryId,
        subcategoryId: form.subcategoryId || null,
        name: form.name,
        description: form.description || null,
        brand: form.brand || null,
        sku: form.sku,
        regularPrice: Number(form.regularPrice),
        sellingPrice: Number(form.sellingPrice),
        stockQuantity: Number(form.stockQuantity),
        unit: form.unit,
        isAvailable: form.isAvailable,
        images: form.imageUrl ? [form.imageUrl] : undefined,
      };
      if (editing) {
        await api(`/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Product updated!');
      } else {
        await api('/products', { method: 'POST', body: JSON.stringify({ ...payload, images: form.imageUrl ? [form.imageUrl] : [] }) });
        notify('Product created!');
      }
      setDrawerOpen(false);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function toggleStatus() {
    if (!confirmToggle) return;
    try {
      await api(`/products/${confirmToggle.id}`, { method: 'PATCH', body: JSON.stringify({ isAvailable: !confirmToggle.isAvailable }) });
      notify(`Product marked ${confirmToggle.isAvailable ? 'Inactive (hidden from customers)' : 'Active'}.`);
      setConfirmToggle(null);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function deleteProduct() {
    if (!confirmDelete) return;
    try {
      const res = await api(`/products/${confirmDelete.id}`, { method: 'DELETE' });
      notify(res.message || 'Product safely archived.');
      setConfirmDelete(null);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function approveProduct(id: string, approvalStatus: 'APPROVED' | 'REJECTED') {
    await api(`/products/${id}/approval`, { method: 'PATCH', body: JSON.stringify({ approvalStatus }) });
    notify(`Product ${approvalStatus.toLowerCase()}.`);
    load();
  }

  const filterSubcats = categories.find((c) => c.id === catFilter)?.subcategories || [];
  const formSubcats = categories.find((c) => c.id === form.categoryId)?.subcategories || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title={approvalsOnly ? 'Product Approvals' : 'Product Management'}
        subtitle="Search, filter, activate/deactivate, edit or safely archive products across all vendors."
        actions={!approvalsOnly && <button onClick={openAdd} className="rw-btn-primary py-2.5 px-4 text-xs"><Plus className="w-4 h-4" /> Add Product</button>}
      />

      {/* Search & Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="rw-input !pl-9 py-2 text-xs" placeholder="Search name, SKU or vendor..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="rw-input !w-44 py-2 text-xs shrink-0" value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)}>
          <option value="">All Vendors</option>
          {vendors.map((v) => <option key={v.id} value={v.id}>{v.shopName}</option>)}
        </select>
        <select className="rw-input !w-40 py-2 text-xs shrink-0" value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setSubFilter(''); }}>
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {filterSubcats.length > 0 && (
          <select className="rw-input !w-36 py-2 text-xs shrink-0" value={subFilter} onChange={(e) => setSubFilter(e.target.value)}>
            <option value="">All Sub</option>
            {filterSubcats.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <select className="rw-input !w-32 py-2 text-xs shrink-0" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)}>
          <option value="ALL">All Status</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>

      {/* Product Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        {loading ? <SkeletonRows count={5} /> : products.length === 0 ? (
          <EmptyState icon={Package} title="No products found" description="Try another search/filter or add a product." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2.5">Product</th>
                  <th className="px-3 py-2.5">Vendor</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">Price</th>
                  <th className="px-3 py-2.5">Stock</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <img src={resolveAsset(p.images?.[0]?.url)} alt="" className="w-9 h-9 rounded-lg object-cover bg-slate-100 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-display font-bold text-xs text-[#0F172A] dark:text-white truncate max-w-[165px]">{p.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">{p.sku}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 truncate max-w-[125px]">{p.vendor?.shopName}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold truncate max-w-[110px]">{p.category?.name}</p>
                      {p.subcategory?.name && <p className="text-[10px] text-slate-400">{p.subcategory.name}</p>}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums whitespace-nowrap">
                      <p className="font-display font-extrabold">{formatINR(p.sellingPrice)}</p>
                      {p.variants?.length > 0 && <p className="text-[10px] text-[#2525D9] font-semibold">{p.variants.length} var.</p>}
                    </td>
                    <td className="px-3 py-2.5 font-semibold tabular-nums whitespace-nowrap">{p.stockQuantity} {p.unit}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col gap-1 items-start">
                        <StatusBadge status={p.isAvailable ? 'ACTIVE' : 'INACTIVE'} />
                        {approvalsOnly && <StatusBadge status={p.approvalStatus} />}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                      <button onClick={() => setViewing(p)} className="rw-btn-ghost py-1 px-1.5 text-[11px]"><Eye className="w-3.5 h-3.5" /></button>
                      <button onClick={() => openEdit(p)} className="rw-btn-ghost py-1 px-1.5 text-[11px]"><Edit3 className="w-3.5 h-3.5" /></button>
                      <button onClick={() => setConfirmToggle(p)} className={`py-1 px-2 rounded-lg text-[10px] font-bold ${p.isAvailable ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
                        {p.isAvailable ? 'Pause' : 'Active'}
                      </button>
                      {approvalsOnly && p.approvalStatus !== 'APPROVED' && (
                        <button onClick={() => approveProduct(p.id, 'APPROVED')} className="rw-btn-primary py-1 px-2 text-[10px]">Approve</button>
                      )}
                      <button onClick={() => setConfirmDelete(p)} className="p-1 rounded-lg bg-rose-50 text-[#F00062]" title="Safe delete"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Drawer */}
      <SideDrawer open={drawerOpen} title={editing ? `Edit Product: ${editing.name}` : 'Add Product'} onClose={() => setDrawerOpen(false)}>
        <form onSubmit={save} className="space-y-4 text-xs">
          <ImageUploader label="Upload Product Image" value={form.imageUrl} onChange={(url) => setForm({ ...form, imageUrl: url })} />
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className="font-bold text-slate-500">Vendor *</label><select className="rw-input mt-1 py-2" required value={form.vendorId} onChange={(e) => setForm({ ...form, vendorId: e.target.value })}><option value="">Select vendor…</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.shopName}</option>)}</select></div>
            <div><label className="font-bold text-slate-500">Product Name *</label><input className="rw-input mt-1 py-2" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Main Category *</label><select className="rw-input mt-1 py-2" required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value, subcategoryId: '' })}><option value="">Select category…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="font-bold text-slate-500">Subcategory</label><select className="rw-input mt-1 py-2" value={form.subcategoryId} onChange={(e) => setForm({ ...form, subcategoryId: e.target.value })}><option value="">None</option>{formSubcats.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div><label className="font-bold text-slate-500">SKU *</label><input className="rw-input mt-1 py-2 font-mono" required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Brand</label><input className="rw-input mt-1 py-2" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">MRP *</label><input className="rw-input mt-1 py-2" type="number" step="0.01" required value={form.regularPrice} onChange={(e) => setForm({ ...form, regularPrice: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Selling Price *</label><input className="rw-input mt-1 py-2" type="number" step="0.01" required value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Stock Quantity *</label><input className="rw-input mt-1 py-2" type="number" required value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Unit</label><input className="rw-input mt-1 py-2" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className="font-bold text-slate-500">Description</label><textarea className="rw-input mt-1 py-2" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          </div>
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" checked={form.isAvailable} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} />
            Active (visible to customers)
          </label>
          <button type="submit" className="rw-btn-primary w-full py-3 text-sm">{editing ? 'Save Product' : 'Create Product'}</button>
        </form>
      </SideDrawer>

      {/* Detail Drawer */}
      <SideDrawer open={Boolean(viewing)} title={viewing?.name || 'Product Details'} subtitle={viewing ? `SKU: ${viewing.sku} · ID: ${viewing.id}` : ''} width="max-w-lg" onClose={() => setViewing(null)}>
        {viewing && (
          <div className="space-y-4 text-xs">
            <img src={resolveAsset(viewing.images?.[0]?.url)} alt={viewing.name} className="w-full h-48 rounded-2xl object-cover bg-slate-100" />
            <div className="flex items-center justify-between">
              <StatusBadge status={viewing.isAvailable ? 'ACTIVE' : 'INACTIVE'} />
              <span className="font-display text-lg font-extrabold">{formatINR(viewing.sellingPrice)} {viewing.regularPrice > viewing.sellingPrice && <span className="text-xs line-through text-slate-400 font-normal ml-1">{formatINR(viewing.regularPrice)}</span>}</span>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-1.5">
              <p><b>Vendor:</b> {viewing.vendor?.shopName}</p>
              <p><b>Category:</b> {viewing.category?.name}{viewing.subcategory?.name ? ` / ${viewing.subcategory.name}` : ''}</p>
              <p><b>Stock:</b> {viewing.stockQuantity} {viewing.unit}</p>
              <p><b>Description:</b> {viewing.description || '—'}</p>
            </div>
          </div>
        )}
      </SideDrawer>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle?.isAvailable ? 'Deactivate Product?' : 'Activate Product?'}
        message={`${confirmToggle?.isAvailable ? 'Hide' : 'Restore'} "${confirmToggle?.name}" in customer listings? Existing orders remain unchanged.`}
        confirmLabel={confirmToggle?.isAvailable ? 'Deactivate' : 'Activate'}
        tone={confirmToggle?.isAvailable ? 'danger' : 'primary'}
        onConfirm={toggleStatus}
        onCancel={() => setConfirmToggle(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Safely Delete Product?"
        message={`Archive "${confirmDelete?.name}"? Historical order items, transactions, and financial records will never be deleted.`}
        confirmLabel="Delete Product"
        tone="danger"
        onConfirm={deleteProduct}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

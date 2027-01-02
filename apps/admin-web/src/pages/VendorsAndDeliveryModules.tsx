import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Search, Store, MapPin, Eye, Edit3, Power, Check, X, Bike, Trash2,
  Phone, Mail, Wallet, Banknote, Package, ShoppingBag,
} from 'lucide-react';
import { api, formatINR, resolveAsset } from '../lib/api';
import { ConfirmDialog, EmptyState, ImageUploader, PageHeader, SideDrawer, SkeletonRows, StatusBadge } from '../components/UI';
import { LeafletMap } from '../components/LeafletMap';

// =========================================================
// VENDOR MANAGEMENT (Active / Inactive / Approvals + Add/Edit)
// =========================================================
export function VendorsModule({
  approvalsOnly = false,
  notify,
  onOpenOrder,
}: {
  approvalsOnly?: boolean;
  notify: (m: string, t?: 'ok' | 'err') => void;
  onOpenOrder?: (voId: string) => void;
}) {
  const [vendors, setVendors] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'active' | 'inactive' | 'pending'>(approvalsOnly ? 'pending' : 'active');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [vendorOrders, setVendorOrders] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [confirmStatus, setConfirmStatus] = useState<{ vendor: any; nextStatus: string } | null>(null);
  const [form, setForm] = useState({
    shopName: '', ownerName: '', mobile: '', email: '', password: '',
    shopCategoryId: '', shopDescription: '', shopImageUrl: null as string | null,
    address: '', city: 'Kochi', district: 'Ernakulam', state: 'Kerala', postalCode: '682016',
    latitude: '9.9612', longitude: '76.2905', deliveryRadiusKm: '8', minOrderAmount: '99',
    gstNumber: '', fssaiNumber: '', status: 'APPROVED',
  });

  async function load() {
    setLoading(true);
    try {
      const [v, c] = await Promise.all([api('/vendors'), api('/categories?includeInactive=true')]);
      setVendors(Array.isArray(v) ? v : []);
      setCategories(Array.isArray(c) ? c : []);
    } catch (e: any) { notify(e.message, 'err'); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    setSubTab(approvalsOnly ? 'pending' : 'active');
    load();
  }, [approvalsOnly]);

  async function inspectVendor(v: any) {
    setSelected(v);
    setRejectReason('');
    setVendorOrders([]);
    try {
      const os = await api(`/vendors/${v.id}/orders`);
      setVendorOrders(Array.isArray(os) ? os : []);
    } catch { /* ignore */ }
  }

  function openAdd() {
    setEditing(null);
    setForm({
      shopName: '', ownerName: '', mobile: '', email: '', password: '',
      shopCategoryId: categories[0]?.id || '', shopDescription: '', shopImageUrl: null,
      address: '', city: 'Kochi', district: 'Ernakulam', state: 'Kerala', postalCode: '682016',
      latitude: '9.9612', longitude: '76.2905', deliveryRadiusKm: '8', minOrderAmount: '99',
      gstNumber: '', fssaiNumber: '', status: 'APPROVED',
    });
    setShowForm(true);
  }

  function openEdit(v: any) {
    setEditing(v);
    setForm({
      shopName: v.shopName || '', ownerName: v.ownerName || '', mobile: v.mobile || '',
      email: v.email || '', password: '', shopCategoryId: v.shopCategoryId || '',
      shopDescription: v.shopDescription || '', shopImageUrl: v.shopImageUrl || v.logoUrl || null,
      address: v.location?.address || '', city: v.location?.city || 'Kochi',
      district: v.location?.district || 'Ernakulam', state: v.location?.state || 'Kerala',
      postalCode: v.location?.postalCode || '682016',
      latitude: String(v.location?.latitude ?? 9.9612), longitude: String(v.location?.longitude ?? 76.2905),
      deliveryRadiusKm: String(v.deliveryRadiusKm ?? 8), minOrderAmount: String(v.minOrderAmount ?? 99),
      gstNumber: v.gstNumber || '', fssaiNumber: v.fssaiNumber || '', status: v.status || 'APPROVED',
    });
    setShowForm(true);
  }

  async function saveVendor(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        deliveryRadiusKm: Number(form.deliveryRadiusKm),
        minOrderAmount: Number(form.minOrderAmount),
        logoUrl: form.shopImageUrl,
        password: form.password || 'Vendor@123',
      };
      if (editing) {
        await api(`/vendors/${editing.id}/admin`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Vendor updated!');
      } else {
        await api('/vendors/admin', { method: 'POST', body: JSON.stringify(payload) });
        notify('Vendor created & live!');
      }
      setShowForm(false);
      setEditing(null);
      load();
    } catch (err: any) {
      notify(err.message, 'err');
    }
  }

  async function applyStatusChange() {
    if (!confirmStatus) return;
    try {
      await api(`/vendors/${confirmStatus.vendor.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: confirmStatus.nextStatus, rejectionReason: rejectReason || undefined }),
      });
      notify(`Vendor marked as ${confirmStatus.nextStatus.replace(/_/g, ' ')}.`);
      setConfirmStatus(null);
      setSelected(null);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  const activeList = useMemo(() => vendors.filter((v) => v.status === 'APPROVED'), [vendors]);
  const pendingList = useMemo(() => vendors.filter((v) => ['SUBMITTED', 'UNDER_REVIEW', 'REVERIFICATION_REQUIRED'].includes(v.status)), [vendors]);
  const inactiveList = useMemo(() => vendors.filter((v) => ['SUSPENDED', 'REJECTED'].includes(v.status)), [vendors]);

  const currentList = (subTab === 'active' ? activeList : subTab === 'inactive' ? inactiveList : pendingList)
    .filter((v) => !search.trim() || `${v.shopName} ${v.ownerName} ${v.mobile} ${v.location?.city || ''} ${v.shopCategory?.name || ''}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-5">
      <PageHeader
        title={approvalsOnly ? 'Vendor Approvals & GPS Verification' : 'Vendor Management'}
        subtitle="Manage active & inactive merchants, verify GPS pins, or register new vendors directly."
        actions={
          <button onClick={openAdd} className="rw-btn-primary py-2.5 px-4 text-xs">
            <Plus className="w-4 h-4" /> Add Vendor
          </button>
        }
      />

      {/* Separate Active / Inactive / Pending Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-1 gap-1">
          {[
            { id: 'active', label: `Active Vendors (${activeList.length})` },
            { id: 'inactive', label: `Inactive Vendors (${inactiveList.length})` },
            { id: 'pending', label: `Approvals (${pendingList.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${
                subTab === t.id ? 'bg-[#2525D9] text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="rw-input !pl-9 py-2 text-xs" placeholder="Search shop, owner or city..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {/* Vendors Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <SkeletonRows count={4} />
        ) : currentList.length === 0 ? (
          <EmptyState icon={Store} title="No vendors in this section" description="Switch tabs or register a new vendor directly using Add Vendor." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2.5">Shop</th>
                  <th className="px-3 py-2.5">Owner</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">City</th>
                  <th className="px-3 py-2.5">Prod / Ord</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {currentList.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <img src={resolveAsset(v.shopImageUrl || v.logoUrl)} alt="" className="w-9 h-9 rounded-lg object-cover bg-slate-100 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-display font-bold text-xs text-[#0F172A] dark:text-white truncate max-w-[165px]">{v.shopName}</p>
                          <p className="text-[10px] text-slate-400">{new Date(v.createdAt).toLocaleDateString()}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <p className="font-semibold">{v.ownerName}</p>
                      <p className="text-[10px] text-slate-500">{v.mobile}</p>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 truncate max-w-[115px]">{v.shopCategory?.name || 'General'}</td>
                    <td className="px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {v.location ? v.location.city : '—'}
                    </td>
                    <td className="px-3 py-2.5 font-semibold tabular-nums whitespace-nowrap">{v._count?.products || 0} / {v._count?.vendorOrders || 0}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={v.status} /></td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                      <button onClick={() => inspectVendor(v)} className="rw-btn-ghost py-1 px-2 text-[11px]"><Eye className="w-3.5 h-3.5" /></button>
                      <button onClick={() => openEdit(v)} className="rw-btn-ghost py-1 px-2 text-[11px]"><Edit3 className="w-3.5 h-3.5" /></button>
                      {v.status === 'APPROVED' ? (
                        <button onClick={() => setConfirmStatus({ vendor: v, nextStatus: 'SUSPENDED' })} className="py-1 px-2 rounded-lg bg-rose-50 text-[#F00062] font-bold text-[11px] hover:bg-rose-100">
                          Deactivate
                        </button>
                      ) : (
                        <button onClick={() => setConfirmStatus({ vendor: v, nextStatus: 'APPROVED' })} className="py-1 px-2 rounded-lg bg-emerald-50 text-emerald-700 font-bold text-[11px] hover:bg-emerald-100">
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Vendor Drawer */}
      <SideDrawer
        open={showForm}
        title={editing ? `Edit Vendor: ${editing.shopName}` : 'Add New Vendor'}
        subtitle="Super Admin direct vendor onboarding with duplicate checks & GPS coordinates."
        onClose={() => setShowForm(false)}
      >
        <form onSubmit={saveVendor} className="space-y-4 text-xs">
          <ImageUploader
            label="Upload Shop Logo / Photo"
            value={form.shopImageUrl}
            uploadEndpoint="/vendors/upload-image"
            onChange={(url) => setForm({ ...form, shopImageUrl: url })}
          />
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className="font-bold text-slate-500">Business / Shop Name *</label><input className="rw-input mt-1 py-2" required value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Owner Name *</label><input className="rw-input mt-1 py-2" required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Mobile Number *</label><input className="rw-input mt-1 py-2" required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Email *</label><input className="rw-input mt-1 py-2" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            {!editing && (
              <div><label className="font-bold text-slate-500">Login Password (default Vendor@123)</label><input className="rw-input mt-1 py-2" type="password" placeholder="Vendor@123" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
            )}
            <div>
              <label className="font-bold text-slate-500">Business Category</label>
              <select className="rw-input mt-1 py-2" value={form.shopCategoryId} onChange={(e) => setForm({ ...form, shopCategoryId: e.target.value })}>
                <option value="">Select category…</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2"><label className="font-bold text-slate-500">Address *</label><input className="rw-input mt-1 py-2" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">City</label><input className="rw-input mt-1 py-2" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">State</label><input className="rw-input mt-1 py-2" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Latitude</label><input className="rw-input mt-1 py-2" type="number" step="any" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Longitude</label><input className="rw-input mt-1 py-2" type="number" step="any" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">GST Number</label><input className="rw-input mt-1 py-2" value={form.gstNumber} onChange={(e) => setForm({ ...form, gstNumber: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">FSSAI Licence</label><input className="rw-input mt-1 py-2" value={form.fssaiNumber} onChange={(e) => setForm({ ...form, fssaiNumber: e.target.value })} /></div>
            {!editing && (
              <div>
                <label className="font-bold text-slate-500">Initial Status</label>
                <select className="rw-input mt-1 py-2" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="APPROVED">Active (Approved)</option>
                  <option value="SUSPENDED">Inactive</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                </select>
              </div>
            )}
          </div>
          <LeafletMap
            latitude={Number(form.latitude) || 9.9612}
            longitude={Number(form.longitude) || 76.2905}
            height="180px"
            onSelect={(lat, lng) => setForm({ ...form, latitude: String(lat), longitude: String(lng) })}
          />
          <button type="submit" className="rw-btn-primary w-full py-3 text-sm">{editing ? 'Save Vendor Changes' : 'Register Vendor'}</button>
        </form>
      </SideDrawer>

      {/* Vendor Detail Side Drawer */}
      <SideDrawer
        open={Boolean(selected)}
        title={selected?.shopName || 'Vendor Details'}
        subtitle={selected ? `${selected.ownerName} · ${selected.mobile}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge status={selected.status} />
              <div className="flex gap-2">
                <button onClick={() => { openEdit(selected); setSelected(null); }} className="rw-btn-ghost py-1.5 px-3 text-xs"><Edit3 className="w-3.5 h-3.5" /> Edit</button>
                {selected.status === 'APPROVED' ? (
                  <button onClick={() => setConfirmStatus({ vendor: selected, nextStatus: 'SUSPENDED' })} className="rw-btn-pink py-1.5 px-3 text-xs"><Power className="w-3.5 h-3.5" /> Deactivate</button>
                ) : (
                  <button onClick={() => setConfirmStatus({ vendor: selected, nextStatus: 'APPROVED' })} className="rw-btn-primary py-1.5 px-3 text-xs"><Check className="w-3.5 h-3.5" /> Approve &amp; Activate</button>
                )}
              </div>
            </div>

            {selected.location && (
              <div className="space-y-2">
                <p className="text-[10px] font-extrabold uppercase text-slate-500 flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-[#F00062]" /> Business Location ({selected.location.latitude?.toFixed(5)}, {selected.location.longitude?.toFixed(5)})</p>
                <LeafletMap latitude={selected.location.latitude} longitude={selected.location.longitude} height="190px" markers={[{ lat: selected.location.latitude, lng: selected.location.longitude, label: selected.shopName }]} />
                <p className="text-slate-600 dark:text-slate-300">{selected.location.address}, {selected.location.city}, {selected.location.state} {selected.location.postalCode}</p>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3"><Package className="w-4 h-4 mx-auto text-[#2525D9]" /><p className="font-display text-lg font-extrabold mt-1">{selected._count?.products || 0}</p><p className="text-[10px] text-slate-500">Products</p></div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3"><ShoppingBag className="w-4 h-4 mx-auto text-[#FF6B00]" /><p className="font-display text-lg font-extrabold mt-1">{selected._count?.vendorOrders || 0}</p><p className="text-[10px] text-slate-500">Orders</p></div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3"><Wallet className="w-4 h-4 mx-auto text-emerald-600" /><p className="font-display text-sm font-extrabold mt-1.5">{formatINR(selected.totalSales)}</p><p className="text-[10px] text-slate-500">Sales</p></div>
            </div>

            {['SUBMITTED', 'UNDER_REVIEW', 'REVERIFICATION_REQUIRED'].includes(selected.status) && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
                <input className="rw-input py-2 text-xs bg-white" placeholder="Rejection reason (optional if rejecting)" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                <div className="flex gap-2">
                  <button onClick={() => setConfirmStatus({ vendor: selected, nextStatus: 'APPROVED' })} className="rw-btn-primary flex-1 py-2 text-xs"><Check className="w-4 h-4" /> Approve</button>
                  <button onClick={() => setConfirmStatus({ vendor: selected, nextStatus: 'REJECTED' })} className="rw-btn-pink flex-1 py-2 text-xs"><X className="w-4 h-4" /> Reject</button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-[10px] font-extrabold uppercase text-slate-500">Recent Orders ({vendorOrders.length})</p>
              {vendorOrders.length === 0 ? <p className="text-slate-400">No orders yet.</p> : vendorOrders.slice(0, 10).map((o) => (
                <div key={o.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-3 flex justify-between items-center">
                  <div>
                    <p className="font-mono font-bold text-[#2525D9]">{o.subOrderNumber}</p>
                    <p className="text-[10px] text-slate-500">{o.order?.customer?.user?.fullName} · {formatINR(o.totalAmount)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={o.status} />
                    {onOpenOrder && <button onClick={() => onOpenOrder(o.id)} className="text-[11px] font-bold text-[#2525D9] hover:underline">Open</button>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </SideDrawer>

      <ConfirmDialog
        open={Boolean(confirmStatus)}
        title={confirmStatus?.nextStatus === 'APPROVED' ? 'Activate Vendor?' : confirmStatus?.nextStatus === 'REJECTED' ? 'Reject Vendor?' : 'Deactivate Vendor?'}
        message={`Change ${confirmStatus?.vendor?.shopName} status to ${confirmStatus?.nextStatus?.replace(/_/g, ' ')}? Existing orders and financial records are always preserved.`}
        confirmLabel="Confirm"
        tone={confirmStatus?.nextStatus === 'APPROVED' ? 'primary' : 'danger'}
        onConfirm={applyStatusChange}
        onCancel={() => setConfirmStatus(null)}
      />
    </div>
  );
}

// =========================================================
// DELIVERY PARTNER MANAGEMENT (Add / Edit / Activate / Safe Remove)
// =========================================================
export function DeliveryPartnersModule({ notify }: { notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [partners, setPartners] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [confirmRemove, setConfirmRemove] = useState<any>(null);
  const [confirmToggle, setConfirmToggle] = useState<{ p: any; status: string } | null>(null);
  const [form, setForm] = useState({
    fullName: '', employeeId: '', mobile: '', email: '', password: '',
    address: '', serviceArea: 'Kochi', vehicleType: 'BIKE', vehicleRegistration: '',
    drivingLicenceNo: '', aadhaarNumber: '',
  });

  async function load() {
    setLoading(true);
    try { setPartners(await api('/delivery/partners')); }
    catch (e: any) { notify(e.message, 'err'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function openDetail(id: string) {
    try { setDetail(await api(`/delivery/partners/${id}/detail`)); }
    catch (e: any) { notify(e.message, 'err'); }
  }

  function openAdd() {
    setEditing(null);
    setForm({ fullName: '', employeeId: '', mobile: '', email: '', password: '', address: '', serviceArea: 'Kochi', vehicleType: 'BIKE', vehicleRegistration: '', drivingLicenceNo: '', aadhaarNumber: '' });
    setShowForm(true);
  }

  function openEdit(p: any) {
    setEditing(p);
    setForm({
      fullName: p.fullName || '', employeeId: p.employeeId || '', mobile: p.mobile || '',
      email: p.email || '', password: '', address: p.address || '', serviceArea: p.serviceArea || 'Kochi',
      vehicleType: p.vehicleType || 'BIKE', vehicleRegistration: p.vehicleRegistration || '',
      drivingLicenceNo: p.drivingLicenceNo || '', aadhaarNumber: p.aadhaarNumber || '',
    });
    setShowForm(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await api(`/delivery/partners/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: form.fullName, mobile: form.mobile, address: form.address,
            serviceArea: form.serviceArea, vehicleType: form.vehicleType,
            vehicleRegistration: form.vehicleRegistration || null,
            drivingLicenceNo: form.drivingLicenceNo || null,
            aadhaarNumber: form.aadhaarNumber || null,
          }),
        });
        notify('Delivery partner updated!');
      } else {
        await api('/delivery/partners', {
          method: 'POST',
          body: JSON.stringify({ ...form, password: form.password || 'Delivery@123' }),
        });
        notify('Delivery partner added!');
      }
      setShowForm(false);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function applyStatus() {
    if (!confirmToggle) return;
    try {
      await api(`/delivery/partners/${confirmToggle.p.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: confirmToggle.status }) });
      notify(`Partner marked ${confirmToggle.status}.`);
      setConfirmToggle(null);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function removePartner() {
    if (!confirmRemove) return;
    try {
      const res = await api(`/delivery/partners/${confirmRemove.id}`, { method: 'DELETE' });
      notify(res.message || 'Partner archived.');
      setConfirmRemove(null);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  const filtered = partners.filter((p) => !search.trim() || `${p.fullName} ${p.employeeId || ''} ${p.mobile} ${p.vehicleRegistration || ''}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Delivery Partners"
        subtitle="Add riders, monitor online fleet, review earnings/COD cash, or safely archive partners."
        actions={<button onClick={openAdd} className="rw-btn-primary py-2.5 px-4 text-xs"><Plus className="w-4 h-4" /> Add Delivery Partner</button>}
      />

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="rw-input !pl-9 py-2 text-xs" placeholder="Search name, employee ID, mobile or vehicle no..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <span className="text-xs font-bold text-slate-500 ml-auto">{filtered.length} partner{filtered.length === 1 ? '' : 's'}</span>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        {loading ? <SkeletonRows count={4} /> : filtered.length === 0 ? (
          <EmptyState icon={Bike} title="No delivery partners found" description="Add your first rider using the button above." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2.5">Rider</th>
                  <th className="px-3 py-2.5">Vehicle</th>
                  <th className="px-3 py-2.5">Online</th>
                  <th className="px-3 py-2.5">Trips / Earnings</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <p className="font-display font-bold text-xs text-[#0F172A] dark:text-white">{p.fullName}</p>
                      <p className="text-[10px] text-slate-500 font-mono">{p.employeeId || '—'} · {p.mobile}</p>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">{p.vehicleType} · {p.vehicleRegistration || '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{p.isOnline ? <span className="text-emerald-600 font-extrabold">● Online</span> : <span className="text-slate-400">Offline</span>}</td>
                    <td className="px-3 py-2.5 tabular-nums whitespace-nowrap"><b>{p.totalDeliveries}</b> trips · <span className="text-emerald-600 font-bold">{formatINR(p.totalEarnings)}</span></td>
                    <td className="px-3 py-2.5"><StatusBadge status={p.status} /></td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                      <button onClick={() => openDetail(p.id)} className="rw-btn-ghost py-1 px-2 text-[11px]"><Eye className="w-3.5 h-3.5" /></button>
                      <button onClick={() => openEdit(p)} className="rw-btn-ghost py-1 px-2 text-[11px]"><Edit3 className="w-3.5 h-3.5" /></button>
                      {p.status !== 'APPROVED' ? (
                        <button onClick={() => setConfirmToggle({ p, status: 'APPROVED' })} className="py-1 px-2 rounded-lg bg-emerald-50 text-emerald-700 font-bold text-[11px]">Activate</button>
                      ) : (
                        <button onClick={() => setConfirmToggle({ p, status: 'SUSPENDED' })} className="py-1 px-2 rounded-lg bg-amber-50 text-amber-800 font-bold text-[11px]">Suspend</button>
                      )}
                      <button onClick={() => setConfirmRemove(p)} className="p-1.5 rounded-lg bg-rose-50 text-[#F00062]" title="Safe archive"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Partner Drawer */}
      <SideDrawer
        open={showForm}
        title={editing ? `Edit Partner: ${editing.fullName}` : 'Add Delivery Partner'}
        subtitle="Validates duplicate employee IDs and mobile numbers automatically."
        onClose={() => setShowForm(false)}
      >
        <form onSubmit={save} className="space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className="font-bold text-slate-500">Full Name *</label><input className="rw-input mt-1 py-2" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
            {!editing && <div><label className="font-bold text-slate-500">Employee ID (blank = auto)</label><input className="rw-input mt-1 py-2 font-mono" placeholder="RW-DP-XXXX" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} /></div>}
            <div><label className="font-bold text-slate-500">Mobile Number *</label><input className="rw-input mt-1 py-2" required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></div>
            {!editing && <div><label className="font-bold text-slate-500">Email *</label><input className="rw-input mt-1 py-2" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>}
            {!editing && <div><label className="font-bold text-slate-500">Password (default Delivery@123)</label><input className="rw-input mt-1 py-2" type="password" placeholder="Delivery@123" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>}
            <div>
              <label className="font-bold text-slate-500">Vehicle Type</label>
              <select className="rw-input mt-1 py-2" value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
                <option value="BIKE">Bike</option><option value="SCOOTER">Scooter</option><option value="EV">Electric Vehicle</option><option value="CYCLE">Cycle</option><option value="AUTO">Auto</option>
              </select>
            </div>
            <div><label className="font-bold text-slate-500">Vehicle Reg Number</label><input className="rw-input mt-1 py-2" placeholder="KL-07-XX-0000" value={form.vehicleRegistration} onChange={(e) => setForm({ ...form, vehicleRegistration: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Driving Licence No.</label><input className="rw-input mt-1 py-2" value={form.drivingLicenceNo} onChange={(e) => setForm({ ...form, drivingLicenceNo: e.target.value })} /></div>
            <div><label className="font-bold text-slate-500">Service Area</label><input className="rw-input mt-1 py-2" value={form.serviceArea} onChange={(e) => setForm({ ...form, serviceArea: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className="font-bold text-slate-500">Address *</label><input className="rw-input mt-1 py-2" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          </div>
          <button type="submit" className="rw-btn-primary w-full py-3 text-sm">{editing ? 'Update Partner' : 'Create Delivery Partner'}</button>
        </form>
      </SideDrawer>

      {/* Partner Detail Side Drawer */}
      <SideDrawer
        open={Boolean(detail)}
        title={detail?.partner?.fullName || 'Partner Profile'}
        subtitle={detail?.partner ? `${detail.partner.employeeId} · ${detail.partner.mobile}` : ''}
        onClose={() => setDetail(null)}
      >
        {detail && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3"><Bike className="w-4 h-4 mx-auto text-[#2525D9]" /><p className="font-display text-lg font-extrabold mt-1">{detail.partner.totalDeliveries}</p><p className="text-[10px] text-slate-500">Deliveries</p></div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-3"><Wallet className="w-4 h-4 mx-auto text-emerald-600" /><p className="font-display text-base font-extrabold text-emerald-700 mt-1">{formatINR(detail.partner.totalEarnings)}</p><p className="text-[10px] text-slate-500">Earnings</p></div>
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3"><Banknote className="w-4 h-4 mx-auto text-[#F00062]" /><p className="font-display text-base font-extrabold text-[#F00062] mt-1">{formatINR(detail.cash?.pendingAmount || 0)}</p><p className="text-[10px] text-slate-500">COD Due</p></div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-1">
              <p className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-[#2525D9]" /> {detail.partner.mobile}</p>
              <p className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-slate-400" /> {detail.partner.email || '—'}</p>
              <p><b>Vehicle:</b> {detail.partner.vehicleType} ({detail.partner.vehicleRegistration || '—'})</p>
              <p><b>Address:</b> {detail.partner.address}</p>
            </div>
            <div className="space-y-2">
              <p className="text-[10px] font-extrabold uppercase text-slate-500">Recent Assignments ({detail.assignments?.length || 0})</p>
              {(detail.assignments || []).slice(0, 15).map((a: any) => (
                <div key={a.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-3 flex justify-between items-center">
                  <div>
                    <p className="font-mono font-bold text-[#2525D9]">{a.vendorOrder?.subOrderNumber}</p>
                    <p className="text-[10px] text-slate-500">{a.vendorOrder?.vendor?.shopName} · +{formatINR(a.earningAmount)}</p>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
              ))}
            </div>
          </div>
        )}
      </SideDrawer>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title="Update Partner Status?"
        message={`Set ${confirmToggle?.p?.fullName} to ${confirmToggle?.status}?`}
        confirmLabel="Update"
        tone={confirmToggle?.status === 'APPROVED' ? 'primary' : 'danger'}
        onConfirm={applyStatus}
        onCancel={() => setConfirmToggle(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title="Safely Remove Delivery Partner?"
        message={`This archives ${confirmRemove?.fullName} from active operations. Removal is blocked if active assigned orders exist. All delivery and earnings history stays preserved.`}
        confirmLabel="Archive Partner"
        tone="danger"
        onConfirm={removePartner}
        onCancel={() => setConfirmRemove(null)}
      />
    </div>
  );
}

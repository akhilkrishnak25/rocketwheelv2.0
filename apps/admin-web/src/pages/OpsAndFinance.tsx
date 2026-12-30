import { useEffect, useState } from 'react';
import {
  MapPin, Check, X, Truck, IndianRupee, Plus, Bell, Download, ShieldAlert, Search,
} from 'lucide-react';
import { api, formatINR, resolveAsset } from '../lib/api';
import { StatusBadge } from '../components/UI';
import { LeafletMap } from '../components/LeafletMap';

export function CustomersView({ notify }: { notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [customers, setCustomers] = useState<any[]>([]);
  const [q, setQ] = useState('');
  async function load() { try { setCustomers(await api('/admin/customers')); } catch (e: any) { notify(e.message, 'err'); } }
  useEffect(() => { load(); }, []);

  async function toggle(userId: string) {
    await api(`/admin/users/${userId}/toggle-active`, { method: 'PATCH' });
    notify('Customer status updated');
    load();
  }

  const filtered = customers.filter((c) => !q || `${c.user?.fullName} ${c.user?.email} ${c.user?.phone}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-[#0F172A] dark:text-white">Customers</h2>
          <p className="text-xs text-slate-500">{filtered.length} registered accounts</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="rw-input !pl-9 py-2 text-xs" placeholder="Search name, email or phone..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 text-left">
            <tr>
              <th className="px-4 py-3">Name</th><th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Orders</th><th className="px-4 py-3">Addresses</th>
              <th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                <td className="px-4 py-3 font-semibold">{c.user?.fullName}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{c.user?.email}<br />{c.user?.phone}</td>
                <td className="px-4 py-3">{c._count?.orders || 0}</td>
                <td className="px-4 py-3 text-xs">{c.addresses?.[0] ? `${c.addresses[0].city}, ${c.addresses[0].state}` : '—'}</td>
                <td className="px-4 py-3"><StatusBadge status={c.user?.isActive ? 'APPROVED' : 'SUSPENDED'} /></td>
                <td className="px-4 py-3 text-right">
                  <button className="rw-btn-ghost py-1 px-2.5 text-xs" onClick={() => toggle(c.user.id)}>
                    {c.user?.isActive ? 'Suspend' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function VendorsView({ approvalsOnly = false, notify }: { approvalsOnly?: boolean; notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [vendors, setVendors] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [reason, setReason] = useState('');

  async function load() {
    try {
      const list = await api('/vendors');
      setVendors(
        approvalsOnly
          ? list.filter((v: any) => ['SUBMITTED', 'UNDER_REVIEW', 'REVERIFICATION_REQUIRED'].includes(v.status))
          : list
      );
    } catch (e: any) { notify(e.message, 'err'); }
  }
  useEffect(() => { load(); }, [approvalsOnly]);

  async function updateStatus(id: string, status: string) {
    try {
      await api(`/vendors/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, rejectionReason: reason }) });
      notify(`Vendor marked as ${status.replace(/_/g, ' ')}`);
      setSelected(null);
      setReason('');
      load();
    } catch (e: any) { notify(e.message, 'err'); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-[#0F172A] dark:text-white">{approvalsOnly ? 'Vendor Approvals & GPS Verification' : 'All Vendors'}</h2>
          <p className="text-xs text-slate-500">{vendors.length} shops in view</p>
        </div>
      </div>
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 text-left">
              <tr>
                <th className="px-4 py-3">Shop</th><th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Products / Orders</th><th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {vendors.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500 text-sm">No vendors in this queue.</td></tr>
              ) : vendors.map((v) => (
                <tr key={v.id} className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition ${selected?.id === v.id ? 'bg-indigo-50/60 dark:bg-indigo-950/40' : ''}`}>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{v.shopName}</p>
                    <p className="text-xs text-slate-500">{v.ownerName} · {v.mobile}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{v.location ? `${v.location.city}, ${v.location.state}` : 'Missing'}</td>
                  <td className="px-4 py-3 text-xs">{v._count?.products || 0} / {v._count?.vendorOrders || 0}</td>
                  <td className="px-4 py-3"><StatusBadge status={v.status} /></td>
                  <td className="px-4 py-3 text-right">
                    <button className="rw-btn-ghost py-1 px-2.5 text-xs" onClick={() => setSelected(v)}>View Pin</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rw-card p-5 space-y-4">
          {!selected ? (
            <div className="text-center py-10 text-slate-400 text-sm">
              <MapPin className="w-8 h-8 mx-auto mb-2 opacity-50" />
              Select a vendor to verify GPS pin, documents, and approval status.
            </div>
          ) : (
            <>
              <div>
                <h3 className="font-bold text-base">{selected.shopName}</h3>
                <p className="text-xs text-slate-500">{selected.location?.address}</p>
                <p className="text-xs font-mono text-rwBlue mt-1">
                  Lat: {selected.location?.latitude?.toFixed(6)} · Lng: {selected.location?.longitude?.toFixed(6)}
                </p>
              </div>
              {selected.location && (
                <LeafletMap
                  latitude={selected.location.latitude}
                  longitude={selected.location.longitude}
                  height="200px"
                  markers={[{ lat: selected.location.latitude, lng: selected.location.longitude, label: selected.shopName }]}
                />
              )}
              <div className="text-xs space-y-1">
                <p><strong>Radius:</strong> {selected.deliveryRadiusKm} km · <strong>Min Order:</strong> {formatINR(selected.minOrderAmount)}</p>
                <p><strong>Bank/UPI:</strong> {selected.bankName || '—'} / {selected.upiId || '—'}</p>
                <p><strong>Documents:</strong> {selected.documents?.length || 0} uploaded</p>
              </div>
              <input className="rw-input text-xs" placeholder="Rejection reason (if rejecting)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="flex gap-2">
                <button className="rw-btn-primary flex-1 py-2 text-xs" onClick={() => updateStatus(selected.id, 'APPROVED')}>
                  <Check className="w-4 h-4" /> Approve
                </button>
                <button className="rw-btn-pink flex-1 py-2 text-xs" onClick={() => updateStatus(selected.id, 'REJECTED')}>
                  <X className="w-4 h-4" /> Reject
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function DeliveryPartnersView({ notify }: { notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [partners, setPartners] = useState<any[]>([]);
  async function load() { try { setPartners(await api('/delivery/partners')); } catch (e: any) { notify(e.message, 'err'); } }
  useEffect(() => { load(); }, []);

  async function setStatus(id: string, status: string) {
    await api(`/delivery/partners/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    notify(`Partner ${status.toLowerCase()}`);
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-[#0F172A] dark:text-white">Delivery Partners</h2>
          <p className="text-xs text-slate-500">{partners.length} fleet partners</p>
        </div>
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 text-left">
            <tr>
              <th className="px-4 py-3">Rider</th><th className="px-4 py-3">Vehicle</th>
              <th className="px-4 py-3">Online</th><th className="px-4 py-3">Deliveries / Earnings</th>
              <th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {partners.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                <td className="px-4 py-3"><p className="font-semibold">{p.fullName}</p><p className="text-xs text-slate-500">{p.mobile}</p></td>
                <td className="px-4 py-3 text-xs">{p.vehicleType} · {p.vehicleRegistration || '—'}</td>
                <td className="px-4 py-3">{p.isOnline ? <span className="text-emerald-600 font-semibold text-xs">● Online</span> : <span className="text-slate-400 text-xs">Offline</span>}</td>
                <td className="px-4 py-3 text-xs">{p.totalDeliveries} · {formatINR(p.totalEarnings)}</td>
                <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                <td className="px-4 py-3 text-right space-x-2">
                  {p.status !== 'APPROVED' && <button className="rw-btn-primary py-1 px-2.5 text-xs" onClick={() => setStatus(p.id, 'APPROVED')}>Approve</button>}
                  {p.status === 'SUBMITTED' && <button className="rw-btn-pink py-1 px-2.5 text-xs" onClick={() => setStatus(p.id, 'REJECTED')}>Reject</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OrdersView({ notify }: { notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [partners, setPartners] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);

  async function load() {
    try {
      const [o, p] = await Promise.all([api('/orders/admin'), api('/delivery/partners')]);
      setOrders(o);
      setPartners(p.filter((x: any) => x.status === 'APPROVED'));
    } catch (e: any) { notify(e.message, 'err'); }
  }
  useEffect(() => { load(); }, []);

  async function assign(vendorOrderId: string, deliveryPartnerId?: string) {
    try {
      await api('/delivery/assign', { method: 'POST', body: JSON.stringify({ vendorOrderId, deliveryPartnerId: deliveryPartnerId || null }) });
      notify('Delivery partner assigned!');
      load();
    } catch (e: any) { notify(e.message, 'err'); }
  }

  async function updateStatus(id: string, status: string) {
    try {
      await api(`/orders/vendor-orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Order updated to ${status}`);
      load();
    } catch (e: any) { notify(e.message, 'err'); }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-bold">Orders & Multi-Vendor Suborders</h2>
        <button className="rw-btn-ghost py-1.5 text-xs" onClick={load}>Refresh</button>
      </div>
      <div className="grid lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 min-w-0 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 text-left">
              <tr>
                <th className="px-3 py-2.5">Suborder</th><th className="px-3 py-2.5">Shop</th>
                <th className="px-3 py-2.5">Customer</th><th className="px-3 py-2.5">Total</th>
                <th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {orders.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">No orders found.</td></tr>
              ) : orders.map((o) => (
                <tr key={o.id} className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition ${selected?.id === o.id ? 'bg-indigo-50/60 dark:bg-indigo-950/40' : ''}`}>
                  <td className="px-3 py-2.5 font-mono text-[11px] font-semibold whitespace-nowrap">{o.subOrderNumber}</td>
                  <td className="px-3 py-2.5 text-xs truncate max-w-[140px]">{o.vendor?.shopName}</td>
                  <td className="px-3 py-2.5 text-xs truncate max-w-[110px]">{o.order?.customer?.user?.fullName}</td>
                  <td className="px-3 py-2.5 font-semibold whitespace-nowrap">{formatINR(o.totalAmount)}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={o.status} /></td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap"><button className="rw-btn-ghost py-1 px-2 text-xs" onClick={() => setSelected(o)}>Inspect</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rw-card p-5 space-y-4">
          {!selected ? (
            <p className="text-center py-10 text-slate-400 text-sm">Select an order to inspect items, modifications, and assign delivery.</p>
          ) : (
            <>
              <div>
                <p className="font-mono text-xs text-rwBlue font-semibold">{selected.subOrderNumber}</p>
                <h3 className="font-bold">{selected.vendor?.shopName}</h3>
                <StatusBadge status={selected.status} />
              </div>
              <div className="text-xs space-y-1 border-t pt-3">
                {selected.items?.map((it: any) => (
                  <div key={it.id} className={`flex justify-between ${it.isRemoved ? 'line-through text-rose-500' : ''}`}>
                    <span>{it.quantity}× {it.productName} {it.variantName ? `(${it.variantName})` : ''}</span>
                    <span className="font-medium">{formatINR(it.lineTotal)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-bold border-t pt-1.5 mt-1.5">
                  <span>Total (incl. fees/tax)</span><span>{formatINR(selected.totalAmount)}</span>
                </div>
              </div>
              {selected.modifications?.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs">
                  <p className="font-semibold text-amber-800 flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5" /> Modification Trail ({selected.modifications.length})</p>
                  {selected.modifications.map((m: any) => (
                    <p key={m.id} className="mt-1 text-amber-900">{m.status.replace(/_/g, ' ')}: {formatINR(m.previousTotal)} → {formatINR(m.finalTotal ?? m.proposedTotal)}</p>
                  ))}
                </div>
              )}
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> Assign Delivery Partner</p>
                <button className="rw-btn-primary w-full py-2 text-xs" onClick={() => assign(selected.id)}>Auto-Assign Nearest Partner</button>
                <select className="rw-input text-xs py-2" defaultValue="" onChange={(e) => e.target.value && assign(selected.id, e.target.value)}>
                  <option value="">Or manually pick rider...</option>
                  {partners.map((p) => <option key={p.id} value={p.id}>{p.fullName} ({p.isOnline ? 'Online' : 'Offline'})</option>)}
                </select>
                {selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' && (
                  <button className="rw-btn-pink w-full py-2 text-xs" onClick={() => updateStatus(selected.id, 'CANCELLED')}>Cancel Order</button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function FinanceView({ tab, notify }: { tab: 'payments' | 'commissions' | 'settlements'; notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [payments, setPayments] = useState<any[]>([]);
  const [refunds, setRefunds] = useState<any[]>([]);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [commForm, setCommForm] = useState({ name: '', scope: 'VENDOR', vendorId: '', type: 'PERCENTAGE', value: '10' });

  async function load() {
    try {
      if (tab === 'payments') {
        const [p, r] = await Promise.all([api('/admin/payments'), api('/admin/refunds')]);
        setPayments(p); setRefunds(r);
      } else if (tab === 'commissions') {
        const [c, v] = await Promise.all([api('/admin/commissions'), api('/vendors')]);
        setCommissions(c); setVendors(v);
      } else {
        const [s, l, v] = await Promise.all([api('/admin/settlements'), api('/admin/ledger'), api('/vendors')]);
        setSettlements(s); setLedger(l); setVendors(v);
      }
    } catch (e: any) { notify(e.message, 'err'); }
  }
  useEffect(() => { load(); }, [tab]);

  async function addCommission(e: React.FormEvent) {
    e.preventDefault();
    await api('/admin/commissions', {
      method: 'POST',
      body: JSON.stringify({ ...commForm, value: Number(commForm.value), vendorId: commForm.scope === 'VENDOR' ? commForm.vendorId : null }),
    });
    notify('Commission rule saved!');
    setCommForm({ name: '', scope: 'VENDOR', vendorId: '', type: 'PERCENTAGE', value: '10' });
    load();
  }

  async function genSettlement(vendorId: string) {
    try {
      await api('/admin/settlements/generate', { method: 'POST', body: JSON.stringify({ vendorId, cycle: 'WEEKLY' }) });
      notify('Settlement generated!');
      load();
    } catch (e: any) { notify(e.message, 'err'); }
  }

  if (tab === 'payments') {
    return (
      <div className="space-y-5">
        <h2 className="text-xl font-bold">Payments & Refunds</h2>
        <div className="rw-card overflow-x-auto">
          <div className="px-5 py-3 border-b font-bold text-sm">Recent Payments</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
              <tr><th className="px-4 py-2.5">Order</th><th className="px-4 py-2.5">Customer</th><th className="px-4 py-2.5">Method</th><th className="px-4 py-2.5">Amount</th><th className="px-4 py-2.5">Status</th></tr>
            </thead>
            <tbody className="divide-y">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{p.order?.orderNumber}</td>
                  <td className="px-4 py-2.5">{p.order?.customer?.user?.fullName}</td>
                  <td className="px-4 py-2.5">{p.method}</td>
                  <td className="px-4 py-2.5 font-semibold">{formatINR(p.amount)}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="rw-card overflow-x-auto">
          <div className="px-5 py-3 border-b font-bold text-sm">Refund Queue</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
              <tr><th className="px-4 py-2.5">Order</th><th className="px-4 py-2.5">Reason</th><th className="px-4 py-2.5">Amount</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y">
              {refunds.length === 0 ? <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">No refund records yet.</td></tr> : refunds.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{r.vendorOrder?.subOrderNumber || r.order?.orderNumber}</td>
                  <td className="px-4 py-2.5 text-xs">{r.reason}</td>
                  <td className="px-4 py-2.5 font-semibold">{formatINR(r.amount)}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-2.5 text-right">
                    {r.status !== 'PROCESSED' && <button className="rw-btn-primary py-1 px-2.5 text-xs" onClick={async () => { await api(`/admin/refunds/${r.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'PROCESSED' }) }); notify('Refund marked processed'); load(); }}>Mark Processed</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'commissions') {
    return (
      <div className="space-y-5">
        <h2 className="text-xl font-bold">Commission Rules</h2>
        <form onSubmit={addCommission} className="rw-card p-5 grid sm:grid-cols-5 gap-3 items-end">
          <input className="rw-input" required placeholder="Rule Name" value={commForm.name} onChange={(e) => setCommForm({ ...commForm, name: e.target.value })} />
          <select className="rw-input" value={commForm.scope} onChange={(e) => setCommForm({ ...commForm, scope: e.target.value })}>
            <option value="GLOBAL">GLOBAL</option><option value="VENDOR">VENDOR</option>
          </select>
          {commForm.scope === 'VENDOR' ? (
            <select className="rw-input" value={commForm.vendorId} onChange={(e) => setCommForm({ ...commForm, vendorId: e.target.value })}>
              <option value="">Select Vendor</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.shopName}</option>)}
            </select>
          ) : <div />}
          <input className="rw-input" type="number" step="0.1" placeholder="Value (% or ₹)" value={commForm.value} onChange={(e) => setCommForm({ ...commForm, value: e.target.value })} />
          <button className="rw-btn-primary" type="submit"><Plus className="w-4 h-4" /> Save Rule</button>
        </form>
        <div className="rw-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
              <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Scope</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Value</th></tr>
            </thead>
            <tbody className="divide-y">
              {commissions.map((c) => (
                <tr key={c.id}><td className="px-4 py-3 font-semibold">{c.name}</td><td className="px-4 py-3">{c.scope} {c.vendor ? `(${c.vendor.shopName})` : ''}</td><td className="px-4 py-3">{c.type}</td><td className="px-4 py-3 font-bold text-rwBlue">{c.type === 'PERCENTAGE' ? `${c.value}%` : formatINR(c.value)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-xl font-bold">Vendor Settlements & Financial Ledger</h2>
        <div className="flex gap-2 flex-wrap">
          {vendors.filter((v) => v.pendingSettlement > 0).map((v) => (
            <button key={v.id} onClick={() => genSettlement(v.id)} className="rw-btn-primary py-1.5 text-xs">
              <IndianRupee className="w-3.5 h-3.5" /> Settle {v.shopName} ({formatINR(v.pendingSettlement)})
            </button>
          ))}
        </div>
      </div>
      <div className="rw-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
            <tr><th className="px-4 py-3">Ref</th><th className="px-4 py-3">Vendor</th><th className="px-4 py-3">Net Payable</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr>
          </thead>
          <tbody className="divide-y">
            {settlements.length === 0 ? <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">No settlements generated yet.</td></tr> : settlements.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3 font-mono text-xs">{s.settlementNumber}</td>
                <td className="px-4 py-3">{s.vendor?.shopName}</td>
                <td className="px-4 py-3 font-semibold">{formatINR(s.netPayable)}</td>
                <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                <td className="px-4 py-3 text-right space-x-2">
                  {s.status !== 'PAID' && (
                    <button className="rw-btn-primary py-1 px-2.5 text-xs" onClick={async () => { await api(`/admin/settlements/${s.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'PAID', referenceNumber: `TXN-${Date.now()}` }) }); notify('Marked Paid!'); load(); }}>Mark Paid</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rw-card overflow-x-auto">
        <div className="px-5 py-3 border-b font-bold text-sm">Financial Ledger</div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 uppercase text-slate-500 text-left">
            <tr><th className="px-4 py-2">Type</th><th className="px-4 py-2">Description</th><th className="px-4 py-2">Dir</th><th className="px-4 py-2 text-right">Amount</th></tr>
          </thead>
          <tbody className="divide-y">
            {ledger.map((l) => (
              <tr key={l.id}><td className="px-4 py-2 font-medium">{l.type}</td><td className="px-4 py-2">{l.description}</td><td className="px-4 py-2">{l.direction}</td><td className={`px-4 py-2 text-right font-semibold ${l.direction === 'CREDIT' ? 'text-emerald-600' : 'text-rose-600'}`}>{formatINR(l.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function GenericAdminView({ section, notify }: { section: string; notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [data, setData] = useState<any[]>([]);
  const [form, setForm] = useState<any>({});

  async function load() {
    try {
      const map: Record<string, string> = {
        coupons: '/admin/coupons',
        banners: '/admin/banners',
        reviews: '/admin/reviews',
        complaints: '/admin/tickets',
        notifications: '/admin/notifications?all=true',
        settings: '/admin/settings',
        audit: '/admin/audit-logs',
        reports: '/orders/admin',
      };
      if (map[section]) setData(await api(map[section]));
    } catch (e: any) { notify(e.message, 'err'); }
  }
  useEffect(() => { setForm({}); load(); }, [section]);

  if (section === 'coupons') {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-bold">Coupons & Offers</h2>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/admin/coupons', { method: 'POST', body: JSON.stringify({ code: form.code, title: form.title, discountType: form.discountType || 'PERCENTAGE', discountValue: Number(form.discountValue || 10), minOrderValue: Number(form.minOrderValue || 0), expiresAt: new Date(Date.now() + 90 * 86400000).toISOString() }) }); notify('Coupon created!'); setForm({}); load(); }} className="rw-card p-5 grid sm:grid-cols-5 gap-3">
          <input className="rw-input" required placeholder="CODE" value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <input className="rw-input" required placeholder="Offer Title" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select className="rw-input" value={form.discountType || 'PERCENTAGE'} onChange={(e) => setForm({ ...form, discountType: e.target.value })}><option value="PERCENTAGE">%</option><option value="FIXED">Flat ₹</option></select>
          <input className="rw-input" required type="number" placeholder="Value" value={form.discountValue || ''} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} />
          <button className="rw-btn-primary" type="submit">Create Coupon</button>
        </form>
        <div className="grid md:grid-cols-3 gap-4">
          {data.map((c) => (
            <div key={c.id} className="rw-card p-4 space-y-1">
              <div className="flex justify-between"><span className="font-mono font-bold text-rwPink">{c.code}</span><StatusBadge status={c.isActive ? 'APPROVED' : 'SUSPENDED'} /></div>
              <p className="font-semibold text-sm">{c.title}</p>
              <p className="text-xs text-slate-500">{c.discountType === 'PERCENTAGE' ? `${c.discountValue}% off` : `${formatINR(c.discountValue)} off`} · Min {formatINR(c.minOrderValue)} · Used {c.usedCount}×</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'banners') {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-bold">Promotional Banners</h2>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/admin/banners', { method: 'POST', body: JSON.stringify({ title: form.title, subtitle: form.subtitle, imageUrl: form.imageUrl || '/brand/rocketwheel-logo.jpg' }) }); notify('Banner added!'); setForm({}); load(); }} className="rw-card p-5 grid sm:grid-cols-4 gap-3">
          <input className="rw-input" required placeholder="Banner Title" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className="rw-input" placeholder="Subtitle" value={form.subtitle || ''} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} />
          <input className="rw-input" placeholder="Image URL (blank uses logo)" value={form.imageUrl || ''} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
          <button className="rw-btn-primary" type="submit">Add Banner</button>
        </form>
        <div className="grid md:grid-cols-2 gap-4">
          {data.map((b) => (
            <div key={b.id} className="rw-card overflow-hidden flex">
              <img src={resolveAsset(b.imageUrl)} alt={b.title} className="w-36 h-24 object-contain bg-white border-r p-1" />
              <div className="p-4 flex-1">
                <p className="font-bold text-sm">{b.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{b.subtitle}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'settings') {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-bold">Platform Settings</h2>
        <div className="rw-card p-5 space-y-3">
          {data.map((s) => (
            <div key={s.key} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0">
              <div><p className="font-mono text-xs font-semibold text-rwBlue">{s.key}</p><p className="text-xs text-slate-500">{s.description}</p></div>
              <input className="rw-input w-40 py-1.5 text-sm" defaultValue={String(s.value)} onBlur={async (e) => {
                const raw = e.target.value;
                const val = raw === 'true' ? true : raw === 'false' ? false : Number.isFinite(Number(raw)) && raw !== '' ? Number(raw) : raw;
                await api('/admin/settings', { method: 'PUT', body: JSON.stringify([{ key: s.key, value: val }]) });
                notify(`Updated ${s.key}`);
              }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'notifications') {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-bold">Notifications & Broadcast</h2>
        <form onSubmit={async (e) => { e.preventDefault(); const r = await api('/admin/notifications/broadcast', { method: 'POST', body: JSON.stringify(form) }); notify(`Sent to ${r.sentCount} users!`); setForm({}); load(); }} className="rw-card p-5 flex flex-wrap gap-3">
          <input className="rw-input flex-1" required placeholder="Broadcast Title" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className="rw-input flex-[2]" required placeholder="Message body" value={form.body || ''} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          <button className="rw-btn-pink" type="submit"><Bell className="w-4 h-4" /> Send Broadcast</button>
        </form>
        <div className="rw-card divide-y max-h-[420px] overflow-y-auto">
          {data.map((n) => (
            <div key={n.id} className="px-4 py-3 text-sm">
              <p className="font-semibold">{n.title} <span className="text-xs text-slate-400 font-normal">({n.event})</span></p>
              <p className="text-xs text-slate-600">{n.body}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'reports') {
    function exportCsv() {
      const rows = [['SubOrder', 'Vendor', 'Customer', 'Subtotal', 'Commission', 'Total', 'Status']];
      data.forEach((o: any) => rows.push([o.subOrderNumber, o.vendor?.shopName, o.order?.customer?.user?.fullName, o.subtotal, o.commissionAmount, o.totalAmount, o.status]));
      const csv = rows.map((r) => r.join(',')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'rocketwheel-orders-report.csv';
      a.click();
    }
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-xl font-bold">Reports & Exports</h2>
          <button className="rw-btn-primary" onClick={exportCsv}><Download className="w-4 h-4" /> Export Orders CSV</button>
        </div>
        <div className="rw-card p-6 text-sm text-slate-600">Total order records ready for export: <strong>{data.length}</strong></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold capitalize">{section === 'audit' ? 'Audit Logs' : section}</h2>
      <div className="rw-card overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 uppercase text-slate-500 text-left">
            <tr><th className="px-4 py-3">Time</th><th className="px-4 py-3">User</th><th className="px-4 py-3">Action / Subject</th><th className="px-4 py-3">Status / Detail</th></tr>
          </thead>
          <tbody className="divide-y">
            {data.length === 0 ? <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">No records yet.</td></tr> : data.map((row: any) => (
              <tr key={row.id}>
                <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{new Date(row.createdAt).toLocaleString()}</td>
                <td className="px-4 py-2.5 font-medium">{row.user?.fullName || row.createdBy?.fullName || 'System'}</td>
                <td className="px-4 py-2.5">{row.action || row.subject || `${row.targetType} (${row.rating}★)`}</td>
                <td className="px-4 py-2.5">{row.status ? <StatusBadge status={row.status} /> : (row.comment || row.module || '—')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

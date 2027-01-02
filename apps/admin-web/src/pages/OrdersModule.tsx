import { useEffect, useState } from 'react';
import {
  Search, RefreshCw, ShoppingBag, Clock, CheckCircle2, Truck, PackageCheck, XCircle,
  MapPin, Phone, Store, Bike, CreditCard, ShieldAlert, Eye,
} from 'lucide-react';
import { api, formatINR, resolveAsset } from '../lib/api';
import { EmptyState, PageHeader, SideDrawer, SkeletonRows, StatusBadge, ConfirmDialog } from '../components/UI';

const STATUS_TABS = [
  { id: '', label: 'All Orders', key: 'all', icon: ShoppingBag, color: 'text-[#0F172A] dark:text-white' },
  { id: 'new', label: 'New Orders', key: 'new', icon: Clock, color: 'text-amber-600' },
  { id: 'accepted', label: 'Accepted', key: 'accepted', icon: CheckCircle2, color: 'text-[#2525D9]' },
  { id: 'ready', label: 'Ready to Pick Up', key: 'ready', icon: PackageCheck, color: 'text-indigo-600' },
  { id: 'picked_up', label: 'Picked Up', key: 'picked_up', icon: Truck, color: 'text-[#FF6B00]' },
  { id: 'delivered', label: 'Delivered', key: 'delivered', icon: CheckCircle2, color: 'text-emerald-600' },
  { id: 'cancelled', label: 'Cancelled', key: 'cancelled', icon: XCircle, color: 'text-[#F00062]' },
];

export function OrdersModule({
  notify,
  focusVendorOrderId,
  onClearFocus,
  refreshKey = 0,
}: {
  notify: (m: string, t?: 'ok' | 'err') => void;
  focusVendorOrderId?: string | null;
  onClearFocus?: () => void;
  refreshKey?: number;
}) {
  const [group, setGroup] = useState('');
  const [orders, setOrders] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [vendors, setVendors] = useState<any[]>([]);
  const [partners, setPartners] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [partnerFilter, setPartnerFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [confirmCancel, setConfirmCancel] = useState<any>(null);

  async function loadMeta() {
    const [v, p] = await Promise.all([api('/vendors').catch(() => []), api('/delivery/partners').catch(() => [])]);
    setVendors(Array.isArray(v) ? v : []);
    setPartners(Array.isArray(p) ? p.filter((x: any) => x.status === 'APPROVED') : []);
  }

  async function loadOrders() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ withMeta: 'true' });
      if (group) params.set('group', group);
      if (search.trim()) params.set('search', search.trim());
      if (vendorFilter) params.set('vendorId', vendorFilter);
      if (partnerFilter) params.set('partnerId', partnerFilter);
      if (paymentFilter) params.set('paymentStatus', paymentFilter);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      const res = await api(`/orders/admin?${params.toString()}`);
      setOrders(res.orders || []);
      setCounts(res.statusCounts || {});
    } catch (e: any) {
      notify(e.message, 'err');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadMeta(); }, []);
  useEffect(() => {
    const t = setTimeout(() => loadOrders(), 180);
    return () => clearTimeout(t);
  }, [group, search, vendorFilter, partnerFilter, paymentFilter, fromDate, toDate, refreshKey]);

  useEffect(() => {
    if (focusVendorOrderId) {
      api(`/orders/vendor-orders/${focusVendorOrderId}`).then(setSelected).catch(() => {});
      onClearFocus?.();
    }
  }, [focusVendorOrderId]);

  async function assignPartner(vendorOrderId: string, deliveryPartnerId?: string) {
    try {
      await api('/delivery/assign', { method: 'POST', body: JSON.stringify({ vendorOrderId, deliveryPartnerId: deliveryPartnerId || null }) });
      notify('Delivery partner assigned!');
      loadOrders();
      if (selected?.id === vendorOrderId) setSelected(await api(`/orders/vendor-orders/${vendorOrderId}`));
    } catch (e: any) { notify(e.message, 'err'); }
  }

  async function cancelOrder() {
    if (!confirmCancel) return;
    try {
      await api(`/orders/vendor-orders/${confirmCancel.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'CANCELLED' }) });
      notify('Order cancelled.');
      setConfirmCancel(null);
      setSelected(null);
      loadOrders();
    } catch (e: any) { notify(e.message, 'err'); }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Orders Dashboard"
        subtitle="Real-time multi-vendor order lifecycle, rider dispatch, and payment details."
        actions={<button onClick={loadOrders} className="rw-btn-ghost py-2 px-3 text-xs"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>}
      />

      {/* Order Status Summary Cards / Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5">
        {STATUS_TABS.map(({ id, label, key, icon: Icon, color }) => {
          const active = group === id;
          return (
            <button
              key={key}
              onClick={() => setGroup(id)}
              className={`rounded-2xl border p-3.5 text-left transition ${
                active
                  ? 'border-[#2525D9] bg-indigo-50/70 dark:bg-indigo-950/50 shadow-sm'
                  : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-4 h-4 ${color}`} />
                <span className="font-display text-lg font-extrabold text-[#0F172A] dark:text-white tabular-nums">{counts[key] ?? 0}</span>
              </div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mt-1.5 truncate">{label}</p>
            </button>
          );
        })}
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="rw-input !pl-9 py-2 text-xs" placeholder="Order ID, customer, mobile or shop..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="rw-input !w-44 py-2 text-xs" value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)}>
            <option value="">All Vendors</option>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.shopName}</option>)}
          </select>
          <select className="rw-input !w-36 py-2 text-xs" value={partnerFilter} onChange={(e) => setPartnerFilter(e.target.value)}>
            <option value="">All Riders</option>
            {partners.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
          </select>
          <select className="rw-input !w-36 py-2 text-xs" value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)}>
            <option value="">All Payments</option>
            <option value="CAPTURED">Paid</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
          </select>
          <div className="flex items-center gap-1.5 shrink-0">
            <input type="date" className="rw-input !w-36 py-2 px-2 text-[11px]" value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="From date" />
            <input type="date" className="rw-input !w-36 py-2 px-2 text-[11px]" value={toDate} onChange={(e) => setToDate(e.target.value)} title="To date" />
          </div>
        </div>
      </div>

      {/* Orders Data Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <SkeletonRows count={5} />
        ) : orders.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="No orders match this view" description="Adjust filters or switch status tabs to inspect other orders." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2.5">Order</th>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Vendor / Rider</th>
                  <th className="px-3 py-2.5">Items</th>
                  <th className="px-3 py-2.5">Total</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {orders.map((o) => {
                  const rider = o.deliveryAssignments?.[0]?.deliveryPartner;
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <p className="font-mono text-[11px] font-extrabold text-[#2525D9]">{o.subOrderNumber}</p>
                        <p className="text-[10px] text-slate-400">{new Date(o.createdAt).toLocaleDateString()}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-bold text-[#0F172A] dark:text-white truncate max-w-[125px]">{o.order?.customer?.user?.fullName || '—'}</p>
                        <p className="text-[10px] text-slate-500">{o.order?.customer?.user?.phone || ''}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[145px]">{o.vendor?.shopName}</p>
                        <p className="text-[10px] text-slate-400 truncate max-w-[145px]">{rider ? `Rider: ${rider.fullName}` : 'Unassigned'}</p>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {o.items?.length || 0} item{(o.items?.length || 0) === 1 ? '' : 's'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        <p className="font-display font-extrabold text-xs">{formatINR(o.totalAmount)}</p>
                        <p className="text-[10px] text-slate-500">{o.order?.paymentMethod} · {o.order?.paymentStatus}</p>
                      </td>
                      <td className="px-3 py-2.5"><StatusBadge status={o.status} /></td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button onClick={() => setSelected(o)} className="rw-btn-ghost py-1 px-2 text-[11px]">
                          <Eye className="w-3.5 h-3.5" /> Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Complete Order Detail Side Drawer */}
      <SideDrawer
        open={Boolean(selected)}
        title={selected?.subOrderNumber || 'Order Details'}
        subtitle={selected ? `Parent Order ${selected.order?.orderNumber || ''} · ${new Date(selected.createdAt).toLocaleString()}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <StatusBadge status={selected.status} />
                {selected.deliveryOtp && <span className="font-mono font-bold text-[11px] bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full">OTP: {selected.deliveryOtp}</span>}
              </div>
              {selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' && (
                <button onClick={() => setConfirmCancel(selected)} className="rw-btn-pink py-1.5 px-3 text-[11px]">Cancel Order</button>
              )}
            </div>

            {/* Customer & Vendor Cards */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-1.5">
                <p className="text-[10px] font-extrabold uppercase text-slate-500">Customer Details</p>
                <p className="font-display font-bold text-sm">{selected.order?.customer?.user?.fullName}</p>
                <p className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><Phone className="w-3.5 h-3.5 text-[#2525D9]" /> {selected.order?.customer?.user?.phone || '—'}</p>
                <p className="flex items-start gap-1.5 text-slate-600 dark:text-slate-300">
                  <MapPin className="w-3.5 h-3.5 text-[#F00062] shrink-0 mt-0.5" />
                  <span>{selected.order?.deliveryAddress?.addressLine1}, {selected.order?.deliveryAddress?.city}, {selected.order?.deliveryAddress?.state} {selected.order?.deliveryAddress?.postalCode}</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-1.5">
                <p className="text-[10px] font-extrabold uppercase text-slate-500">Vendor Details</p>
                <p className="font-display font-bold text-sm flex items-center gap-1.5"><Store className="w-3.5 h-3.5 text-[#FF6B00]" /> {selected.vendor?.shopName}</p>
                <p className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><Phone className="w-3.5 h-3.5 text-[#FF6B00]" /> {selected.vendor?.mobile || '—'}</p>
                <p className="text-slate-600 dark:text-slate-300">{selected.vendor?.location?.address}, {selected.vendor?.location?.city}</p>
              </div>
            </div>

            {/* Order Items */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2.5">
              <p className="text-[10px] font-extrabold uppercase text-slate-500">Order Items ({selected.items?.length || 0})</p>
              {(selected.items || []).map((it: any) => (
                <div key={it.id} className={`flex items-center gap-3 pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0 ${it.isRemoved ? 'line-through text-rose-500' : ''}`}>
                  <img src={resolveAsset(it.imageUrl)} alt="" className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold truncate">{it.productName}</p>
                    <p className="text-[11px] text-slate-500">{it.variantName || 'Standard'} · {it.quantity} × {formatINR(it.unitPrice)}</p>
                  </div>
                  <span className="font-display font-extrabold tabular-nums">{formatINR(it.lineTotal)}</span>
                </div>
              ))}
            </div>

            {/* Payment Breakdown */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-4 space-y-1.5 tabular-nums">
              <p className="text-[10px] font-extrabold uppercase text-slate-500 flex items-center gap-1.5 mb-2"><CreditCard className="w-3.5 h-3.5" /> Payment Details ({selected.order?.paymentMethod} · {selected.order?.paymentStatus})</p>
              <div className="flex justify-between"><span>Subtotal</span><span>{formatINR(selected.subtotal)}</span></div>
              <div className="flex justify-between"><span>Delivery Charge</span><span>{formatINR(selected.deliveryCharge)}</span></div>
              <div className="flex justify-between"><span>Platform Fee</span><span>{formatINR(selected.platformFee)}</span></div>
              <div className="flex justify-between"><span>Taxes</span><span>{formatINR(selected.taxAmount)}</span></div>
              {selected.discountAmount > 0 && <div className="flex justify-between text-emerald-600 font-bold"><span>Discount {selected.order?.couponCode ? `(${selected.order.couponCode})` : ''}</span><span>−{formatINR(selected.discountAmount)}</span></div>}
              <div className="flex justify-between font-display font-extrabold text-sm pt-2 border-t border-slate-200 dark:border-slate-700"><span>Final Payable</span><span>{formatINR(selected.totalAmount)}</span></div>
            </div>

            {/* Delivery Assignment */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2.5">
              <p className="text-[10px] font-extrabold uppercase text-slate-500 flex items-center gap-1.5"><Bike className="w-3.5 h-3.5 text-emerald-600" /> Delivery Details</p>
              {selected.deliveryAssignments?.[0]?.deliveryPartner ? (
                <div className="flex justify-between items-center">
                  <div>
                    <p className="font-bold">{selected.deliveryAssignments[0].deliveryPartner.fullName}</p>
                    <p className="text-[11px] text-slate-500">{selected.deliveryAssignments[0].deliveryPartner.mobile} · {selected.deliveryAssignments[0].deliveryPartner.vehicleType}</p>
                  </div>
                  <StatusBadge status={selected.deliveryAssignments[0].status} />
                </div>
              ) : <p className="text-slate-400">No delivery partner assigned yet.</p>}
              {selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <button onClick={() => assignPartner(selected.id)} className="rw-btn-primary py-2 px-3 text-xs">Auto-Assign Nearest</button>
                  <select className="rw-input py-2 text-xs flex-1 min-w-[160px]" defaultValue="" onChange={(e) => e.target.value && assignPartner(selected.id, e.target.value)}>
                    <option value="">Manually assign rider…</option>
                    {partners.map((p) => <option key={p.id} value={p.id}>{p.fullName} ({p.isOnline ? 'Online' : 'Offline'})</option>)}
                  </select>
                </div>
              )}
            </div>

            {/* Modification Audit */}
            {selected.modifications?.length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-1">
                <p className="font-bold text-amber-900 flex items-center gap-1.5"><ShieldAlert className="w-4 h-4" /> Modification History ({selected.modifications.length})</p>
                {selected.modifications.map((m: any) => (
                  <p key={m.id} className="text-[11px] text-amber-800">{m.status.replace(/_/g, ' ')}: {formatINR(m.previousTotal)} → {formatINR(m.finalTotal ?? m.proposedTotal)}</p>
                ))}
              </div>
            )}

            {/* Order Timeline */}
            <div className="space-y-2.5">
              <p className="text-[10px] font-extrabold uppercase text-slate-500">Order Timeline</p>
              <div className="border-l-2 border-slate-200 dark:border-slate-700 pl-4 space-y-3">
                {(selected.statusHistory || []).map((h: any) => (
                  <div key={h.id} className="relative">
                    <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-[#2525D9] ring-4 ring-white dark:ring-slate-900" />
                    <p className="font-bold text-[#0F172A] dark:text-white">{h.toStatus.replace(/_/g, ' ')}</p>
                    <p className="text-[11px] text-slate-500">{new Date(h.createdAt).toLocaleString()} {h.actorRole ? `· ${h.actorRole}` : ''}</p>
                    {h.note && <p className="text-[11px] text-slate-400">{h.note}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </SideDrawer>

      <ConfirmDialog
        open={Boolean(confirmCancel)}
        title="Cancel Order?"
        message={`Cancel ${confirmCancel?.subOrderNumber}? Historical order records will be preserved.`}
        confirmLabel="Cancel Order"
        tone="danger"
        onConfirm={cancelOrder}
        onCancel={() => setConfirmCancel(null)}
      />
    </div>
  );
}

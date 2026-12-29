import { useEffect, useState } from 'react';
import {
  MapPin, Navigation, Phone, X, ArrowLeft, Download, CheckCircle2, Package,
  RefreshCw, ClipboardList, Calendar,
} from 'lucide-react';
import { api, formatINR, getToken, API_BASE } from '../lib/api';
import { LeafletMap } from '../../../admin-web/src/components/LeafletMap';

function OrderStatusChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    OFFERED: 'bg-amber-50 text-amber-800 border-amber-200',
    ACCEPTED: 'bg-blue-50 text-rwBlue border-blue-200',
    PICKED_UP: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
    CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
    EXPIRED: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  const label = status === 'PICKED_UP' ? 'OUT FOR DELIVERY' : status === 'ACCEPTED' ? 'PICKUP PENDING' : status === 'OFFERED' ? 'NEW REQUEST' : status;
  return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${map[status] || 'bg-slate-100 text-slate-600'}`}>{label}</span>;
}

export function OrderDetailModal({
  assignment,
  onClose,
}: {
  assignment: any;
  onClose: () => void;
}) {
  const vo = assignment?.vendorOrder;
  if (!vo) return null;
  const isCod = vo.order?.paymentMethod === 'COD';
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-2">
      <div className="bg-white w-full max-w-md rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-start">
          <div>
            <p className="font-mono text-xs font-bold text-rwBlue">{vo.subOrderNumber}</p>
            <h3 className="font-bold text-base">Order Details</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex items-center justify-between bg-slate-50 rounded-xl p-3 text-xs">
          <div>
            <p className="text-slate-500">Order Date</p>
            <p className="font-semibold">{new Date(vo.createdAt).toLocaleString()}</p>
          </div>
          <OrderStatusChip status={assignment.status} />
        </div>
        {assignment.deliveredAt && (
          <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 font-medium">
            Delivered at: {new Date(assignment.deliveredAt).toLocaleString()}
          </p>
        )}

        <div className="rw-card p-3 text-xs space-y-1">
          <p className="text-[10px] font-bold uppercase text-slate-500">Vendor Information</p>
          <p className="font-bold text-sm">{vo.vendor?.shopName}</p>
          <p className="text-slate-600">{vo.vendor?.location?.address}, {vo.vendor?.location?.city}</p>
        </div>

        <div className="rw-card p-3 text-xs space-y-1">
          <p className="text-[10px] font-bold uppercase text-slate-500">Customer Information</p>
          <p className="font-bold text-sm">{vo.order?.customer?.user?.fullName || 'Customer'}</p>
          <p className="text-slate-600">{vo.order?.deliveryAddress?.addressLine1}, {vo.order?.deliveryAddress?.city}</p>
          <p className="text-slate-500 flex items-center gap-1"><Phone className="w-3 h-3" /> {vo.order?.customer?.user?.phone || 'Hidden'}</p>
        </div>

        <div className="rw-card p-3 text-xs space-y-1.5">
          <p className="text-[10px] font-bold uppercase text-slate-500">Ordered Items ({vo.items?.length || 0})</p>
          {(vo.items || []).map((it: any) => (
            <div key={it.id} className="flex justify-between py-1 border-b last:border-0 border-slate-100">
              <span>{it.quantity}× {it.productName} {it.variantName ? `(${it.variantName})` : ''}</span>
              <span className="font-semibold">{formatINR(it.lineTotal)}</span>
            </div>
          ))}
        </div>

        <div className="rw-card p-3 text-xs space-y-1.5">
          <p className="text-[10px] font-bold uppercase text-slate-500">Payment Information</p>
          <div className="flex justify-between"><span>Payment Method</span><span className={`font-bold ${isCod ? 'text-orange-600' : 'text-emerald-600'}`}>{vo.order?.paymentMethod}</span></div>
          <div className="flex justify-between"><span>Total Order Amount</span><span className="font-bold text-sm">{formatINR(vo.totalAmount)}</span></div>
          {isCod && assignment.status === 'DELIVERED' && (
            <div className="flex justify-between text-orange-700 bg-orange-50 rounded-lg px-2 py-1 font-bold">
              <span>COD Cash Collected</span><span>{formatINR(assignment.codCollection?.amount ?? vo.totalAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-emerald-700 pt-1 border-t">
            <span>Your Delivery Earning</span><span className="font-bold">{formatINR(assignment.earningRecord?.totalEarning ?? assignment.earningAmount)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OrdersTab({
  notify,
  onRespondOffer,
  onPickup,
  onComplete,
  onPingGps,
  onOpenLog,
  refreshKey = 0,
}: {
  notify: (m: string, err?: boolean) => void;
  onRespondOffer: (id: string, action: 'ACCEPT' | 'REJECT') => Promise<void>;
  onPickup: (id: string) => Promise<void>;
  onComplete: (id: string, otp: string) => Promise<void>;
  onPingGps: (id: string) => void;
  onOpenLog: () => void;
  refreshKey?: number;
}) {
  const [cat, setCat] = useState<'new' | 'accepted' | 'pickup_pending' | 'picked_up' | 'out_for_delivery' | 'delivered' | 'cancelled'>('new');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [detail, setDetail] = useState<any>(null);

  async function load() {
    setLoading(true);
    try {
      setData(await api(`/delivery/me/orders?category=${cat}`));
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [cat, refreshKey]);

  const categories = [
    { id: 'new', label: 'New', count: data?.counts?.new },
    { id: 'accepted', label: 'Accepted', count: data?.counts?.accepted },
    { id: 'pickup_pending', label: 'Pickup Pending', count: data?.counts?.pickup_pending },
    { id: 'picked_up', label: 'Picked Up', count: data?.counts?.picked_up },
    { id: 'out_for_delivery', label: 'Out for Delivery', count: data?.counts?.out_for_delivery },
    { id: 'delivered', label: 'Delivered', count: data?.counts?.delivered },
    { id: 'cancelled', label: 'Cancelled', count: data?.counts?.cancelled },
  ];

  return (
    <main className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-lg">Order Activity</h2>
        <div className="flex gap-1.5">
          <button onClick={onOpenLog} className="rw-btn-ghost py-1.5 px-2.5 text-[11px]">
            <ClipboardList className="w-3.5 h-3.5 text-rwBlue" /> Orders Log
          </button>
          <button onClick={load} className="p-2 rounded-xl border bg-white">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setCat(c.id as any)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
              cat === c.id ? 'bg-rwBlue text-white border-rwBlue' : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {c.label} {c.count != null ? `(${c.count})` : ''}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="space-y-3 animate-pulse"><div className="h-32 bg-slate-200 rounded-2xl" /><div className="h-32 bg-slate-200 rounded-2xl" /></div>
      ) : data?.orders?.length === 0 ? (
        <div className="rw-card p-10 text-center text-xs text-slate-500">
          <Package className="w-10 h-10 mx-auto mb-2 text-slate-300" />
          No orders in this category.
        </div>
      ) : (
        <div className="space-y-3">
          {data?.orders?.map((a: any) => {
            const vo = a.vendorOrder;
            const shopLat = vo.vendor?.location?.latitude || 9.967;
            const shopLng = vo.vendor?.location?.longitude || 76.286;
            const dropLat = vo.order?.deliveryAddress?.latitude || 9.961;
            const dropLng = vo.order?.deliveryAddress?.longitude || 76.29;
            const isCod = vo.order?.paymentMethod === 'COD';
            return (
              <div key={a.id} className="rw-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold text-rwBlue">{vo.subOrderNumber}</p>
                    <p className="font-bold text-sm">{vo.vendor?.shopName}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <OrderStatusChip status={a.status} />
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isCod ? 'bg-orange-50 text-orange-700' : 'bg-emerald-50 text-emerald-700'}`}>
                      {isCod ? `COD ${formatINR(vo.totalAmount)}` : `PAID ${formatINR(vo.totalAmount)}`}
                    </span>
                  </div>
                </div>

                <div className="text-xs space-y-1 text-slate-600">
                  <p><MapPin className="w-3.5 h-3.5 inline text-rwBlue mr-1" /><b>Pickup:</b> {vo.vendor?.location?.address}</p>
                  <p><MapPin className="w-3.5 h-3.5 inline text-rwPink mr-1" /><b>Drop:</b> {vo.order?.customer?.user?.fullName} — {vo.order?.deliveryAddress?.addressLine1}</p>
                  <p className="text-[11px] text-slate-500">{vo.items?.length || 0} item(s) · Earn <b className="text-emerald-700">{formatINR(a.earningAmount)}</b></p>
                </div>

                {(a.status === 'ACCEPTED' || a.status === 'PICKED_UP') && (
                  <LeafletMap
                    latitude={a.status === 'ACCEPTED' ? shopLat : dropLat}
                    longitude={a.status === 'ACCEPTED' ? shopLng : dropLng}
                    height="150px"
                    markers={[
                      { lat: shopLat, lng: shopLng, label: `Vendor: ${vo.vendor?.shopName}` },
                      { lat: dropLat, lng: dropLng, label: 'Customer Drop' },
                    ]}
                  />
                )}

                <div className="flex flex-wrap gap-2">
                  <button onClick={() => setDetail(a)} className="rw-btn-ghost py-2 px-3 text-xs">View Details</button>
                  {a.status === 'OFFERED' && (
                    <>
                      <button onClick={async () => { await onRespondOffer(a.id, 'REJECT'); load(); }} className="rw-btn-pink py-2 px-3 text-xs flex-1">Reject</button>
                      <button onClick={async () => { await onRespondOffer(a.id, 'ACCEPT'); load(); }} className="rw-btn-primary bg-emerald-600 py-2 px-3 text-xs flex-1">Accept Order</button>
                    </>
                  )}
                  {(a.status === 'ACCEPTED' || a.status === 'PICKED_UP') && (
                    <>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${a.status === 'ACCEPTED' ? `${shopLat},${shopLng}` : `${dropLat},${dropLng}`}`}
                        target="_blank" rel="noreferrer"
                        className="rw-btn-ghost py-2 px-3 text-xs flex-1"
                      >
                        <Navigation className="w-3.5 h-3.5" /> {a.status === 'ACCEPTED' ? 'Nav Vendor' : 'Nav Customer'}
                      </a>
                      <button onClick={() => onPingGps(a.id)} className="rw-btn-ghost py-2 px-3 text-xs">Ping GPS</button>
                    </>
                  )}
                </div>

                {a.status === 'ACCEPTED' && (
                  <button onClick={async () => { await onPickup(a.id); load(); }} className="rw-btn-primary w-full py-2.5 text-xs">
                    Confirm Pickup from Vendor
                  </button>
                )}
                {a.status === 'PICKED_UP' && (
                  <div className="flex gap-2">
                    <input
                      className="rw-input py-2 text-xs font-mono tracking-widest"
                      placeholder="4-digit Customer OTP"
                      value={otpInputs[a.id] || ''}
                      onChange={(e) => setOtpInputs({ ...otpInputs, [a.id]: e.target.value })}
                    />
                    <button onClick={async () => { await onComplete(a.id, otpInputs[a.id] || ''); load(); }} className="rw-btn-primary bg-emerald-600 px-4 py-2 text-xs shrink-0">
                      Confirm Delivery
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {detail && <OrderDetailModal assignment={detail} onClose={() => setDetail(null)} />}
    </main>
  );
}

export function OrdersLogView({
  onBack,
  notify,
}: {
  onBack: () => void;
  notify: (m: string, err?: boolean) => void;
}) {
  const [range, setRange] = useState('month');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<any>(null);

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ category: 'delivered', range });
      if (range === 'custom' && start) qs.set('start', start);
      if (range === 'custom' && end) qs.set('end', end);
      setData(await api(`/delivery/me/orders?${qs.toString()}`));
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { if (range !== 'custom' || (start && end)) load(); }, [range, start, end]);

  return (
    <div className="min-h-screen bg-[#F5F7FB] pb-12 max-w-lg mx-auto">
      <header className="sticky top-0 z-30 bg-white border-b px-4 py-3 flex items-center gap-2.5">
        <button onClick={onBack} className="p-2 -ml-2 rounded-xl hover:bg-slate-100"><ArrowLeft className="w-5 h-5" /></button>
        <div>
          <h1 className="font-bold text-base leading-tight">Orders Log</h1>
          <p className="text-[11px] text-slate-500">Successfully delivered orders history</p>
        </div>
      </header>
      <main className="p-4 space-y-3">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            ['today', 'Today'],
            ['yesterday', 'Yesterday'],
            ['week', 'This Week'],
            ['month', 'This Month'],
            ['custom', 'Custom'],
          ].map(([id, label]) => (
            <button key={id} onClick={() => setRange(id)} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${range === id ? 'bg-rwBlue text-white border-rwBlue' : 'bg-white text-slate-600 border-slate-200'}`}>
              {label}
            </button>
          ))}
        </div>
        {range === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <input className="rw-input text-xs py-2" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            <input className="rw-input text-xs py-2" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
        )}
        {loading && !data ? (
          <div className="h-32 bg-slate-200 rounded-2xl animate-pulse" />
        ) : data?.orders?.length === 0 ? (
          <div className="rw-card p-10 text-center text-xs text-slate-500">
            <CheckCircle2 className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            No delivered orders in this period.
          </div>
        ) : data?.orders?.map((a: any) => {
          const vo = a.vendorOrder;
          return (
            <button key={a.id} onClick={() => setDetail(a)} className="w-full text-left rw-card p-3.5 space-y-2 hover:border-rwBlue/40 transition">
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-mono text-xs font-bold text-rwBlue">{vo.subOrderNumber}</p>
                  <p className="font-bold text-sm">{vo.vendor?.shopName}</p>
                  <p className="text-[11px] text-slate-500">{vo.order?.customer?.user?.fullName} · {vo.items?.length || 0} item(s)</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-sm">{formatINR(vo.totalAmount)}</p>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">DELIVERED</span>
                </div>
              </div>
              <div className="flex justify-between text-[10px] text-slate-500 border-t pt-1.5">
                <span>{a.deliveredAt ? new Date(a.deliveredAt).toLocaleString() : ''}</span>
                <span className="font-bold text-slate-700">{vo.order?.paymentMethod}</span>
              </div>
            </button>
          );
        })}
      </main>
      {detail && <OrderDetailModal assignment={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

export function ReportsTab({ notify }: { notify: (m: string, err?: boolean) => void }) {
  const [range, setRange] = useState('month');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sub, setSub] = useState<'daily' | 'orders' | 'cod' | 'earnings' | 'deposits'>('daily');

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom' && start) qs.set('start', start);
      if (range === 'custom' && end) qs.set('end', end);
      setData(await api(`/delivery/me/reports?${qs.toString()}`));
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { if (range !== 'custom' || (start && end)) load(); }, [range, start, end]);

  async function exportCsv() {
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom' && start) qs.set('start', start);
      if (range === 'custom' && end) qs.set('end', end);
      const res = await fetch(`${API_BASE}/delivery/me/reports/export?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `rocketwheel-delivery-report-${range}.csv`;
      a.click();
      notify('CSV report exported!');
    } catch (e: any) {
      notify(e.message, true);
    }
  }

  const s = data?.summary;

  return (
    <main className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-lg">Reports</h2>
        <button onClick={exportCsv} className="rw-btn-primary py-1.5 px-3 text-xs">
          <Download className="w-3.5 h-3.5" /> CSV
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          ['today', 'Today'],
          ['yesterday', 'Yesterday'],
          ['last7', 'Last 7 Days'],
          ['month', 'This Month'],
          ['prev_month', 'Prev Month'],
          ['custom', 'Custom'],
        ].map(([id, label]) => (
          <button key={id} onClick={() => setRange(id)} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${range === id ? 'bg-rwBlue text-white border-rwBlue' : 'bg-white text-slate-600 border-slate-200'}`}>
            {label}
          </button>
        ))}
      </div>
      {range === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <input className="rw-input text-xs py-2" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          <input className="rw-input text-xs py-2" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-2 gap-2.5 animate-pulse">
          {[1,2,3,4,5,6].map((i) => <div key={i} className="h-20 bg-slate-200 rounded-2xl" />)}
        </div>
      ) : s && (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rw-card p-3"><p className="text-[10px] uppercase font-bold text-slate-500">Assigned Orders</p><p className="text-xl font-bold mt-0.5">{s.totalAssignedOrders}</p></div>
            <div className="rw-card p-3"><p className="text-[10px] uppercase font-bold text-slate-500">Accepted Orders</p><p className="text-xl font-bold text-rwBlue mt-0.5">{s.totalAcceptedOrders}</p></div>
            <div className="rw-card p-3"><p className="text-[10px] uppercase font-bold text-slate-500">Delivered Orders</p><p className="text-xl font-bold text-emerald-600 mt-0.5">{s.totalDeliveredOrders}</p></div>
            <div className="rw-card p-3"><p className="text-[10px] uppercase font-bold text-slate-500">Cancelled / Rejected</p><p className="text-xl font-bold text-rose-600 mt-0.5">{s.totalCancelledOrders} / {s.totalRejectedOrders}</p></div>
            <div className="rw-card p-3"><p className="text-[10px] uppercase font-bold text-slate-500">COD Orders ({s.totalCodOrders})</p><p className="text-lg font-bold text-orange-600 mt-0.5">{formatINR(s.totalCashCollected)}</p></div>
            <div className="rw-card p-3"><p className="text-[10px] uppercase font-bold text-slate-500">Delivery Earnings</p><p className="text-lg font-bold text-emerald-600 mt-0.5">{formatINR(s.totalDeliveryEarnings)}</p></div>
          </div>
          <div className="rw-card p-3 bg-amber-50 border-amber-200 flex justify-between items-center text-xs">
            <span className="font-semibold text-amber-900">Pending Company Cash</span>
            <span className="font-bold text-base text-rose-600">{formatINR(s.pendingCompanyCash)}</span>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {[
              ['daily', 'Date-wise'],
              ['orders', 'Orders'],
              ['cod', 'COD'],
              ['earnings', 'Earnings'],
              ['deposits', 'Deposits'],
            ].map(([id, label]) => (
              <button key={id} onClick={() => setSub(id as any)} className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold ${sub === id ? 'bg-slate-900 text-white' : 'bg-white border text-slate-600'}`}>
                {label}
              </button>
            ))}
          </div>

          {sub === 'daily' && (
            <div className="space-y-2">
              {data.dailyBreakdown.length === 0 ? <div className="rw-card p-6 text-center text-xs text-slate-500">No data for this period.</div> : data.dailyBreakdown.map((d: any) => (
                <div key={d.date} className="rw-card p-3 text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-rwBlue" /> {d.date}</span>
                    <span className="text-emerald-600">{formatINR(d.earnings)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Assigned: {d.assigned} · Delivered: {d.delivered} · Cancelled: {d.cancelled}</span>
                    <span className="text-orange-600 font-semibold">COD: {formatINR(d.codCollected)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {sub === 'orders' && (
            <div className="space-y-2">
              {data.orders.length === 0 ? <div className="rw-card p-6 text-center text-xs text-slate-500">No orders found.</div> : data.orders.map((o: any) => (
                <div key={o.id} className="rw-card p-3 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-mono font-bold text-rwBlue">{o.orderNumber}</p>
                    <p className="text-slate-600">{o.vendorName} · {o.paymentMethod}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{formatINR(o.orderAmount)}</p>
                    <OrderStatusChip status={o.status} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {sub === 'cod' && (
            <div className="space-y-2">
              {data.collections.length === 0 ? <div className="rw-card p-6 text-center text-xs text-slate-500">No COD collections.</div> : data.collections.map((c: any) => (
                <div key={c.id} className="rw-card p-3 flex justify-between text-xs">
                  <div><p className="font-mono font-bold text-rwBlue">{c.orderNumber}</p><p className="text-slate-500">{c.vendorName}</p></div>
                  <span className="font-bold text-orange-600">{formatINR(c.amount)}</span>
                </div>
              ))}
            </div>
          )}

          {sub === 'earnings' && (
            <div className="space-y-2">
              {data.earnings.length === 0 ? <div className="rw-card p-6 text-center text-xs text-slate-500">No earnings records.</div> : data.earnings.map((e: any) => (
                <div key={e.id} className="rw-card p-3 flex justify-between text-xs">
                  <div><p className="font-mono font-bold text-rwBlue">{e.orderNumber}</p><p className="text-slate-500">{e.vendorName} · Base {formatINR(e.baseEarning)} + Bonus {formatINR(e.incentiveAmount)}</p></div>
                  <span className="font-bold text-emerald-600">{formatINR(e.totalEarning)}</span>
                </div>
              ))}
            </div>
          )}

          {sub === 'deposits' && (
            <div className="space-y-2">
              {data.deposits.length === 0 ? <div className="rw-card p-6 text-center text-xs text-slate-500">No deposit requests.</div> : data.deposits.map((d: any) => (
                <div key={d.id} className="rw-card p-3 flex justify-between items-center text-xs">
                  <div><p className="font-mono font-bold text-rwBlue">{d.depositCode}</p><p className="text-slate-500">{d.method} · {d.status.replace(/_/g, ' ')}</p></div>
                  <span className="font-bold">{formatINR(d.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}

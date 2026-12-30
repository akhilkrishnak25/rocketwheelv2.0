import { useState } from 'react';
import {
  TrendingUp, ShoppingBag, Clock, AlertTriangle, Star, Plus, Package,
  Search, Edit3, Printer, Check, X, Phone, Truck, Flame, Timer,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api, formatINR } from '../lib/api';

export function HomeTab({
  overview,
  t,
  onToggleOpen,
  onToggleRush,
  onGoProducts,
  onGoInventory,
  onGoOrders,
}: any) {
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  if (!overview) return <div className="p-8 text-center text-sm text-slate-500 animate-pulse">Loading dashboard...</div>;
  const { vendor, kpis, charts, lowStockProducts, bestSellingProducts, recentOrders } = overview;

  return (
    <div className="space-y-4">
      {/* Clean Merchant Status Control Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider font-extrabold text-[#FF6B00]">{vendor.categoryName}</p>
          <h2 className="font-display text-lg font-extrabold text-[#0F172A] dark:text-white leading-tight truncate">{vendor.shopName}</h2>
          <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-600"><Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> {vendor.rating} ({vendor.ratingCount})</span>
            <span>•</span>
            <span className="font-medium">{vendor.status.replace(/_/g, ' ')}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleRush}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 border transition ${vendor.rushHourMode ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
          >
            <Flame className="w-3.5 h-3.5" /> {t.rushHour}
          </button>
          <button
            onClick={onToggleOpen}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${vendor.isOpen && !vendor.emergencyClosed ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-900 text-white'}`}
          >
            {vendor.isOpen && !vendor.emergencyClosed ? `● ${t.shopOpen}` : t.shopClosed}
          </button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rw-card p-3.5">
          <p className="text-[10px] font-bold uppercase text-slate-500">{t.todaySales}</p>
          <p className="text-xl font-extrabold text-[#FF6B00] mt-1">{formatINR(kpis.todaySales)}</p>
        </div>
        <div className="rw-card p-3.5">
          <p className="text-[10px] font-bold uppercase text-slate-500">{t.todayOrders}</p>
          <p className="text-xl font-extrabold mt-1">{kpis.todayOrders}</p>
        </div>
        <div className="rw-card p-3.5">
          <p className="text-[10px] font-bold uppercase text-slate-500">{t.pendingSettlement}</p>
          <p className="text-xl font-extrabold text-emerald-600 mt-1">{formatINR(kpis.pendingSettlement)}</p>
        </div>
        <div className="rw-card p-3.5">
          <p className="text-[10px] font-bold uppercase text-slate-500">{t.totalEarnings}</p>
          <p className="text-xl font-extrabold mt-1">{formatINR(kpis.totalEarnings)}</p>
        </div>
      </div>

      {/* Order Pipeline Counters */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {[
          [t.newOrders, kpis.newOrders, 'bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300'],
          [t.accepted, kpis.acceptedOrders, 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'],
          [t.preparing, kpis.preparingOrders, 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'],
          [t.ready, kpis.readyOrders, 'bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300'],
          [t.completed, kpis.completedOrders, 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'],
          [t.cancelled, kpis.cancelledOrders, 'bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300'],
        ].map(([label, val, cls]) => (
          <button key={String(label)} onClick={onGoOrders} className={`rounded-xl p-2.5 text-center ${cls}`}>
            <p className="text-lg font-extrabold leading-none">{val}</p>
            <p className="text-[10px] font-semibold mt-1">{label}</p>
          </button>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-3 gap-2">
        <button onClick={onGoProducts} className="rw-card p-3 flex items-center justify-center gap-1.5 text-xs font-bold text-[#FF6B00] hover:border-[#FF6B00]">
          <Plus className="w-4 h-4" /> {t.quickAdd}
        </button>
        <button onClick={onGoInventory} className="rw-card p-3 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#FF6B00]">
          <Package className="w-4 h-4" /> {t.quickStock}
        </button>
        <button onClick={onGoOrders} className="rw-card p-3 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#FF6B00]">
          <ShoppingBag className="w-4 h-4" /> {t.navOrders}
        </button>
      </div>

      {/* Sales Graph Switcher */}
      <div className="rw-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm flex items-center gap-1.5"><TrendingUp className="w-4 h-4 text-[#FF6B00]" /> {t.salesTrend || 'Sales Trend'}</h3>
          <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 text-[11px] font-semibold">
            {(['daily', 'weekly', 'monthly'] as const).map((r) => (
              <button key={r} onClick={() => setRange(r)} className={`px-2.5 py-1 rounded-md ${range === r ? 'bg-[#FF6B00] text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                {t[r] || r}
              </button>
            ))}
          </div>
        </div>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={charts[range]}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis fontSize={11} />
              <Tooltip />
              <Area type="monotone" dataKey="sales" stroke="#FF6B00" fill="#FF6B00" fillOpacity={0.18} name="Sales (₹)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Low Stock & Best Sellers */}
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rw-card p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-amber-500" /> {t.lowStock} ({kpis.lowStockCount + kpis.outOfStockCount})</h3>
            <span className="text-[10px] font-bold text-rose-600">{kpis.expiringSoonCount} {t.expiringSoon}</span>
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="text-xs text-slate-400">{t.allStocked || 'All items well stocked!'}</p>
          ) : lowStockProducts.map((p: any) => (
            <div key={p.id} className="flex justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-1.5 last:border-0">
              <span className="truncate font-medium">{p.name}</span>
              <span className={`font-bold ${p.stockQuantity <= 0 ? 'text-rose-600' : 'text-amber-600'}`}>{p.stockQuantity} left</span>
            </div>
          ))}
        </div>
        <div className="rw-card p-4 space-y-2">
          <h3 className="font-bold text-sm flex items-center gap-1.5"><Star className="w-4 h-4 text-[#FF6B00]" /> {t.bestSelling || 'Best-Selling Products'}</h3>
          {bestSellingProducts.slice(0, 5).map((p: any) => (
            <div key={p.id} className="flex justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-1.5 last:border-0">
              <span className="truncate font-medium">{p.name}</span>
              <span className="font-bold text-emerald-600">{p.totalSold} sold</span>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Orders */}
      <div className="rw-card p-4 space-y-2">
        <h3 className="font-bold text-sm flex items-center gap-1.5"><Clock className="w-4 h-4 text-slate-500" /> {t.recentOrders || 'Recent Orders'}</h3>
        {recentOrders.length === 0 ? (
          <p className="text-xs text-slate-400">No recent orders.</p>
        ) : recentOrders.map((o: any) => (
          <div key={o.id} className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0">
            <div>
              <p className="font-mono font-bold text-[#FF6B00]">{o.subOrderNumber}</p>
              <p className="text-slate-500">{o.order?.customer?.user?.fullName} • {o.items?.length} items</p>
            </div>
            <div className="text-right">
              <p className="font-bold">{formatINR(o.vendorPayableAmount)}</p>
              <span className="text-[10px] font-semibold text-slate-500">{o.status.replace(/_/g, ' ')}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OrdersTab({ orders, t, notify, onRefresh, onOpenMod }: any) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [receipt, setReceipt] = useState<any>(null);

  const filtered = orders.filter((o: any) => {
    const matchStatus = statusFilter === 'ALL' || o.status === statusFilter;
    const matchQ = !search || o.subOrderNumber.toLowerCase().includes(search.toLowerCase()) || (o.order?.customer?.user?.fullName || '').toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchQ;
  });

  async function act(id: string, status: string) {
    try {
      await api(`/orders/vendor-orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Order updated to ${status.replace(/_/g, ' ')}`);
      onRefresh();
    } catch (e: any) { notify(e.message, true); }
  }

  async function respond(id: string, action: 'ACCEPT' | 'REJECT') {
    try {
      await api(`/orders/vendor-orders/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action, reason: action === 'REJECT' ? 'Temporarily out of stock' : null }),
      });
      notify(action === 'ACCEPT' ? 'Order accepted!' : 'Order rejected.');
      onRefresh();
    } catch (e: any) { notify(e.message, true); }
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input className="rw-input !pl-10 py-2.5 text-xs" placeholder="Search Order ID or Customer..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          ['ALL', 'All'],
          ['VENDOR_NOTIFIED', 'New'],
          ['ACCEPTED_BY_VENDOR', 'Accepted'],
          ['AWAITING_CUSTOMER_APPROVAL', 'Awaiting'],
          ['PREPARING', 'Preparing'],
          ['READY_FOR_PICKUP', 'Ready'],
          ['ON_THE_WAY', 'On Way'],
          ['DELIVERED', 'Delivered'],
        ].map(([key, label]) => {
          const count = key === 'ALL' ? orders.length : orders.filter((x: any) => x.status === key).length;
          return (
            <button
              key={key}
              onClick={() => setStatusFilter(key)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition ${
                statusFilter === key
                  ? 'bg-[#FF6B00] text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {label}{count > 0 ? ` (${count})` : ''}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rw-card p-10 text-center text-sm text-slate-400">No matching orders found.</div>
      ) : filtered.map((o: any) => {
        const assignment = o.deliveryAssignments?.[0];
        return (
          <div key={o.id} className="rw-card p-4 space-y-3">
            <div className="flex justify-between items-start gap-2">
              <div>
                <p className="font-mono text-xs font-extrabold text-[#FF6B00]">{o.subOrderNumber}</p>
                <p className="font-bold text-sm">{o.order?.customer?.user?.fullName || 'Customer'}</p>
                <p className="text-[11px] text-slate-500">{o.order?.deliveryAddress?.addressLine1}, {o.order?.deliveryAddress?.city}</p>
              </div>
              <div className="text-right space-y-1">
                <span className="inline-block text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800">{o.status.replace(/_/g, ' ')}</span>
                <p className="text-[10px] text-slate-400 flex items-center justify-end gap-1"><Timer className="w-3 h-3" /> {new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3 text-xs space-y-1">
              {o.items?.map((it: any) => (
                <div key={it.id} className={`flex justify-between ${it.isRemoved ? 'line-through text-rose-500' : ''}`}>
                  <span>{it.quantity}× {it.productName} {it.variantName ? `(${it.variantName})` : ''}</span>
                  <span className="font-semibold">{formatINR(it.lineTotal)}</span>
                </div>
              ))}
              <div className="flex justify-between font-bold border-t border-slate-200 dark:border-slate-700 pt-1.5 mt-1">
                <span>Net Payable (after {formatINR(o.commissionAmount)} comm.)</span>
                <span className="text-emerald-600">{formatINR(o.vendorPayableAmount)}</span>
              </div>
            </div>

            {assignment && (
              <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-xs flex flex-wrap justify-between items-center gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-indigo-800 dark:text-indigo-200">
                  <Truck className="w-4 h-4" /> Rider: {assignment.deliveryPartner?.fullName} ({assignment.status})
                </span>
                <span className="flex items-center gap-2 font-mono font-bold text-indigo-700 dark:text-indigo-300">
                  {o.deliveryOtp && `OTP: ${o.deliveryOtp}`}
                  {assignment.deliveryPartner?.mobile && <a href={`tel:${assignment.deliveryPartner.mobile}`} className="inline-flex items-center"><Phone className="w-3.5 h-3.5" /></a>}
                </span>
              </div>
            )}

            {o.hasPendingMod && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 text-xs text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Waiting for customer approval on proposed changes. Packing is locked.
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {o.status === 'VENDOR_NOTIFIED' && (
                <>
                  <button onClick={() => respond(o.id, 'ACCEPT')} className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"><Check className="w-3.5 h-3.5" /> {t.acceptOrder}</button>
                  <button onClick={() => respond(o.id, 'REJECT')} className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1"><X className="w-3.5 h-3.5" /> {t.rejectOrder}</button>
                </>
              )}
              {['ACCEPTED_BY_VENDOR', 'CONFIRMED'].includes(o.status) && !o.hasPendingMod && (
                <>
                  <button onClick={() => onOpenMod(o)} className="rw-btn-ghost py-2 px-3 text-xs"><Edit3 className="w-3.5 h-3.5" /> {t.modifyOrder}</button>
                  <button onClick={() => act(o.id, 'PREPARING')} className="px-3.5 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold">{t.startPreparing}</button>
                </>
              )}
              {o.status === 'PREPARING' && (
                <button onClick={() => act(o.id, 'READY_FOR_PICKUP')} className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">{t.markReady}</button>
              )}
              <button onClick={() => setReceipt(o)} className="rw-btn-ghost py-2 px-3 text-xs ml-auto"><Printer className="w-3.5 h-3.5" /> {t.printReceipt}</button>
            </div>
          </div>
        );
      })}

      {/* Printable Order Receipt Modal */}
      {receipt && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 w-full max-w-sm rounded-2xl p-5 space-y-3 font-mono text-xs shadow-2xl">
            <div className="text-center border-b border-dashed pb-2">
              <p className="font-bold text-sm">ROCKET WHEEL RECEIPT</p>
              <p>{receipt.subOrderNumber}</p>
              <p className="text-[10px] text-slate-500">{new Date(receipt.createdAt).toLocaleString()}</p>
            </div>
            <div className="space-y-1">
              <p><b>Customer:</b> {receipt.order?.customer?.user?.fullName}</p>
              <p><b>Payment:</b> {receipt.order?.paymentMethod}</p>
            </div>
            <div className="border-y border-dashed py-2 space-y-1">
              {receipt.items?.filter((x: any) => !x.isRemoved).map((it: any) => (
                <div key={it.id} className="flex justify-between">
                  <span>{it.quantity}× {it.productName}</span>
                  <span>{formatINR(it.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-0.5 text-right font-bold">
              <p>Subtotal: {formatINR(receipt.subtotal)}</p>
              <p>Commission: -{formatINR(receipt.commissionAmount)}</p>
              <p className="text-sm text-[#FF6B00]">Vendor Net: {formatINR(receipt.vendorPayableAmount)}</p>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => window.print()} className="flex-1 py-2 rounded-xl bg-[#FF6B00] text-white font-sans font-bold">Print</button>
              <button onClick={() => setReceipt(null)} className="flex-1 py-2 rounded-xl border font-sans font-bold">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

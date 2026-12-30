import { useEffect, useState } from 'react';
import {
  Wallet, Banknote, BarChart3, Download, User, Bell, Lock, CheckCircle2,
  MapPin, Navigation, Phone, ShieldCheck, Clock, RefreshCw, LogOut,
} from 'lucide-react';
import { API_BASE, api, formatINR, getToken } from '../lib/api';

// =========================================================
// ORDERS TAB (New / Pickup Pending / Out for Delivery / Delivered / Cancelled)
// =========================================================
export function GrabOrdersTab({ notify, onActionDone }: { notify: (m: string, e?: boolean) => void; onActionDone: () => void }) {
  const [cat, setCat] = useState('new');
  const [data, setData] = useState<any>(null);
  const [otpMap, setOtpMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  async function load(category = cat) {
    setLoading(true);
    try {
      const res = await api(`/delivery/me/orders?category=${category}`);
      setData(res);
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(cat); }, [cat]);

  const tabs = [
    { id: 'new', label: 'New', key: 'new' },
    { id: 'pickup_pending', label: 'Pickup', key: 'pickup_pending' },
    { id: 'out_for_delivery', label: 'On Way', key: 'out_for_delivery' },
    { id: 'delivered', label: 'Delivered', key: 'delivered' },
    { id: 'cancelled', label: 'Closed', key: 'cancelled' },
  ];

  return (
    <div className="space-y-3 rw-fade-up">
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setCat(t.id)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition ${
              cat === t.id ? 'bg-rwBlue text-white shadow-sm' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label} {data?.counts?.[t.key] ? `(${data.counts[t.key]})` : ''}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2.5"><div className="h-28 rounded-2xl rw-skeleton" /><div className="h-28 rounded-2xl rw-skeleton" /></div>
      ) : !data?.orders?.length ? (
        <div className="rw-card p-10 text-center text-xs text-slate-500">No orders in this category.</div>
      ) : data.orders.map((a: any) => {
        const vo = a.vendorOrder;
        const shopLat = vo?.vendor?.location?.latitude;
        const shopLng = vo?.vendor?.location?.longitude;
        const dropLat = vo?.order?.deliveryAddress?.latitude;
        const dropLng = vo?.order?.deliveryAddress?.longitude;
        return (
          <div key={a.id} className="rw-card p-4 space-y-2.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="font-mono font-extrabold text-rwBlue dark:text-indigo-300">{vo?.subOrderNumber}</span>
              <span className="font-display font-extrabold text-emerald-600 text-sm">+{formatINR(a.earningAmount)}</span>
            </div>
            <div className="space-y-1 text-slate-600 dark:text-slate-300">
              <p className="flex items-start gap-1.5"><MapPin className="w-3.5 h-3.5 text-rwBlue shrink-0 mt-0.5" /> <span><b>Pickup:</b> {vo?.vendor?.shopName}</span></p>
              <p className="flex items-start gap-1.5"><MapPin className="w-3.5 h-3.5 text-rwPink shrink-0 mt-0.5" /> <span><b>Drop:</b> {vo?.order?.customer?.user?.fullName} — {vo?.order?.deliveryAddress?.addressLine1}</span></p>
              <p className="text-[11px] text-slate-500">{a.distanceKm} km • {vo?.order?.paymentMethod} {vo?.order?.paymentMethod === 'COD' ? `(Collect ${formatINR(vo?.totalAmount)})` : '(Prepaid)'}</p>
            </div>
            {a.status === 'OFFERED' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button onClick={async () => { await api(`/delivery/assignments/${a.id}/respond`, { method: 'POST', body: JSON.stringify({ action: 'REJECT' }) }); notify('Declined & reassigned'); load(); onActionDone(); }} className="rw-btn-pink py-2 text-xs">Decline</button>
                <button onClick={async () => { await api(`/delivery/assignments/${a.id}/respond`, { method: 'POST', body: JSON.stringify({ action: 'ACCEPT' }) }); notify('Accepted! Head to shop.'); load('pickup_pending'); setCat('pickup_pending'); onActionDone(); }} className="py-2 rounded-xl bg-emerald-600 text-white font-bold">Accept</button>
              </div>
            )}
            {a.status === 'ACCEPTED' && (
              <div className="flex gap-2 pt-1">
                {shopLat && <a href={`https://www.google.com/maps/dir/?api=1&destination=${shopLat},${shopLng}`} target="_blank" rel="noreferrer" className="rw-btn-ghost py-2 px-3 text-xs"><Navigation className="w-3.5 h-3.5" /> Shop</a>}
                <button onClick={async () => { await api(`/delivery/assignments/${a.id}/pickup`, { method: 'POST' }); notify('Picked up!'); load('out_for_delivery'); setCat('out_for_delivery'); onActionDone(); }} className="rw-btn-primary flex-1 py-2 text-xs">Confirm Pickup</button>
              </div>
            )}
            {a.status === 'PICKED_UP' && (
              <div className="space-y-2 pt-1">
                <div className="flex gap-2">
                  {dropLat && <a href={`https://www.google.com/maps/dir/?api=1&destination=${dropLat},${dropLng}`} target="_blank" rel="noreferrer" className="rw-btn-ghost flex-1 py-2 text-xs"><Navigation className="w-3.5 h-3.5" /> Navigate</a>}
                  {vo?.order?.customer?.user?.phone && <a href={`tel:${vo.order.customer.user.phone}`} className="rw-btn-ghost flex-1 py-2 text-xs"><Phone className="w-3.5 h-3.5" /> Call</a>}
                </div>
                <div className="flex gap-2">
                  <input className="rw-input py-2 text-xs font-mono text-center tracking-widest" placeholder="Customer OTP" value={otpMap[a.id] || ''} onChange={(e) => setOtpMap({ ...otpMap, [a.id]: e.target.value })} />
                  <button onClick={async () => {
                    try {
                      await api(`/delivery/assignments/${a.id}/complete`, { method: 'POST', body: JSON.stringify({ otp: otpMap[a.id] || '' }) });
                      notify('Delivered & earnings credited!');
                      load('delivered'); setCat('delivered'); onActionDone();
                    } catch (e: any) { notify(e.message, true); }
                  }} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold shrink-0">Verify</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// =========================================================
// EARNINGS TAB (Date filters + Base vs Incentives + Order-wise)
// =========================================================
export function GrabEarningsTab({ notify }: { notify: (m: string, e?: boolean) => void }) {
  const [range, setRange] = useState<'today' | 'week' | 'month' | 'prev_month'>('month');
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api(`/delivery/me/earnings?range=${range}`).then(setData).catch((e) => notify(e.message, true));
  }, [range]);

  if (!data) return <div className="h-44 rounded-2xl rw-skeleton" />;
  const { summary, filteredSummary, records } = data;

  return (
    <div className="space-y-4 rw-fade-up">
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider font-extrabold text-emerald-700 dark:text-emerald-400">Lifetime Earnings</p>
            <p className="font-display text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">{formatINR(summary.totalEarnings)}</p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div><p className="text-slate-500 text-[10px] font-semibold">Today</p><p className="font-display font-extrabold text-slate-900 dark:text-white tabular-nums">{formatINR(summary.todayEarnings)}</p></div>
          <div><p className="text-slate-500 text-[10px] font-semibold">Week</p><p className="font-display font-extrabold text-slate-900 dark:text-white tabular-nums">{formatINR(summary.weekEarnings)}</p></div>
          <div><p className="text-slate-500 text-[10px] font-semibold">Incentives</p><p className="font-display font-extrabold text-amber-600 tabular-nums">{formatINR(summary.totalIncentives)}</p></div>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {([['today', 'Today'], ['week', 'Last 7 Days'], ['month', 'This Month'], ['prev_month', 'Last Month']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setRange(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 ${range === k ? 'bg-rwBlue text-white' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'}`}>{l}</button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rw-card p-3"><p className="text-slate-500 text-[10px]">Base</p><p className="font-display font-extrabold">{formatINR(filteredSummary.baseEarnings)}</p></div>
        <div className="rw-card p-3"><p className="text-slate-500 text-[10px]">Bonus</p><p className="font-display font-extrabold text-rwOrange">{formatINR(filteredSummary.incentives)}</p></div>
        <div className="rw-card p-3"><p className="text-slate-500 text-[10px]">Trips</p><p className="font-display font-extrabold">{filteredSummary.deliveries}</p></div>
      </div>

      <div className="rw-card p-4 space-y-2">
        <h3 className="font-display font-bold text-sm flex items-center gap-1.5"><Wallet className="w-4 h-4 text-rwBlue" /> Order-wise Earnings</h3>
        {!records.length ? <p className="text-xs text-slate-400">No earnings in this period.</p> : records.map((r: any) => (
          <div key={r.id} className="flex justify-between items-center text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0">
            <div>
              <p className="font-mono font-bold text-rwBlue dark:text-indigo-300">{r.orderNumber || r.subOrderNumber || 'DELIVERY'}</p>
              <p className="text-[10px] text-slate-500">{new Date(r.deliveredAt).toLocaleString()}</p>
            </div>
            <div className="text-right tabular-nums">
              <p className="font-extrabold text-emerald-600">+{formatINR(r.totalEarning)}</p>
              {r.incentiveAmount > 0 && <p className="text-[10px] text-rwOrange">+{formatINR(r.incentiveAmount)} bonus</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================================================
// CASH MANAGEMENT TAB (COD Collected, Deposits, Reconciliation)
// =========================================================
export function GrabCashTab({ notify }: { notify: (m: string, e?: boolean) => void }) {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({ amount: '', method: 'UPI', transactionRef: '', remarks: '' });

  async function load() {
    try { setData(await api('/delivery/me/cash')); } catch (e: any) { notify(e.message, true); }
  }
  useEffect(() => { load(); }, []);

  async function submitDeposit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/delivery/me/cash/deposits', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(form.amount),
          method: form.method,
          transactionRef: form.transactionRef || null,
          remarks: form.remarks || null,
        }),
      });
      setForm({ amount: '', method: 'UPI', transactionRef: '', remarks: '' });
      notify('Deposit request submitted for admin verification!');
      load();
    } catch (err: any) { notify(err.message, true); }
  }

  if (!data) return <div className="h-44 rounded-2xl rw-skeleton" />;
  const { summary, deposits, collections } = data;

  return (
    <div className="space-y-4 rw-fade-up">
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 p-5 shadow-sm space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider font-extrabold text-[#F00062]">Pending Cash Payable</p>
            <p className="font-display text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">{formatINR(summary.pendingAmount)}</p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-[#F00062] flex items-center justify-center shrink-0">
            <Banknote className="w-5 h-5" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div><p className="text-slate-500 text-[10px] font-semibold">Collected</p><p className="font-display font-extrabold text-slate-900 dark:text-white">{formatINR(summary.totalCollected)}</p></div>
          <div><p className="text-slate-500 text-[10px] font-semibold">Deposited</p><p className="font-display font-extrabold text-emerald-600">{formatINR(summary.totalDeposited)}</p></div>
          <div><p className="text-slate-500 text-[10px] font-semibold">Verifying</p><p className="font-display font-extrabold text-amber-600">{formatINR(summary.pendingVerificationAmount)}</p></div>
        </div>
      </div>

      <form onSubmit={submitDeposit} className="rw-card p-4 space-y-2.5">
        <h3 className="font-display font-bold text-sm flex items-center gap-1.5"><Banknote className="w-4 h-4 text-rwPink" /> Submit Cash Deposit</h3>
        <div className="grid grid-cols-2 gap-2">
          <input className="rw-input py-2 text-xs" required type="number" step="0.01" placeholder="Amount (₹)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <select className="rw-input py-2 text-xs" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
            <option value="UPI">UPI</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="OFFICE_CASH">Office Cash</option>
          </select>
          <input className="rw-input py-2 text-xs col-span-2" required={form.method !== 'OFFICE_CASH'} placeholder="UPI / Bank Transaction Reference ID" value={form.transactionRef} onChange={(e) => setForm({ ...form, transactionRef: e.target.value })} />
          <input className="rw-input py-2 text-xs col-span-2" placeholder="Remarks (optional)" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
        </div>
        <button disabled={summary.pendingAmount <= 0} type="submit" className="rw-btn-pink w-full py-2.5 text-xs">Submit Deposit Proof</button>
      </form>

      <div className="rw-card p-4 space-y-2 text-xs">
        <h3 className="font-display font-bold text-sm">Deposit History ({deposits.length})</h3>
        {!deposits.length ? <p className="text-slate-400">No deposits submitted yet.</p> : deposits.map((d: any) => (
          <div key={d.id} className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0">
            <div><p className="font-mono font-bold">{d.depositCode || d.method}</p><p className="text-[10px] text-slate-500">{d.transactionRef || 'Office Cash'} • {d.status}</p></div>
            <span className="font-extrabold">{formatINR(d.amount)}</span>
          </div>
        ))}
      </div>

      <div className="rw-card p-4 space-y-2 text-xs">
        <h3 className="font-display font-bold text-sm">COD Collections ({collections.length})</h3>
        {!collections.length ? <p className="text-slate-400">No COD orders collected yet.</p> : collections.slice(0, 15).map((c: any) => (
          <div key={c.id} className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5 last:border-0">
            <span className="text-slate-500">{new Date(c.collectedAt).toLocaleString()}</span>
            <span className="font-bold">{formatINR(c.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================================================
// REPORTS TAB (Assigned / Accepted / Delivered / CSV Export)
// =========================================================
export function GrabReportsTab({ notify }: { notify: (m: string, e?: boolean) => void }) {
  const [range, setRange] = useState<'week' | 'month' | 'prev_month'>('month');
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api(`/delivery/me/reports?range=${range}`).then(setData).catch((e) => notify(e.message, true));
  }, [range]);

  function exportCsv() {
    fetch(`${API_BASE}/delivery/me/reports/export?range=${range}`, { headers: { Authorization: `Bearer ${getToken()}` } })
      .then((r) => r.blob())
      .then((b) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = `rocketwheel-delivery-report-${range}.csv`;
        a.click();
      });
  }

  if (!data) return <div className="h-44 rounded-2xl rw-skeleton" />;
  const s = data.summary || {};

  return (
    <div className="space-y-4 rw-fade-up">
      <div className="flex justify-between items-center">
        <h2 className="font-display font-extrabold text-lg flex items-center gap-1.5"><BarChart3 className="w-5 h-5 text-rwBlue" /> Performance Reports</h2>
        <button onClick={exportCsv} className="rw-btn-ghost py-1.5 px-3 text-xs"><Download className="w-3.5 h-3.5" /> CSV</button>
      </div>
      <div className="flex gap-1.5">
        {([['week', '7 Days'], ['month', 'This Month'], ['prev_month', 'Last Month']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setRange(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${range === k ? 'bg-rwBlue text-white' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'}`}>{l}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rw-card p-3"><p className="text-slate-500">Assigned</p><p className="font-display text-xl font-extrabold">{s.totalAssignedOrders ?? s.totalAssigned ?? 0}</p></div>
        <div className="rw-card p-3"><p className="text-slate-500">Delivered</p><p className="font-display text-xl font-extrabold text-emerald-600">{s.totalDeliveredOrders ?? s.delivered ?? 0}</p></div>
        <div className="rw-card p-3"><p className="text-slate-500">Rejected</p><p className="font-display text-xl font-extrabold text-amber-600">{s.totalRejectedOrders ?? s.rejected ?? 0}</p></div>
        <div className="rw-card p-3"><p className="text-slate-500">Cancelled</p><p className="font-display text-xl font-extrabold text-rose-600">{s.totalCancelledOrders ?? s.cancelled ?? 0}</p></div>
      </div>
      <div className="rw-card overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800 text-left text-[10px] uppercase text-slate-500">
            <tr><th className="px-3 py-2.5">Date</th><th className="px-3 py-2.5">Trips</th><th className="px-3 py-2.5">COD</th><th className="px-3 py-2.5 text-right">Earnings</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data.dailyBreakdown || data.dateWise || []).length === 0 ? (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">No activity in this range.</td></tr>
            ) : (data.dailyBreakdown || data.dateWise || []).map((row: any) => (
              <tr key={row.date}>
                <td className="px-3 py-2 font-mono">{row.date}</td>
                <td className="px-3 py-2">{row.delivered} / {row.assigned}</td>
                <td className="px-3 py-2">{formatINR(row.codCollected)}</td>
                <td className="px-3 py-2 text-right font-bold text-emerald-600">{formatINR(row.earnings)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// =========================================================
// PROFILE & NOTIFICATIONS TAB (Employee ID, KYC, Password, Alerts)
// =========================================================
export function GrabProfileTab({ notify, onLogout }: { notify: (m: string, e?: boolean) => void; onLogout: () => void }) {
  const [profile, setProfile] = useState<any>(null);
  const [notifs, setNotifs] = useState<any[]>([]);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });

  async function load() {
    const [p, n] = await Promise.all([api('/delivery/me/profile'), api('/delivery/me/notifications')]);
    setProfile(p);
    setNotifs(Array.isArray(n) ? n : (n.notifications || []));
  }
  useEffect(() => { load(); }, []);

  async function changePw(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/delivery/me/change-password', { method: 'POST', body: JSON.stringify(pw) });
      setPw({ currentPassword: '', newPassword: '' });
      notify('Password updated!');
    } catch (err: any) { notify(err.message, true); }
  }

  if (!profile) return <div className="h-44 rounded-2xl rw-skeleton" />;

  return (
    <div className="space-y-4 rw-fade-up">
      <div className="rw-card p-5 space-y-2 text-xs">
        <div className="flex justify-between items-start">
          <div>
            <p className="text-[10px] font-mono font-bold text-rwBlue dark:text-indigo-300">{profile.employeeId}</p>
            <h3 className="font-display font-extrabold text-lg">{profile.fullName}</h3>
            <p className="text-slate-500">{profile.mobile} • {profile.email}</p>
          </div>
          <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">{profile.status}</span>
        </div>
        <div className="border-t border-slate-100 dark:border-slate-700 pt-2.5 grid grid-cols-2 gap-2 text-[11px]">
          <p><b>Vehicle:</b> {profile.vehicleType}</p>
          <p><b>Reg No:</b> {profile.vehicleRegistration || '—'}</p>
          <p><b>Aadhaar:</b> {profile.aadhaarMasked || 'Not set'}</p>
          <p><b>DL No:</b> {profile.drivingLicenceMasked || 'Not set'}</p>
          <p><b>Bank:</b> {profile.bankAccountMasked || 'Not set'}</p>
          <p><b>Service Area:</b> {profile.serviceArea}</p>
        </div>
      </div>

      <div className="rw-card p-4 space-y-2">
        <div className="flex justify-between items-center">
          <h3 className="font-display font-bold text-sm flex items-center gap-1.5"><Bell className="w-4 h-4 text-rwPink" /> Notifications ({notifs.length})</h3>
          <button onClick={async () => { await api('/delivery/me/notifications/read-all', { method: 'POST' }); notify('Marked all read'); load(); }} className="text-[11px] font-bold text-rwBlue flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Read All</button>
        </div>
        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {!notifs.length ? <p className="text-slate-400 py-2">No notifications yet.</p> : notifs.slice(0, 15).map((n: any) => (
            <div key={n.id} className="py-2">
              <p className="font-semibold">{n.title}</p>
              <p className="text-[11px] text-slate-500">{n.body}</p>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={changePw} className="rw-card p-4 space-y-2.5">
        <h3 className="font-display font-bold text-sm flex items-center gap-1.5"><Lock className="w-4 h-4 text-slate-500" /> Change Password</h3>
        <input className="rw-input py-2 text-xs" required type="password" placeholder="Current password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
        <input className="rw-input py-2 text-xs" required type="password" placeholder="New password (min 6)" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
        <button type="submit" className="rw-btn-primary w-full py-2 text-xs">Update Password</button>
      </form>

      <button onClick={onLogout} className="w-full py-3 rounded-xl bg-rose-50 text-rose-600 font-bold text-xs flex items-center justify-center gap-2"><LogOut className="w-4 h-4" /> Sign Out</button>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Download, Megaphone, Pause, Play, Plus, Ticket, TrendingUp } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api, API_BASE, formatINR, getToken } from '../lib/api';

function downloadWithAuth(path: string, filename: string) {
  fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } })
    .then((r) => r.blob())
    .then((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = filename;
      a.click();
    });
}

export function EarningsTab({ t, notify }: any) {
  const [data, setData] = useState<any>(null);
  useEffect(() => { api('/vendor-hub/earnings').then(setData).catch((e) => notify(e.message, true)); }, []);
  if (!data) return <div className="p-8 text-center text-sm text-slate-400">Loading financials...</div>;
  const { summary, bankDetails, transactions, settlements } = data;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#FF6B00] font-extrabold">{t.pendingSettlement}</p>
            <p className="font-display text-3xl font-extrabold text-[#0F172A] dark:text-white tabular-nums mt-0.5">{formatINR(summary.pendingSettlement)}</p>
            <p className="text-xs text-slate-500 mt-1">Available Balance: <b className="text-emerald-600">{formatINR(summary.availableBalance)}</b> • Settled: <b>{formatINR(summary.completedSettlements)}</b></p>
          </div>
          <button onClick={() => downloadWithAuth('/vendor-hub/earnings/export', 'rocketwheel-payment-statement.xlsx')} className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold shadow-sm">
            <Download className="w-3.5 h-3.5" /> Export
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="rw-card p-3.5"><p className="text-slate-500">Gross Order Value</p><p className="text-lg font-extrabold">{formatINR(summary.grossOrderValue)}</p></div>
        <div className="rw-card p-3.5"><p className="text-slate-500">Commission Paid</p><p className="text-lg font-extrabold text-rose-600">-{formatINR(summary.totalCommission)}</p></div>
        <div className="rw-card p-3.5"><p className="text-slate-500">Vendor Discounts</p><p className="text-lg font-extrabold text-amber-600">-{formatINR(summary.vendorDiscounts)}</p></div>
        <div className="rw-card p-3.5"><p className="text-slate-500">Net Payable Total</p><p className="text-lg font-extrabold text-emerald-600">{formatINR(summary.netPayableTotal)}</p></div>
      </div>

      <div className="rw-card p-4 text-xs space-y-1">
        <p className="font-bold text-sm mb-1">Bank & Tax Details</p>
        <p><b>Bank:</b> {bankDetails.bankName || 'Not set'} • <b>IFSC:</b> {bankDetails.bankIfsc || '—'}</p>
        <p><b>UPI:</b> {bankDetails.upiId || '—'} • <b>GST:</b> {bankDetails.gstNumber || 'Not added'}</p>
      </div>

      <div className="rw-card p-4 space-y-2">
        <h3 className="font-bold text-sm">Order-wise Financial Breakdown</h3>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
          {transactions.map((o: any) => (
            <div key={o.id} className="py-2 flex justify-between">
              <div>
                <p className="font-mono font-bold text-[#FF6B00]">{o.subOrderNumber}</p>
                <p className="text-[10px] text-slate-500">Gross {formatINR(o.subtotal)} • Comm -{formatINR(o.commissionAmount)}</p>
              </div>
              <p className="font-extrabold text-emerald-600">{formatINR(o.vendorPayableAmount)}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rw-card p-4 space-y-2">
        <h3 className="font-bold text-sm">Settlement History ({settlements.length})</h3>
        {settlements.length === 0 ? <p className="text-xs text-slate-400">No settlements paid yet.</p> : settlements.map((s: any) => (
          <div key={s.id} className="flex justify-between text-xs border-b pb-1.5">
            <span>{s.settlementNumber} ({s.status})</span>
            <span className="font-bold">{formatINR(s.netPayable)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsTab({ t, notify }: any) {
  const [data, setData] = useState<any>(null);
  useEffect(() => { api('/vendor-hub/analytics').then(setData).catch((e) => notify(e.message, true)); }, []);
  if (!data) return <div className="p-8 text-center text-sm text-slate-400">Loading analytics...</div>;
  const { summary, peakHours, categorySales, bestSelling, slowMoving } = data;

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="font-bold text-base flex items-center gap-1.5"><TrendingUp className="w-4 h-4 text-[#FF6B00]" /> Business Intelligence</h2>
        <button onClick={() => downloadWithAuth('/vendor-hub/analytics/export', 'rocketwheel-analytics-report.xlsx')} className="rw-btn-ghost py-1.5 px-3 text-xs">
          <Download className="w-3.5 h-3.5" /> {t.downloadReport}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rw-card p-3"><p className="text-slate-500">Gross Revenue</p><p className="text-lg font-extrabold">{formatINR(summary.grossRevenue)}</p></div>
        <div className="rw-card p-3"><p className="text-slate-500">Est. Profit</p><p className="text-lg font-extrabold text-emerald-600">{formatINR(summary.estimatedProfit)}</p></div>
        <div className="rw-card p-3"><p className="text-slate-500">Avg Order Value</p><p className="text-lg font-extrabold text-[#FF6B00]">{formatINR(summary.avgOrderValue)}</p></div>
        <div className="rw-card p-3"><p className="text-slate-500">Repeat Customers</p><p className="text-lg font-extrabold">{summary.repeatCustomers} / {summary.uniqueCustomers}</p></div>
      </div>

      <div className="rw-card p-4">
        <h3 className="font-bold text-sm mb-3">Peak Ordering Hours</h3>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={peakHours}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="hour" fontSize={10} />
              <YAxis fontSize={10} />
              <Tooltip />
              <Bar dataKey="orders" fill="#FF6B00" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rw-card p-4">
        <h3 className="font-bold text-sm mb-3">Category-wise Sales (₹)</h3>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categorySales}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" fontSize={10} />
              <YAxis fontSize={10} />
              <Tooltip />
              <Bar dataKey="revenue" fill="#0F172A" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        <div className="rw-card p-4 space-y-1.5">
          <h3 className="font-bold text-sm text-emerald-700">Best-Selling</h3>
          {bestSelling.slice(0, 5).map((p: any) => <div key={p.id} className="flex justify-between"><span>{p.name}</span><b>{p.totalSold} sold</b></div>)}
        </div>
        <div className="rw-card p-4 space-y-1.5">
          <h3 className="font-bold text-sm text-amber-700">Slow-Moving</h3>
          {slowMoving.slice(0, 5).map((p: any) => <div key={p.id} className="flex justify-between"><span>{p.name}</span><b>{p.totalSold} sold</b></div>)}
        </div>
      </div>
    </div>
  );
}

export function MarketingTab({ notify }: any) {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [cForm, setCForm] = useState({ code: '', title: '', offerType: 'COUPON', discountType: 'FIXED', discountValue: '50', minOrderValue: '250', vendorSharePercent: '100' });
  const [adForm, setAdForm] = useState({ title: '', type: 'SPONSORED_PRODUCT', budget: '500', durationDays: '7' });

  async function load() {
    const [co, ca] = await Promise.all([api('/vendor-hub/coupons'), api('/vendor-hub/campaigns')]);
    setCoupons(co); setCampaigns(ca);
  }
  useEffect(() => { load(); }, []);

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/vendor-hub/coupons', {
        method: 'POST',
        body: JSON.stringify({
          ...cForm,
          discountValue: Number(cForm.discountValue),
          minOrderValue: Number(cForm.minOrderValue),
          vendorSharePercent: Number(cForm.vendorSharePercent),
          expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
        }),
      });
      notify('Offer created!');
      setCForm({ ...cForm, code: '', title: '' });
      load();
    } catch (err: any) { notify(err.message, true); }
  }

  async function createAd(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/vendor-hub/campaigns', {
        method: 'POST',
        body: JSON.stringify({ ...adForm, budget: Number(adForm.budget), durationDays: Number(adForm.durationDays) }),
      });
      notify('Ad campaign submitted for Admin approval!');
      setAdForm({ ...adForm, title: '' });
      load();
    } catch (err: any) { notify(err.message, true); }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={createCoupon} className="rw-card p-4 space-y-2.5">
        <h3 className="font-bold text-sm flex items-center gap-1.5"><Ticket className="w-4 h-4 text-[#FF6B00]" /> Create Offer / Coupon</h3>
        <div className="grid grid-cols-2 gap-2">
          <input className="rw-input py-2 text-xs" required placeholder="Code (e.g. SAVE50)" value={cForm.code} onChange={(e) => setCForm({ ...cForm, code: e.target.value })} />
          <input className="rw-input py-2 text-xs" required placeholder="Title" value={cForm.title} onChange={(e) => setCForm({ ...cForm, title: e.target.value })} />
          <select className="rw-input py-2 text-xs" value={cForm.offerType} onChange={(e) => setCForm({ ...cForm, offerType: e.target.value })}>
            <option value="COUPON">Coupon</option><option value="BOGO">Buy 1 Get 1</option><option value="COMBO">Combo Offer</option><option value="HAPPY_HOUR">Happy Hour</option><option value="FESTIVAL">Festival</option>
          </select>
          <select className="rw-input py-2 text-xs" value={cForm.discountType} onChange={(e) => setCForm({ ...cForm, discountType: e.target.value })}>
            <option value="FIXED">Flat ₹</option><option value="PERCENTAGE">% Off</option>
          </select>
          <input className="rw-input py-2 text-xs" type="number" placeholder="Discount Value" value={cForm.discountValue} onChange={(e) => setCForm({ ...cForm, discountValue: e.target.value })} />
          <input className="rw-input py-2 text-xs" type="number" placeholder="Min Order ₹" value={cForm.minOrderValue} onChange={(e) => setCForm({ ...cForm, minOrderValue: e.target.value })} />
          <input className="rw-input py-2 text-xs col-span-2" type="number" min="0" max="100" placeholder="Vendor Discount Share %" value={cForm.vendorSharePercent} onChange={(e) => setCForm({ ...cForm, vendorSharePercent: e.target.value })} />
        </div>
        <button type="submit" className="w-full py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold"><Plus className="w-3.5 h-3.5 inline" /> Launch Offer</button>
      </form>

      <div className="space-y-2">
        {coupons.map((c) => (
          <div key={c.id} className="rw-card p-3 flex justify-between items-center text-xs">
            <div>
              <p className="font-mono font-extrabold text-[#FF6B00]">{c.code} <span className="font-sans text-[10px] text-slate-400">({c.offerType})</span></p>
              <p className="font-semibold">{c.title}</p>
              <p className="text-[10px] text-slate-500">Vendor share: {c.vendorSharePercent}% • RW share: {100 - c.vendorSharePercent}%</p>
            </div>
            <button onClick={() => api(`/vendor-hub/coupons/${c.id}/toggle`, { method: 'PATCH' }).then(load)} className="rw-btn-ghost py-1.5 px-2.5 text-xs">
              {c.isPaused ? <Play className="w-3.5 h-3.5 text-emerald-600" /> : <Pause className="w-3.5 h-3.5 text-amber-600" />}
            </button>
          </div>
        ))}
      </div>

      <form onSubmit={createAd} className="rw-card p-4 space-y-2.5">
        <h3 className="font-bold text-sm flex items-center gap-1.5"><Megaphone className="w-4 h-4 text-[#FF6B00]" /> Sponsored Ads & Campaigns</h3>
        <div className="grid grid-cols-2 gap-2">
          <input className="rw-input py-2 text-xs col-span-2" required placeholder="Campaign Title" value={adForm.title} onChange={(e) => setAdForm({ ...adForm, title: e.target.value })} />
          <select className="rw-input py-2 text-xs" value={adForm.type} onChange={(e) => setAdForm({ ...adForm, type: e.target.value })}>
            <option value="SPONSORED_PRODUCT">Sponsored Product</option>
            <option value="SPONSORED_SHOP">Sponsored Shop</option>
            <option value="BANNER">Homepage Banner</option>
            <option value="SEARCH_PROMO">Search Boost</option>
            <option value="FESTIVAL">Festival Campaign</option>
          </select>
          <input className="rw-input py-2 text-xs" type="number" min="100" placeholder="Budget (₹)" value={adForm.budget} onChange={(e) => setAdForm({ ...adForm, budget: e.target.value })} />
        </div>
        <button type="submit" className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Submit Ad Campaign</button>
      </form>

      <div className="space-y-2">
        {campaigns.map((ca) => (
          <div key={ca.id} className="rw-card p-3 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="font-bold">{ca.title}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">{ca.status}</span>
            </div>
            <p className="text-slate-500">Budget: {formatINR(ca.budget)} • Spent: {formatINR(ca.spent)}</p>
            <p className="text-[11px] font-semibold">👁 {ca.impressions} impressions • 👆 {ca.clicks} clicks • 🛒 {ca.conversions} conversions</p>
          </div>
        ))}
      </div>
    </div>
  );
}

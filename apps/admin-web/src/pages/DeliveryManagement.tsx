import { useEffect, useState } from 'react';
import {
  Plus, Eye, EyeOff, Check, X, Wallet, IndianRupee, RefreshCw, Download, Shield,
} from 'lucide-react';
import { api, formatINR, resolveAsset } from '../lib/api';
import { StatusBadge } from '../components/UI';

export function DeliveryPartnersView({ notify }: { notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [sub, setSub] = useState<'riders' | 'cash' | 'deposits' | 'reports'>('riders');
  const [partners, setPartners] = useState<any[]>([]);
  const [cashOverview, setCashOverview] = useState<any>(null);
  const [deposits, setDeposits] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [revealIds, setRevealIds] = useState(false);
  const [adjTarget, setAdjTarget] = useState<any>(null);
  const [adjForm, setAdjForm] = useState({ amount: '', reason: '' });
  const [addForm, setAddForm] = useState({
    fullName: '', email: '', mobile: '', password: '', address: '',
    serviceArea: 'Kochi', aadhaarNumber: '', drivingLicenceNo: '',
    vehicleType: 'BIKE', vehicleRegistration: '',
  });
  const [reviewRemarks, setReviewRemarks] = useState<Record<string, string>>({});

  async function load() {
    try {
      const [p, c, d] = await Promise.all([
        api('/delivery/partners'),
        api('/delivery/cash/overview'),
        api('/delivery/cash/deposits'),
      ]);
      setPartners(p);
      setCashOverview(c);
      setDeposits(d);
    } catch (e: any) {
      notify(e.message, 'err');
    }
  }

  useEffect(() => { load(); }, []);

  async function openDetail(id: string, reveal = false) {
    try {
      setRevealIds(reveal);
      setDetail(await api(`/delivery/partners/${id}/detail?reveal=${reveal}`));
    } catch (e: any) {
      notify(e.message, 'err');
    }
  }

  async function addPartner(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/delivery/partners', { method: 'POST', body: JSON.stringify(addForm) });
      notify('Delivery Partner added with auto-generated Employee ID!');
      setShowAdd(false);
      setAddForm({ fullName: '', email: '', mobile: '', password: '', address: '', serviceArea: 'Kochi', aadhaarNumber: '', drivingLicenceNo: '', vehicleType: 'BIKE', vehicleRegistration: '' });
      load();
    } catch (e: any) {
      notify(e.message, 'err');
    }
  }

  async function setStatus(id: string, status: string) {
    await api(`/delivery/partners/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    notify(`Partner marked ${status}`);
    load();
  }

  async function toggleActive(id: string, current: boolean) {
    await api(`/delivery/partners/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !current }) });
    notify(`Partner ${current ? 'deactivated' : 'activated'}`);
    load();
  }

  async function reviewDeposit(id: string, action: 'APPROVE' | 'REJECT') {
    try {
      await api(`/delivery/cash/deposits/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ action, adminRemarks: reviewRemarks[id] || '' }),
      });
      notify(action === 'APPROVE' ? 'Deposit approved & pending balance reduced!' : 'Deposit rejected.');
      load();
    } catch (e: any) {
      notify(e.message, 'err');
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjTarget) return;
    try {
      await api('/delivery/cash/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          deliveryPartnerId: adjTarget.id,
          amount: Number(adjForm.amount),
          reason: adjForm.reason,
        }),
      });
      notify('Authorized cash adjustment recorded!');
      setAdjTarget(null);
      setAdjForm({ amount: '', reason: '' });
      load();
    } catch (e: any) {
      notify(e.message, 'err');
    }
  }

  function exportReportCsv() {
    const rows = [['Employee ID', 'Name', 'Mobile', 'Deliveries', 'Earnings', 'COD Collected', 'Deposited', 'Pending Verification', 'Pending Cash']];
    (cashOverview?.partners || []).forEach((r: any) => {
      rows.push([r.employeeId, r.fullName, r.mobile, r.totalDeliveries, r.totalEarnings, r.totalCollected, r.totalDeposited, r.pendingVerificationAmount, r.pendingAmount]);
    });
    const csv = rows.map((r) => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'rocketwheel-delivery-cash-report.csv';
    a.click();
  }

  const pendingDepCount = deposits.filter((d) => d.status === 'PENDING_VERIFICATION').length;
  const totals = cashOverview?.totals;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Delivery Partners & Cash Management</h2>
          <p className="text-xs text-slate-500">Manage riders, COD collections, deposit approvals & reconciliation</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="rw-btn-ghost py-2 text-xs"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
          <button onClick={() => setShowAdd(true)} className="rw-btn-primary py-2 text-xs"><Plus className="w-4 h-4" /> Add Delivery Boy</button>
        </div>
      </div>

      {/* KPI Strip */}
      {totals && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rw-card p-4">
            <p className="text-[10px] uppercase font-bold text-slate-500">Total COD Collected</p>
            <p className="text-xl font-bold mt-1">{formatINR(totals.totalCollected)}</p>
          </div>
          <div className="rw-card p-4">
            <p className="text-[10px] uppercase font-bold text-slate-500">Confirmed Deposits</p>
            <p className="text-xl font-bold text-emerald-600 mt-1">{formatINR(totals.totalDeposited)}</p>
          </div>
          <div className="rw-card p-4">
            <p className="text-[10px] uppercase font-bold text-slate-500">Pending Verification</p>
            <p className="text-xl font-bold text-amber-600 mt-1">{formatINR(totals.pendingVerificationAmount)}</p>
          </div>
          <div className="rw-card p-4 border-2 border-orange-300 bg-orange-50/40">
            <p className="text-[10px] uppercase font-bold text-orange-800">Outstanding Company Cash</p>
            <p className="text-xl font-bold text-rose-600 mt-1">{formatINR(totals.totalPendingCompanyCash)}</p>
          </div>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex gap-2 border-b pb-2 overflow-x-auto">
        {[
          { id: 'riders', label: `Delivery Boys (${partners.length})` },
          { id: 'deposits', label: `Deposit Approvals (${pendingDepCount})` },
          { id: 'cash', label: 'Rider Cash Balances' },
          { id: 'reports', label: 'Performance & Reports' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSub(t.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 ${sub === t.id ? 'bg-rwBlue text-white' : 'bg-white border text-slate-600 hover:bg-slate-50'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Riders List */}
      {sub === 'riders' && (
        <div className="rw-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
              <tr>
                <th className="px-4 py-3">Rider / ID</th>
                <th className="px-4 py-3">Vehicle / Area</th>
                <th className="px-4 py-3">Aadhaar / DL</th>
                <th className="px-4 py-3">Online</th>
                <th className="px-4 py-3">Deliveries / Earnings</th>
                <th className="px-4 py-3">Pending Cash</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {partners.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{p.fullName}</p>
                    <p className="text-[11px] font-mono text-rwBlue">{p.employeeId}</p>
                    <p className="text-xs text-slate-500">{p.mobile}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">{p.vehicleType} · {p.vehicleRegistration || '—'}<br /><span className="text-slate-500">{p.serviceArea}</span></td>
                  <td className="px-4 py-3 text-[11px] font-mono text-slate-600">{p.aadhaarMasked || '—'}<br />{p.drivingLicenceMasked || '—'}</td>
                  <td className="px-4 py-3">{p.isOnline ? <span className="text-emerald-600 font-semibold text-xs">● Online</span> : <span className="text-slate-400 text-xs">Offline</span>}</td>
                  <td className="px-4 py-3 text-xs">{p.totalDeliveries} · <b>{formatINR(p.totalEarnings)}</b></td>
                  <td className="px-4 py-3 text-xs font-bold text-rose-600">{formatINR(p.codPendingAmount)}</td>
                  <td className="px-4 py-3"><StatusBadge status={p.isActive ? p.status : 'SUSPENDED'} /></td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button className="rw-btn-ghost py-1 px-2 text-xs" onClick={() => openDetail(p.id, false)}>Profile</button>
                    {p.status !== 'APPROVED' && <button className="rw-btn-primary py-1 px-2 text-xs" onClick={() => setStatus(p.id, 'APPROVED')}>Approve</button>}
                    <button className="rw-btn-ghost py-1 px-2 text-xs" onClick={() => toggleActive(p.id, p.isActive)}>
                      {p.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Deposit Approvals Queue */}
      {sub === 'deposits' && (
        <div className="rw-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
              <tr>
                <th className="px-4 py-3">Deposit ID</th>
                <th className="px-4 py-3">Delivery Boy</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Method / Ref</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Remarks / Review</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {deposits.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No cash deposit requests yet.</td></tr>
              ) : deposits.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3">
                    <p className="font-mono text-xs font-bold text-rwBlue">{d.depositCode}</p>
                    <p className="text-[10px] text-slate-500">{new Date(d.depositDate).toLocaleDateString()}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-semibold">{d.deliveryPartner?.fullName}</p>
                    <p className="text-slate-500 font-mono">{d.deliveryPartner?.employeeId}</p>
                  </td>
                  <td className="px-4 py-3 font-bold text-sm">{formatINR(d.amount)}</td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-semibold">{d.method.replace(/_/g, ' ')}</p>
                    <p className="font-mono text-[11px] text-slate-500">{d.transactionRef || '—'}</p>
                    {d.receiptUrl && (
                      <a href={resolveAsset(d.receiptUrl)} target="_blank" rel="noreferrer" className="text-rwBlue underline text-[11px]">View Receipt</a>
                    )}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={d.status} /></td>
                  <td className="px-4 py-3">
                    {d.status === 'PENDING_VERIFICATION' ? (
                      <div className="flex flex-col gap-1.5 min-w-[200px]">
                        <input
                          className="rw-input py-1 px-2 text-xs"
                          placeholder="Remarks (required to reject)"
                          value={reviewRemarks[d.id] || ''}
                          onChange={(e) => setReviewRemarks({ ...reviewRemarks, [d.id]: e.target.value })}
                        />
                        <div className="flex gap-1.5">
                          <button onClick={() => reviewDeposit(d.id, 'APPROVE')} className="rw-btn-primary bg-emerald-600 py-1 px-2.5 text-xs flex-1"><Check className="w-3.5 h-3.5" /> Approve</button>
                          <button onClick={() => reviewDeposit(d.id, 'REJECT')} className="rw-btn-pink py-1 px-2.5 text-xs flex-1"><X className="w-3.5 h-3.5" /> Reject</button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600">{d.adminRemarks || '—'}</p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Rider Cash Balances */}
      {sub === 'cash' && (
        <div className="rw-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
              <tr>
                <th className="px-4 py-3">Rider</th>
                <th className="px-4 py-3">COD Collected</th>
                <th className="px-4 py-3">Confirmed Deposits</th>
                <th className="px-4 py-3">Pending Verification</th>
                <th className="px-4 py-3">Adjustments</th>
                <th className="px-4 py-3">Pending to Pay Co.</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(cashOverview?.partners || []).map((r: any) => (
                <tr key={r.id}>
                  <td className="px-4 py-3"><p className="font-semibold">{r.fullName}</p><p className="font-mono text-[11px] text-slate-500">{r.employeeId}</p></td>
                  <td className="px-4 py-3 font-semibold">{formatINR(r.totalCollected)}</td>
                  <td className="px-4 py-3 font-semibold text-emerald-600">{formatINR(r.totalDeposited)}</td>
                  <td className="px-4 py-3 text-amber-600 font-semibold">{formatINR(r.pendingVerificationAmount)}</td>
                  <td className="px-4 py-3 text-indigo-600">{formatINR(r.totalAdjustments)}</td>
                  <td className="px-4 py-3 font-bold text-rose-600">{formatINR(r.pendingAmount)}</td>
                  <td className="px-4 py-3 text-right space-x-1.5">
                    <button onClick={() => setAdjTarget(r)} className="rw-btn-ghost py-1 px-2 text-xs"><IndianRupee className="w-3 h-3" /> Adjust</button>
                    <button onClick={() => openDetail(r.id, false)} className="rw-btn-ghost py-1 px-2 text-xs"><Wallet className="w-3 h-3" /> Ledger</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 4: Reports */}
      {sub === 'reports' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button onClick={exportReportCsv} className="rw-btn-primary py-2 text-xs"><Download className="w-4 h-4" /> Export Rider Cash CSV</button>
          </div>
          <div className="rw-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-3">Employee ID</th><th className="px-4 py-3">Rider</th>
                  <th className="px-4 py-3">Deliveries</th><th className="px-4 py-3">Earnings</th>
                  <th className="px-4 py-3">COD Collected</th><th className="px-4 py-3">Deposited</th>
                  <th className="px-4 py-3">Pending Cash</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(cashOverview?.partners || []).map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono text-xs">{r.employeeId}</td>
                    <td className="px-4 py-3 font-semibold">{r.fullName}</td>
                    <td className="px-4 py-3">{r.totalDeliveries}</td>
                    <td className="px-4 py-3 font-semibold text-emerald-600">{formatINR(r.totalEarnings)}</td>
                    <td className="px-4 py-3">{formatINR(r.totalCollected)}</td>
                    <td className="px-4 py-3 text-emerald-600">{formatINR(r.totalDeposited)}</td>
                    <td className="px-4 py-3 font-bold text-rose-600">{formatINR(r.pendingAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Delivery Boy Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={addPartner} className="bg-white w-full max-w-lg rounded-3xl p-6 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center"><h3 className="font-bold text-lg">Add Delivery Boy</h3><button type="button" onClick={() => setShowAdd(false)}><X className="w-5 h-5" /></button></div>
            <p className="text-xs text-slate-500">A unique Employee ID will be auto-generated along with login credentials.</p>
            <div className="grid grid-cols-2 gap-2.5">
              <input className="rw-input text-xs" required placeholder="Full Name *" value={addForm.fullName} onChange={(e) => setAddForm({ ...addForm, fullName: e.target.value })} />
              <input className="rw-input text-xs" required placeholder="Mobile *" value={addForm.mobile} onChange={(e) => setAddForm({ ...addForm, mobile: e.target.value })} />
              <input className="rw-input text-xs" required type="email" placeholder="Login Email *" value={addForm.email} onChange={(e) => setAddForm({ ...addForm, email: e.target.value })} />
              <input className="rw-input text-xs" required type="password" minLength={6} placeholder="Password (min 6) *" value={addForm.password} onChange={(e) => setAddForm({ ...addForm, password: e.target.value })} />
              <input className="rw-input text-xs col-span-2" required placeholder="Residential Address *" value={addForm.address} onChange={(e) => setAddForm({ ...addForm, address: e.target.value })} />
              <input className="rw-input text-xs" placeholder="Service Area (e.g. Kochi)" value={addForm.serviceArea} onChange={(e) => setAddForm({ ...addForm, serviceArea: e.target.value })} />
              <select className="rw-input text-xs" value={addForm.vehicleType} onChange={(e) => setAddForm({ ...addForm, vehicleType: e.target.value })}>
                <option value="BIKE">Bike</option><option value="SCOOTER">Scooter</option><option value="EV">EV</option><option value="CYCLE">Cycle</option><option value="AUTO">Auto</option>
              </select>
              <input className="rw-input text-xs" placeholder="Vehicle Reg No." value={addForm.vehicleRegistration} onChange={(e) => setAddForm({ ...addForm, vehicleRegistration: e.target.value })} />
              <input className="rw-input text-xs" placeholder="Aadhaar Number" value={addForm.aadhaarNumber} onChange={(e) => setAddForm({ ...addForm, aadhaarNumber: e.target.value })} />
              <input className="rw-input text-xs col-span-2" placeholder="Driving Licence No." value={addForm.drivingLicenceNo} onChange={(e) => setAddForm({ ...addForm, drivingLicenceNo: e.target.value })} />
            </div>
            <button type="submit" className="rw-btn-primary w-full py-2.5">Create Delivery Boy Account</button>
          </form>
        </div>
      )}

      {/* Partner Detail & Reconciliation Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-3xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start">
              <div>
                <p className="font-mono text-xs font-bold text-rwBlue">{detail.partner.employeeId}</p>
                <h3 className="font-bold text-lg">{detail.partner.fullName}</h3>
                <p className="text-xs text-slate-500">{detail.partner.mobile} · {detail.partner.serviceArea}</p>
              </div>
              <button onClick={() => setDetail(null)}><X className="w-5 h-5" /></button>
            </div>

            <div className="rw-card p-3 bg-slate-50 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="flex items-center gap-1 font-semibold"><Shield className="w-3.5 h-3.5 text-rwBlue" /> Identity Documents</p>
                <p className="font-mono">Aadhaar: {revealIds ? (detail.partner.aadhaarNumber || '—') : (detail.partner.aadhaarMasked || '—')}</p>
                <p className="font-mono">Driving Licence: {revealIds ? (detail.partner.drivingLicenceNo || '—') : (detail.partner.drivingLicenceMasked || '—')}</p>
              </div>
              <button onClick={() => openDetail(detail.partner.id, !revealIds)} className="rw-btn-ghost py-1.5 px-2.5 text-xs">
                {revealIds ? <><EyeOff className="w-3.5 h-3.5" /> Mask</> : <><Eye className="w-3.5 h-3.5" /> Reveal (Super Admin)</>}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
              <div className="rw-card p-3"><p className="text-slate-500">Collected</p><p className="font-bold text-base">{formatINR(detail.cash.totalCollected)}</p></div>
              <div className="rw-card p-3"><p className="text-slate-500">Deposited</p><p className="font-bold text-base text-emerald-600">{formatINR(detail.cash.totalDeposited)}</p></div>
              <div className="rw-card p-3"><p className="text-slate-500">Pending</p><p className="font-bold text-base text-rose-600">{formatINR(detail.cash.pendingAmount)}</p></div>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-xs uppercase text-slate-500">Cash Reconciliation Audit Trail ({detail.reconciliation.length})</h4>
              <div className="max-h-56 overflow-y-auto divide-y border rounded-xl">
                {detail.reconciliation.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-400">No cash transactions yet.</p>
                ) : detail.reconciliation.map((r: any) => (
                  <div key={r.id} className="p-3 text-xs flex justify-between items-start gap-2">
                    <div>
                      <p className="font-bold">{r.type.replace(/_/g, ' ')} — <span className="font-normal text-slate-600">{r.description}</span></p>
                      <p className="text-[10px] text-slate-400">{new Date(r.createdAt).toLocaleString()} · {r.reason || ''}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`font-bold ${r.amount >= 0 ? 'text-orange-600' : 'text-emerald-600'}`}>{r.amount >= 0 ? '+' : ''}{formatINR(r.amount)}</p>
                      <p className="text-[10px] text-slate-400">{formatINR(r.openingBalance)} → {formatINR(r.closingBalance)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cash Adjustment Modal */}
      {adjTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={submitAdjustment} className="bg-white w-full max-w-md rounded-3xl p-6 space-y-3">
            <div className="flex justify-between"><h3 className="font-bold">Authorized Cash Adjustment</h3><button type="button" onClick={() => setAdjTarget(null)}><X className="w-5 h-5" /></button></div>
            <p className="text-xs text-slate-600">Partner: <b>{adjTarget.fullName}</b> (Current pending: <b>{formatINR(adjTarget.pendingAmount)}</b>)</p>
            <input className="rw-input text-sm" required type="number" step="0.01" placeholder="Amount (+ increases pending, - reduces pending)" value={adjForm.amount} onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })} />
            <input className="rw-input text-sm" required minLength={5} placeholder="Mandatory reason (logged in audit trail)" value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
            <button type="submit" className="rw-btn-primary w-full py-2.5">Record Adjustment</button>
          </form>
        </div>
      )}
    </div>
  );
}

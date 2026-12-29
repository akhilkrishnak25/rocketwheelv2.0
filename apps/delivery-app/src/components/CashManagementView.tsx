import { useEffect, useState } from 'react';
import {
  ArrowLeft, IndianRupee, Upload, CheckCircle2, Clock, XCircle, AlertTriangle,
  Receipt, Landmark, Wallet, FileText, RefreshCw, X,
} from 'lucide-react';
import { api, formatINR, resolveAsset } from '../lib/api';

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === 'APPROVED'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'REJECTED'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${cls}`}>
      {status === 'APPROVED' && <CheckCircle2 className="w-3 h-3" />}
      {status === 'REJECTED' && <XCircle className="w-3 h-3" />}
      {status === 'PENDING_VERIFICATION' && <Clock className="w-3 h-3" />}
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function CashManagementView({
  onBack,
  notify,
  initialShowDeposit = false,
  refreshKey = 0,
}: {
  onBack: () => void;
  notify: (msg: string, err?: boolean) => void;
  initialShowDeposit?: boolean;
  refreshKey?: number;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [subTab, setSubTab] = useState<'deposits' | 'collections' | 'reconciliation'>('deposits');
  const [showDeposit, setShowDeposit] = useState(initialShowDeposit);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    amount: '',
    depositDate: new Date().toISOString().slice(0, 10),
    method: 'UPI',
    transactionRef: '',
    remarks: '',
  });
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  async function load() {
    setLoading(true);
    setErr('');
    try {
      const res = await api('/delivery/me/cash');
      setData(res);
    } catch (e: any) {
      setErr(e.message || 'Failed to load cash data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [refreshKey]);

  async function submitDeposit(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(form.amount);
    if (!amt || amt <= 0) return notify('Enter a valid deposit amount.', true);
    if (form.method !== 'OFFICE_CASH' && !form.transactionRef.trim()) {
      return notify('Transaction / Reference ID is required for UPI or Bank Transfer.', true);
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('amount', String(amt));
      fd.append('depositDate', form.depositDate);
      fd.append('method', form.method);
      if (form.transactionRef.trim()) fd.append('transactionRef', form.transactionRef.trim());
      if (form.remarks.trim()) fd.append('remarks', form.remarks.trim());
      if (receiptFile) fd.append('receipt', receiptFile);

      const res = await api('/delivery/me/cash/deposits', { method: 'POST', body: fd });
      notify(res.message || 'Deposit submitted for verification!');
      setShowDeposit(false);
      setReceiptFile(null);
      setForm({
        amount: '',
        depositDate: new Date().toISOString().slice(0, 10),
        method: 'UPI',
        transactionRef: '',
        remarks: '',
      });
      await load();
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setSubmitting(false);
    }
  }

  const summary = data?.summary;
  const recon = data?.reconciliationSummary;

  return (
    <div className="min-h-screen bg-[#F5F7FB] pb-12 max-w-lg mx-auto">
      <header className="sticky top-0 z-30 bg-white border-b px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button onClick={onBack} className="p-2 -ml-2 rounded-xl hover:bg-slate-100">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-bold text-base leading-tight">Cash Management</h1>
            <p className="text-[11px] text-slate-500">COD collections & company deposits</p>
          </div>
        </div>
        <button onClick={load} className="p-2 rounded-xl hover:bg-slate-100 text-slate-600">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      <main className="p-4 space-y-4">
        {err && (
          <div className="rw-card p-3 bg-rose-50 border-rose-200 text-xs text-rose-700 flex items-center justify-between">
            <span>{err}</span>
            <button onClick={load} className="font-bold underline">Retry</button>
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-28 bg-slate-200 rounded-2xl" />
            <div className="grid grid-cols-2 gap-3"><div className="h-20 bg-slate-200 rounded-2xl" /><div className="h-20 bg-slate-200 rounded-2xl" /></div>
          </div>
        ) : summary && (
          <>
            {/* Prominent Pending Amount Card */}
            <div className="rounded-2xl bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 text-white p-5 shadow-md space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-white/90">Pending Amount to Pay Company</p>
                  <p className="text-3xl font-extrabold mt-1">{formatINR(summary.pendingAmount)}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-white/20"><Wallet className="w-6 h-6" /></div>
              </div>
              <p className="text-[11px] text-white/90">
                Formula: Collected ({formatINR(summary.totalCollected)}) − Confirmed Deposits ({formatINR(summary.totalDeposited)})
                {summary.totalAdjustments !== 0 ? ` ${summary.totalAdjustments > 0 ? '+' : '−'} Adj (${formatINR(Math.abs(summary.totalAdjustments))})` : ''}
              </p>
              <button
                onClick={() => {
                  setForm((f) => ({ ...f, amount: summary.pendingAmount > 0 ? String(summary.pendingAmount) : '' }));
                  setShowDeposit(true);
                }}
                disabled={summary.pendingAmount <= 0}
                className="w-full py-2.5 rounded-xl bg-white text-orange-600 font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
              >
                <IndianRupee className="w-4 h-4" /> Deposit Cash Now
              </button>
            </div>

            {summary.pendingVerificationAmount > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <p className="font-bold">Deposit Awaiting Verification: {formatINR(summary.pendingVerificationAmount)}</p>
                  <p className="text-[11px] mt-0.5">Pending balance updates only after Super Admin approves your deposit.</p>
                </div>
              </div>
            )}

            {/* Secondary Summary Cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rw-card p-3.5">
                <p className="text-[10px] uppercase font-bold text-slate-500">Total Cash Collected</p>
                <p className="text-xl font-bold text-slate-900 mt-1">{formatINR(summary.totalCollected)}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Confirmed COD deliveries</p>
              </div>
              <div className="rw-card p-3.5">
                <p className="text-[10px] uppercase font-bold text-slate-500">Total Deposited</p>
                <p className="text-xl font-bold text-emerald-600 mt-1">{formatINR(summary.totalDeposited)}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Approved by company</p>
              </div>
            </div>

            {/* Sub-tabs */}
            <div className="grid grid-cols-3 gap-1.5 bg-slate-200/70 p-1 rounded-xl">
              {[
                { id: 'deposits', label: 'Deposits' },
                { id: 'collections', label: 'COD Orders' },
                { id: 'reconciliation', label: 'Reconcile' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSubTab(t.id as any)}
                  className={`py-2 rounded-lg text-xs font-bold transition ${subTab === t.id ? 'bg-white text-rwBlue shadow-sm' : 'text-slate-600'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Deposit History */}
            {subTab === 'deposits' && (
              <div className="space-y-2.5">
                {data.deposits.length === 0 ? (
                  <div className="rw-card p-8 text-center text-xs text-slate-500">
                    <Landmark className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    No deposit submissions yet.
                  </div>
                ) : data.deposits.map((d: any) => (
                  <div key={d.id} className="rw-card p-3.5 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-rwBlue">{d.depositCode}</p>
                        <p className="text-[10px] text-slate-500">{new Date(d.depositDate).toLocaleDateString()} · {d.method.replace(/_/g, ' ')}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-sm text-slate-900">{formatINR(d.amount)}</p>
                        <StatusBadge status={d.status} />
                      </div>
                    </div>
                    {d.transactionRef && <p className="text-[11px] text-slate-600">Ref: <span className="font-mono font-semibold">{d.transactionRef}</span></p>}
                    {d.remarks && <p className="text-[11px] text-slate-500">Note: {d.remarks}</p>}
                    {d.adminRemarks && (
                      <div className={`rounded-lg p-2 text-[11px] ${d.status === 'REJECTED' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                        <b>Admin:</b> {d.adminRemarks}
                      </div>
                    )}
                    {d.receiptUrl && (
                      <a href={resolveAsset(d.receiptUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-rwBlue underline">
                        <Receipt className="w-3 h-3" /> View Receipt
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* COD Collections */}
            {subTab === 'collections' && (
              <div className="space-y-2.5">
                {data.collections.length === 0 ? (
                  <div className="rw-card p-8 text-center text-xs text-slate-500">
                    No COD cash collections recorded yet.
                  </div>
                ) : data.collections.map((c: any) => (
                  <div key={c.id} className="rw-card p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-mono font-bold text-rwBlue">{c.orderNumber}</p>
                      <p className="font-semibold text-slate-800">{c.vendorName}</p>
                      <p className="text-[10px] text-slate-500">{c.customerName} · {new Date(c.collectedAt).toLocaleString()}</p>
                    </div>
                    <span className="font-bold text-sm text-orange-600">+{formatINR(c.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Cash Reconciliation */}
            {subTab === 'reconciliation' && recon && (
              <div className="space-y-3">
                <div className="rw-card p-4 space-y-2 text-xs">
                  <p className="font-bold text-sm text-slate-900 mb-1 flex items-center gap-1.5"><FileText className="w-4 h-4 text-rwBlue" /> Reconciliation Summary</p>
                  <div className="flex justify-between"><span>Opening Pending Balance</span><span className="font-semibold">{formatINR(recon.openingPendingBalance)}</span></div>
                  <div className="flex justify-between text-orange-600"><span>New COD Collections (+)</span><span className="font-semibold">{formatINR(recon.newCodCollections)}</span></div>
                  <div className="flex justify-between text-emerald-600"><span>Confirmed Deposits (−)</span><span className="font-semibold">{formatINR(recon.confirmedDeposits)}</span></div>
                  <div className="flex justify-between text-indigo-600"><span>Authorized Adjustments</span><span className="font-semibold">{formatINR(recon.authorizedAdjustments)}</span></div>
                  <div className="flex justify-between font-bold text-sm border-t pt-2 mt-1">
                    <span>Closing Pending Balance</span><span className="text-rose-600">{formatINR(recon.closingPendingBalance)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  {data.reconciliation.length === 0 ? (
                    <div className="rw-card p-6 text-center text-xs text-slate-500">No reconciliation entries yet.</div>
                  ) : data.reconciliation.map((r: any) => (
                    <div key={r.id} className="rw-card p-3 text-xs space-y-1">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <p className="font-bold text-slate-800">{r.type.replace(/_/g, ' ')}</p>
                          <p className="text-[11px] text-slate-500">{r.description}</p>
                        </div>
                        <span className={`font-bold shrink-0 ${r.amount >= 0 ? 'text-orange-600' : 'text-emerald-600'}`}>
                          {r.amount >= 0 ? '+' : ''}{formatINR(r.amount)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400 pt-1 border-t">
                        <span>{new Date(r.createdAt).toLocaleString()}</span>
                        <span>Bal: {formatINR(r.openingBalance)} → <b>{formatINR(r.closingBalance)}</b></span>
                      </div>
                      {r.reason && <p className="text-[10px] text-indigo-700 italic">Reason: {r.reason}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Deposit Cash Form Modal */}
      {showDeposit && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-2">
          <form onSubmit={submitDeposit} className="bg-white w-full max-w-md rounded-3xl p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-base">Submit Cash Deposit</h3>
              <button type="button" onClick={() => setShowDeposit(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-[11px] bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-amber-900">
              Pending to pay: <b>{formatINR(summary?.pendingAmount || 0)}</b>. Partial deposits are allowed. Balance updates only after Admin verification.
            </p>
            <div>
              <label className="text-[11px] font-bold uppercase text-slate-500">Deposit Amount (₹) *</label>
              <input className="rw-input mt-1" type="number" step="0.01" required max={summary?.pendingAmount || undefined} placeholder="e.g. 1500" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500">Deposit Date *</label>
                <input className="rw-input mt-1 text-xs" type="date" required value={form.depositDate} onChange={(e) => setForm({ ...form, depositDate: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500">Method *</label>
                <select className="rw-input mt-1 text-xs" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                  <option value="UPI">UPI</option>
                  <option value="OFFICE_CASH">Company Office Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER">Other Approved</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase text-slate-500">
                Transaction / Reference ID {form.method !== 'OFFICE_CASH' ? '*' : '(Optional)'}
              </label>
              <input
                className="rw-input mt-1 text-xs"
                required={form.method !== 'OFFICE_CASH'}
                placeholder="UTR / UPI Ref / Receipt No."
                value={form.transactionRef}
                onChange={(e) => setForm({ ...form, transactionRef: e.target.value })}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase text-slate-500">Upload Receipt (Optional)</label>
              <label className="mt-1 flex items-center gap-2 border border-dashed border-slate-300 rounded-xl p-3 text-xs text-slate-600 cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4 text-rwBlue shrink-0" />
                <span className="truncate">{receiptFile ? receiptFile.name : 'Choose image or PDF receipt (max 5 MB)'}</span>
                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} />
              </label>
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase text-slate-500">Remarks</label>
              <input className="rw-input mt-1 text-xs" placeholder="Any notes for admin verification..." value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
            </div>
            <button type="submit" disabled={submitting} className="rw-btn-primary w-full py-3">
              {submitting ? 'Submitting...' : 'Submit Deposit Request'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

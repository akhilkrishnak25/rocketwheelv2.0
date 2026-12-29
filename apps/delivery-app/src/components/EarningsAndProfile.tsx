import { useEffect, useState } from 'react';
import {
  Wallet, Shield, Lock, LogOut, Edit3, HelpCircle, FileText, X,
  Bike, MapPin, Calendar, Phone, Bell, CheckCheck, BadgeCheck,
} from 'lucide-react';
import { api, formatINR } from '../lib/api';

export function EarningsTab({ notify }: { notify: (m: string, err?: boolean) => void }) {
  const [range, setRange] = useState('month');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom' && start) qs.set('start', start);
      if (range === 'custom' && end) qs.set('end', end);
      setData(await api(`/delivery/me/earnings?${qs.toString()}`));
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { if (range !== 'custom' || (start && end)) load(); }, [range, start, end]);

  const s = data?.summary;
  const fs = data?.filteredSummary;

  return (
    <main className="p-4 space-y-4">
      <h2 className="font-bold text-lg">Earnings</h2>

      {loading && !data ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-28 bg-slate-200 rounded-2xl" />
          <div className="grid grid-cols-2 gap-3"><div className="h-20 bg-slate-200 rounded-2xl" /><div className="h-20 bg-slate-200 rounded-2xl" /></div>
        </div>
      ) : s && (
        <>
          <div className="rounded-2xl bg-gradient-to-br from-rwBlue via-indigo-700 to-indigo-900 text-white p-5 shadow-md space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-white/80 font-semibold">Total Earnings</p>
            <p className="text-3xl font-extrabold">{formatINR(s.totalEarnings)}</p>
            <p className="text-xs text-white/85 pt-1">
              Base: <b>{formatINR(s.totalBaseEarnings)}</b> · Incentives: <b>{formatINR(s.totalIncentives)}</b> · <b>{s.completedDeliveries}</b> Deliveries
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rw-card p-3 text-center"><p className="text-[10px] text-slate-500 uppercase font-bold">Today</p><p className="font-bold text-sm text-rwBlue mt-0.5">{formatINR(s.todayEarnings)}</p></div>
            <div className="rw-card p-3 text-center"><p className="text-[10px] text-slate-500 uppercase font-bold">This Week</p><p className="font-bold text-sm text-emerald-600 mt-0.5">{formatINR(s.weekEarnings)}</p></div>
            <div className="rw-card p-3 text-center"><p className="text-[10px] text-slate-500 uppercase font-bold">This Month</p><p className="font-bold text-sm text-indigo-700 mt-0.5">{formatINR(s.monthEarnings)}</p></div>
          </div>

          {/* Filters */}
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

          {fs && (
            <div className="rw-card p-3 bg-emerald-50/70 border-emerald-200 flex justify-between items-center text-xs">
              <span className="text-emerald-900 font-semibold">Period Total ({fs.deliveries} deliveries)</span>
              <span className="font-bold text-emerald-700 text-sm">{formatINR(fs.totalEarnings)}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase text-slate-500">Date-wise Earnings History</p>
            {data.records.length === 0 ? (
              <div className="rw-card p-8 text-center text-xs text-slate-500">
                <Wallet className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                No earnings recorded for this period.
              </div>
            ) : data.records.map((r: any) => (
              <div key={r.id} className="rw-card p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-mono font-bold text-rwBlue">{r.orderNumber}</p>
                    <p className="font-semibold text-slate-800">{r.vendorName}</p>
                    <p className="text-[10px] text-slate-500">{new Date(r.deliveredAt).toLocaleString()}</p>
                  </div>
                  <p className="font-bold text-base text-emerald-600">+{formatINR(r.totalEarning)}</p>
                </div>
                <div className="flex gap-3 text-[11px] text-slate-500 border-t pt-1.5">
                  <span>Base: <b className="text-slate-700">{formatINR(r.baseEarning)}</b></span>
                  <span>Incentive: <b className="text-indigo-600">{formatINR(r.incentiveAmount)}</b></span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}

export function ProfileTab({
  notify,
  onLogout,
  onOpenCash,
}: {
  notify: (m: string, err?: boolean) => void;
  onLogout: () => void;
  onOpenCash: () => void;
}) {
  const [profile, setProfile] = useState<any>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [passForm, setPassForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  async function load() {
    try {
      const p = await api('/delivery/me/profile');
      setProfile(p);
      setEditForm({
        fullName: p.fullName || '',
        email: p.email || '',
        address: p.address || '',
        vehicleType: p.vehicleType || 'BIKE',
        vehicleRegistration: p.vehicleRegistration || '',
        upiId: p.upiId || '',
      });
    } catch (e: any) {
      notify(e.message, true);
    }
  }

  useEffect(() => { load(); }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/delivery/me/profile', { method: 'PATCH', body: JSON.stringify(editForm) });
      notify('Profile updated!');
      setShowEdit(false);
      load();
    } catch (e: any) {
      notify(e.message, true);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (passForm.newPassword !== passForm.confirmPassword) return notify('Passwords do not match.', true);
    try {
      await api('/delivery/me/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: passForm.currentPassword, newPassword: passForm.newPassword }),
      });
      notify('Password updated successfully!');
      setShowPass(false);
      setPassForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (e: any) {
      notify(e.message, true);
    }
  }

  if (!profile) {
    return <main className="p-4 animate-pulse"><div className="h-44 bg-slate-200 rounded-2xl" /></main>;
  }

  return (
    <main className="p-4 space-y-4">
      <div className="rw-card p-5 flex items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-rwBlue to-rwPink text-white flex items-center justify-center text-2xl font-bold shrink-0">
          {profile.fullName?.[0]?.toUpperCase() || 'R'}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-lg truncate">{profile.fullName}</h2>
          <p className="font-mono text-xs font-semibold text-rwBlue">{profile.employeeId}</p>
          <div className="flex items-center gap-2 mt-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
              <BadgeCheck className="w-3 h-3" /> {profile.status}
            </span>
            <span className="text-[11px] text-amber-600 font-bold">★ {profile.rating}</span>
          </div>
        </div>
      </div>

      <div className="rw-card p-4 space-y-2.5 text-xs">
        <p className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1"><Shield className="w-3.5 h-3.5 text-rwBlue" /> Personal & Identity Details (Masked)</p>
        <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500 flex items-center gap-1"><Phone className="w-3 h-3" /> Mobile</span><span className="font-semibold">{profile.mobile}</span></div>
        <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500">Email</span><span className="font-semibold">{profile.email || '—'}</span></div>
        <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500">Aadhaar Number</span><span className="font-mono font-semibold">{profile.aadhaarMasked || 'Not provided'}</span></div>
        <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500">Driving Licence</span><span className="font-mono font-semibold">{profile.drivingLicenceMasked || 'Not provided'}</span></div>
        <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3" /> Service Area</span><span className="font-semibold">{profile.serviceArea}</span></div>
        <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500 flex items-center gap-1"><Bike className="w-3 h-3" /> Vehicle</span><span className="font-semibold">{profile.vehicleType} {profile.vehicleRegistration ? `· ${profile.vehicleRegistration}` : ''}</span></div>
        <div className="flex justify-between py-1"><span className="text-slate-500 flex items-center gap-1"><Calendar className="w-3 h-3" /> Joined</span><span className="font-semibold">{new Date(profile.joinedAt).toLocaleDateString()}</span></div>
      </div>

      <div className="rw-card divide-y">
        <button onClick={onOpenCash} className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold hover:bg-slate-50">
          <Wallet className="w-4 h-4 text-orange-500" /> Cash Management & Deposits
        </button>
        <button onClick={() => setShowEdit(true)} className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold hover:bg-slate-50">
          <Edit3 className="w-4 h-4 text-rwBlue" /> Edit Personal Details
        </button>
        <button onClick={() => setShowPass(true)} className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold hover:bg-slate-50">
          <Lock className="w-4 h-4 text-indigo-600" /> Change Password
        </button>
        <button onClick={() => setShowTerms(true)} className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold hover:bg-slate-50">
          <FileText className="w-4 h-4 text-slate-600" /> Terms & Conditions
        </button>
        <a href="mailto:support@rocketwheel.in" className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold hover:bg-slate-50">
          <HelpCircle className="w-4 h-4 text-emerald-600" /> Contact Support (support@rocketwheel.in)
        </a>
        <button onClick={onLogout} className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-bold text-rose-600 hover:bg-rose-50">
          <LogOut className="w-4 h-4" /> Logout
        </button>
      </div>

      {showEdit && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <form onSubmit={saveProfile} className="bg-white w-full max-w-md rounded-3xl p-5 space-y-3">
            <div className="flex justify-between"><h3 className="font-bold">Edit Permitted Details</h3><button type="button" onClick={() => setShowEdit(false)}><X className="w-5 h-5" /></button></div>
            <p className="text-[11px] text-slate-500">Employee ID, Aadhaar, Driving Licence & mobile number are controlled by Super Admin.</p>
            <input className="rw-input text-xs" required placeholder="Full Name" value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} />
            <input className="rw-input text-xs" type="email" placeholder="Email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
            <input className="rw-input text-xs" required placeholder="Address" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <select className="rw-input text-xs" value={editForm.vehicleType} onChange={(e) => setEditForm({ ...editForm, vehicleType: e.target.value })}>
                <option value="BIKE">Bike</option><option value="SCOOTER">Scooter</option><option value="EV">EV</option><option value="CYCLE">Cycle</option><option value="AUTO">Auto</option>
              </select>
              <input className="rw-input text-xs" placeholder="Vehicle Reg No." value={editForm.vehicleRegistration} onChange={(e) => setEditForm({ ...editForm, vehicleRegistration: e.target.value })} />
            </div>
            <input className="rw-input text-xs" placeholder="UPI ID for payouts" value={editForm.upiId} onChange={(e) => setEditForm({ ...editForm, upiId: e.target.value })} />
            <button type="submit" className="rw-btn-primary w-full py-2.5 text-sm">Save Changes</button>
          </form>
        </div>
      )}

      {showPass && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <form onSubmit={changePassword} className="bg-white w-full max-w-sm rounded-3xl p-5 space-y-3">
            <div className="flex justify-between"><h3 className="font-bold">Change Password</h3><button type="button" onClick={() => setShowPass(false)}><X className="w-5 h-5" /></button></div>
            <input className="rw-input text-xs" required type="password" placeholder="Current Password" value={passForm.currentPassword} onChange={(e) => setPassForm({ ...passForm, currentPassword: e.target.value })} />
            <input className="rw-input text-xs" required type="password" minLength={6} placeholder="New Password (min 6 chars)" value={passForm.newPassword} onChange={(e) => setPassForm({ ...passForm, newPassword: e.target.value })} />
            <input className="rw-input text-xs" required type="password" placeholder="Confirm New Password" value={passForm.confirmPassword} onChange={(e) => setPassForm({ ...passForm, confirmPassword: e.target.value })} />
            <button type="submit" className="rw-btn-primary w-full py-2.5 text-sm">Update Password</button>
          </form>
        </div>
      )}

      {showTerms && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 space-y-3 text-xs text-slate-600">
            <div className="flex justify-between items-center"><h3 className="font-bold text-sm text-slate-900">Terms & Cash Policy</h3><button onClick={() => setShowTerms(false)}><X className="w-5 h-5" /></button></div>
            <p>• Cash collected on COD orders belongs strictly to RocketWheel and must be deposited promptly.</p>
            <p>• Pending company cash is reduced only after Super Admin approves your deposit request.</p>
            <p>• All deliveries require customer OTP verification where enabled.</p>
            <p>• Customer contact information may only be used for completing the active delivery.</p>
          </div>
        </div>
      )}
    </main>
  );
}

export function NotificationsSheet({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [items, setItems] = useState<any[]>([]);
  async function load() { setItems(await api('/delivery/me/notifications')); }
  useEffect(() => { load(); }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-2">
      <div className="bg-white w-full max-w-md rounded-3xl p-5 space-y-3 max-h-[85vh] flex flex-col">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-base flex items-center gap-1.5"><Bell className="w-4 h-4 text-rwBlue" /> Notifications</h3>
          <div className="flex gap-2">
            <button onClick={async () => { await api('/delivery/me/notifications/read-all', { method: 'POST' }); load(); onChanged(); }} className="text-xs font-semibold text-rwBlue flex items-center gap-1"><CheckCheck className="w-3.5 h-3.5" /> Read all</button>
            <button onClick={onClose}><X className="w-5 h-5" /></button>
          </div>
        </div>
        <div className="overflow-y-auto divide-y flex-1">
          {items.length === 0 ? <p className="text-center py-8 text-xs text-slate-400">No notifications yet.</p> : items.map((n) => (
            <div key={n.id} className={`py-3 text-xs ${n.isRead ? 'opacity-60' : ''}`}>
              <p className="font-bold text-slate-900">{n.title}</p>
              <p className="text-slate-600 mt-0.5">{n.body}</p>
              <p className="text-[10px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

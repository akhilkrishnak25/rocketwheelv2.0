import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Home, Bike, Navigation, Wallet, Banknote, BarChart3, User,
  Bell, Power, Phone, Moon, Sun, ShieldCheck, LocateFixed, Timer, ChevronRight,
} from 'lucide-react';
import { API_URL, api, clearTokens, formatINR, getToken, setTokens } from './lib/api';
import { playRocketWheelOrderChime } from './lib/sound';
import { LeafletMap } from '../../admin-web/src/components/LeafletMap';
import { GrabOrdersTab, GrabEarningsTab, GrabCashTab, GrabReportsTab, GrabProfileTab } from './pages/GrabModules';

type TabId = 'home' | 'orders' | 'earnings' | 'cash' | 'reports' | 'profile';

function OfferTimerBar({ expiresAt }: { expiresAt?: string }) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!expiresAt) return;
    const tick = () => setSec(Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);
  if (!expiresAt) return null;
  const pct = Math.min(100, Math.max(0, (sec / 90) * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center text-[11px] font-bold">
        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300"><Timer className="w-3.5 h-3.5" /> Respond within</span>
        <span className={sec <= 20 ? 'text-rose-600 font-mono' : 'text-emerald-700 font-mono'}>{sec}s</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <div className={`h-full transition-all duration-1000 ${sec <= 20 ? 'bg-rose-600' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [dark, setDark] = useState(() => localStorage.getItem('rw_delivery_theme') === 'dark');
  const [tab, setTab] = useState<TabId>('home');
  const [dash, setDash] = useState<any>(null);
  const [cashSummary, setCashSummary] = useState<any>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [loginForm, setLoginForm] = useState({ identifier: 'rider@rocketwheel.in', password: '' });
  const [loginErr, setLoginErr] = useState('');
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const socketRef = useRef<any>(null);

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('rw_delivery_theme', dark ? 'dark' : 'light');
  }, [dark]);

  async function loadDash() {
    try {
      const [me, d, c] = await Promise.all([
        api('/auth/me'),
        api('/delivery/me/dashboard'),
        api('/delivery/me/cash').catch(() => null),
      ]);
      setUser(me); setDash(d);
      if (c?.summary) setCashSummary(c.summary);
    } catch { clearTokens(); setUser(null); }
  }

  useEffect(() => { if (getToken()) loadDash(); }, []);

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, { auth: { token: getToken() } });
    socketRef.current = socket;
    socket.on('delivery:assignment_offer', () => {
      playRocketWheelOrderChime(true);
      notify('New delivery request');
      setTab('home');
      loadDash();
    });
    return () => { socket.disconnect(); };
  }, [user?.id]);

  async function login(e: React.FormEvent) {
    e.preventDefault(); setLoginErr('');
    try {
      const res = await api('/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
      if (res.user.role !== 'DELIVERY_PARTNER') { setLoginErr('Sign in with a Delivery Partner account.'); return; }
      setTokens(res.accessToken, res.refreshToken);
      await loadDash();
    } catch (err: any) { setLoginErr(err.message); }
  }

  async function toggleOnline() {
    if (!dash?.partner) return;
    const nextOnline = !dash.partner.isOnline;
    try {
      await api('/delivery/me/online', { method: 'PATCH', body: JSON.stringify({ isOnline: nextOnline, latitude: 9.9645, longitude: 76.2890 }) });
      setDash((prev: any) => prev ? { ...prev, partner: { ...prev.partner, isOnline: nextOnline } } : prev);
      notify(nextOnline ? 'You are now ONLINE' : 'You are now OFFLINE');
      loadDash();
    } catch (e: any) { notify(e.message, true); }
  }

  async function respondOffer(id: string, action: 'ACCEPT' | 'REJECT') {
    try {
      await api(`/delivery/assignments/${id}/respond`, { method: 'POST', body: JSON.stringify({ action }) });
      notify(action === 'ACCEPT' ? 'Job accepted — head to pickup' : 'Declined — reassigned');
      loadDash();
    } catch (e: any) { notify(e.message, true); }
  }

  async function confirmPickup(id: string) {
    try { await api(`/delivery/assignments/${id}/pickup`, { method: 'POST' }); notify('Picked up — navigate to drop'); loadDash(); }
    catch (e: any) { notify(e.message, true); }
  }

  async function completeDelivery(id: string) {
    const otp = otpInputs[id] || '';
    if (!otp) return notify('Enter customer 4-digit OTP', true);
    try { await api(`/delivery/assignments/${id}/complete`, { method: 'POST', body: JSON.stringify({ otp }) }); notify('Delivery completed!'); loadDash(); }
    catch (e: any) { notify(e.message, true); }
  }

  function pingLiveGps(assignmentId: string) {
    const send = (lat: number, lng: number) => {
      socketRef.current?.emit('delivery:location', { assignmentId, latitude: lat, longitude: lng });
      api('/delivery/me/location', { method: 'POST', body: JSON.stringify({ assignmentId, latitude: lat, longitude: lng }) }).catch(() => {});
      notify(`Location synced (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    };
    navigator.geolocation?.getCurrentPosition(
      (p) => send(p.coords.latitude, p.coords.longitude),
      () => send(9.963 + Math.random() * 0.004, 76.289 + Math.random() * 0.004)
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F7F8FC] dark:bg-[#0F172A] flex items-center justify-center p-4">
        <form onSubmit={login} className="w-full max-w-md bg-white dark:bg-[#1E293B] rounded-3xl border border-slate-200 dark:border-slate-700 p-8 space-y-5 shadow-sm">
          <div className="flex flex-col items-center text-center gap-3">
            <div className="w-16 h-16 rounded-2xl bg-[#2525D9] overflow-hidden shadow-md ring-1 ring-black/5 flex items-center justify-center">
              <img src="/brand/rocketwheel-logo-blue.jpg" alt="RocketWheel" className="w-full h-full object-contain select-none" draggable={false} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white">Delivery Partner</h1>
              <p className="text-xs text-slate-500 mt-1">Sign in to go online and manage deliveries</p>
            </div>
          </div>
          {loginErr && <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">{loginErr}</div>}
          <input className="rw-input" required placeholder="Email" value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
          <input className="rw-input" required type="password" placeholder="Password" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
          <button type="submit" className="rw-btn-primary w-full py-3.5 text-sm">Sign In</button>
          <p className="text-[11px] text-center text-slate-500">Demo: <code>rider@rocketwheel.in</code> / <code>Delivery@123</code></p>
        </form>
      </div>
    );
  }

  const navItems: Array<{ id: TabId; label: string; icon: any; badge?: number }> = [
    { id: 'home', label: 'Home', icon: Home, badge: dash?.offeredAssignments?.length || 0 },
    { id: 'orders', label: 'Orders', icon: Bike, badge: dash?.activeAssignments?.length || 0 },
    { id: 'earnings', label: 'Earnings', icon: Wallet },
    { id: 'cash', label: 'Cash', icon: Banknote },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0F172A] max-w-lg mx-auto shadow-xl relative pb-24">
      {/* Outdoor High-Contrast White Header */}
      <header className="sticky top-0 z-30 bg-white dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-2 rw-safe-top">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#2525D9] overflow-hidden shrink-0">
            <img src="/brand/rocketwheel-logo-blue.jpg" alt="RocketWheel" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-extrabold truncate">{dash?.partner?.fullName || user.fullName}</p>
            <p className="text-[10px] font-mono text-slate-500 truncate">{dash?.partner?.employeeId || 'RocketWheel Driver'}</p>
          </div>
        </div>
        <button onClick={() => setDark(!dark)} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800">
          {dark ? <Sun className="w-4 h-4 text-rwOrange" /> : <Moon className="w-4 h-4 text-slate-600" />}
        </button>
      </header>

      {toast && (
        <div className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full text-xs font-bold text-white shadow-xl pointer-events-none ${toast.err ? 'bg-rwPink' : 'bg-[#0F172A] dark:bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      <main className="p-4">
        {tab === 'home' && dash && (
          <div className="space-y-4 rw-fade-up">
            {/* Grab Driver Iconic Go Online / Offline Control Card */}
            <button
              onClick={toggleOnline}
              className={`w-full rounded-2xl p-4 flex items-center justify-between border-2 transition active:scale-[0.99] ${
                dash.partner.isOnline
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white dark:bg-[#1E293B] border-slate-300 dark:border-slate-700 text-[#0F172A] dark:text-white'
              }`}
            >
              <div className="flex items-center gap-3 text-left">
                <div className={`w-11 h-11 rounded-full flex items-center justify-center ${dash.partner.isOnline ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800'}`}>
                  <Power className={`w-5 h-5 ${dash.partner.isOnline ? 'text-white' : 'text-slate-600 dark:text-slate-300'}`} />
                </div>
                <div>
                  <p className="font-display text-base font-extrabold leading-tight">{dash.partner.isOnline ? "You're Online" : "You're Offline"}</p>
                  <p className={`text-xs ${dash.partner.isOnline ? 'text-emerald-100' : 'text-slate-500'}`}>
                    {dash.partner.isOnline ? 'Receiving nearby delivery jobs' : 'Tap to start receiving jobs'}
                  </p>
                </div>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-extrabold ${dash.partner.isOnline ? 'bg-white text-emerald-700' : 'bg-[#0F172A] text-white'}`}>
                {dash.partner.isOnline ? 'GO OFF' : 'GO ON'}
              </span>
            </button>

            {/* Clean 2x2 High-Contrast Metrics Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <button onClick={() => setTab('earnings')} className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left">
                <p className="text-[11px] font-semibold text-slate-500">Today's Earnings</p>
                <p className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white mt-1 tabular-nums">{formatINR(dash.dailyEarnings)}</p>
              </button>
              <button onClick={() => setTab('cash')} className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left">
                <p className="text-[11px] font-semibold text-slate-500">Company Cash Due</p>
                <p className={`font-display text-2xl font-extrabold mt-1 tabular-nums ${(cashSummary?.pendingAmount ?? 0) > 0 ? 'text-rwPink' : 'text-emerald-600'}`}>
                  {formatINR(cashSummary?.pendingAmount ?? dash.partner.codPendingAmount ?? 0)}
                </p>
              </button>
              <button onClick={() => setTab('earnings')} className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 text-left">
                <p className="text-[11px] font-semibold text-slate-500">This Week</p>
                <p className="font-display text-lg font-extrabold text-rwBlue mt-0.5 tabular-nums">{formatINR(dash.weeklyEarnings)}</p>
              </button>
              <button onClick={() => setTab('reports')} className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 text-left flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Completed Trips</p>
                  <p className="font-display text-lg font-extrabold mt-0.5 tabular-nums">{dash.partner.totalDeliveries}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            {/* Grab-style Incoming Request Card w/ Vertical Route Connector */}
            {dash.offeredAssignments.map((a: any) => (
              <div key={a.id} className="bg-white dark:bg-[#1E293B] rounded-2xl border-2 border-emerald-500 p-4 space-y-3.5 shadow-lg">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                    <Bell className="w-3.5 h-3.5" /> New Request
                  </span>
                  <span className="font-display text-xl font-extrabold text-[#0F172A] dark:text-white tabular-nums">{formatINR(a.earningAmount)}</span>
                </div>

                <OfferTimerBar expiresAt={a.expiresAt} />

                <div className="flex gap-3 py-1">
                  <div className="flex flex-col items-center pt-1">
                    <span className="w-3 h-3 rounded-full bg-rwBlue" />
                    <span className="w-0.5 flex-1 bg-slate-300 dark:bg-slate-600 my-1" />
                    <span className="w-3 h-3 rounded-sm bg-rwPink" />
                  </div>
                  <div className="flex-1 space-y-3 text-xs">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-500">Pickup</p>
                      <p className="font-bold text-sm">{a.vendorOrder.vendor.shopName}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-500">Drop-off ({a.distanceKm} km)</p>
                      <p className="font-bold">{a.vendorOrder.order.deliveryAddress?.addressLine1}, {a.vendorOrder.order.deliveryAddress?.city}</p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button onClick={() => respondOffer(a.id, 'REJECT')} className="col-span-1 py-3 rounded-xl border border-slate-300 dark:border-slate-700 font-bold text-xs text-slate-700 dark:text-slate-200">
                    Decline
                  </button>
                  <button onClick={() => respondOffer(a.id, 'ACCEPT')} className="col-span-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-extrabold text-sm">
                    Accept Delivery
                  </button>
                </div>
              </div>
            ))}

            {/* Active Deliveries */}
            <div className="space-y-3">
              <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-slate-500">Active Job ({dash.activeAssignments.length})</h2>
              {dash.activeAssignments.length === 0 ? (
                <div className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-1.5">
                  <Bike className="w-8 h-8 mx-auto text-slate-300" />
                  <p className="font-display font-bold text-sm">Ready for your next trip</p>
                  <p className="text-xs text-slate-500">Assigned deliveries will appear here instantly.</p>
                </div>
              ) : dash.activeAssignments.map((a: any) => {
                const vo = a.vendorOrder;
                const shopLat = vo.vendor.location?.latitude || 9.967;
                const shopLng = vo.vendor.location?.longitude || 76.286;
                const dropLat = vo.order.deliveryAddress?.latitude || 9.961;
                const dropLng = vo.order.deliveryAddress?.longitude || 76.290;
                return (
                  <div key={a.id} className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                    <LeafletMap
                      latitude={a.status === 'ACCEPTED' ? shopLat : dropLat}
                      longitude={a.status === 'ACCEPTED' ? shopLng : dropLng}
                      height="190px"
                      markers={[{ lat: shopLat, lng: shopLng, label: vo.vendor.shopName }, { lat: dropLat, lng: dropLng, label: 'Customer Drop' }]}
                    />
                    <div className="p-4 space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="font-mono text-xs font-extrabold text-rwBlue">{vo.subOrderNumber}</span>
                        <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-50 text-rwBlue">{a.status === 'ACCEPTED' ? 'HEAD TO PICKUP' : 'OUT FOR DELIVERY'}</span>
                      </div>
                      <div className="flex gap-3">
                        <div className="flex flex-col items-center pt-1">
                          <span className="w-2.5 h-2.5 rounded-full bg-rwBlue" />
                          <span className="w-0.5 flex-1 bg-slate-300 my-1" />
                          <span className="w-2.5 h-2.5 rounded-sm bg-rwPink" />
                        </div>
                        <div className="flex-1 text-xs space-y-2">
                          <p className="font-bold">{vo.vendor.shopName}</p>
                          <p className="font-bold">{vo.order.customer?.user?.fullName} — {vo.order.deliveryAddress?.addressLine1}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <a href={`https://www.google.com/maps/dir/?api=1&destination=${a.status === 'ACCEPTED' ? `${shopLat},${shopLng}` : `${dropLat},${dropLng}`}`} target="_blank" rel="noreferrer" className="rw-btn-ghost py-2 text-xs"><Navigation className="w-3.5 h-3.5 text-rwBlue" /> Map</a>
                        <a href={`tel:${vo.order.customer?.user?.phone}`} className="rw-btn-ghost py-2 text-xs"><Phone className="w-3.5 h-3.5 text-emerald-600" /> Call</a>
                        <button onClick={() => pingLiveGps(a.id)} className="rw-btn-ghost py-2 text-xs"><LocateFixed className="w-3.5 h-3.5 text-rwPink" /> Sync</button>
                      </div>
                      {a.status === 'ACCEPTED' ? (
                        <button onClick={() => confirmPickup(a.id)} className="rw-btn-primary w-full py-3.5 text-sm">Confirm Order Pickup</button>
                      ) : (
                        <div className="flex gap-2">
                          <input className="rw-input py-3 text-sm font-mono font-extrabold text-center tracking-[0.25em]" placeholder="OTP" maxLength={6} value={otpInputs[a.id] || ''} onChange={(e) => setOtpInputs({ ...otpInputs, [a.id]: e.target.value })} />
                          <button onClick={() => completeDelivery(a.id)} className="px-5 rounded-xl bg-emerald-600 text-white font-display font-extrabold text-sm shrink-0 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" /> Complete</button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'orders' && <GrabOrdersTab notify={notify} onActionDone={loadDash} />}
        {tab === 'earnings' && <GrabEarningsTab notify={notify} />}
        {tab === 'cash' && <GrabCashTab notify={notify} />}
        {tab === 'reports' && <GrabReportsTab notify={notify} />}
        {tab === 'profile' && <GrabProfileTab notify={notify} onLogout={() => { clearTokens(); setUser(null); }} />}
      </main>

      {/* Clean White Grab Bottom Bar */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg bg-white dark:bg-[#1E293B] border-t border-slate-200 dark:border-slate-800 grid grid-cols-6 py-1.5 z-30 rw-safe-bottom">
        {navItems.map((n) => {
          const Icon = n.icon;
          const active = tab === n.id;
          return (
            <button key={n.id} onClick={() => setTab(n.id)} className={`relative flex flex-col items-center gap-0.5 py-1 text-[9px] font-bold ${active ? 'text-emerald-600' : 'text-slate-500'}`}>
              <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : ''}`} />
              <span>{n.label}</span>
              {n.badge ? <span className="absolute -top-0.5 right-2 bg-rwPink text-white text-[8px] font-extrabold rounded-full px-1 leading-tight">{n.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

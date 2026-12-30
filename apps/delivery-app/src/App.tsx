import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Bike, MapPin, Navigation, CheckCircle2, Wallet, LogOut, Bell, Power, Phone,
  Moon, Sun, ShieldCheck, LocateFixed, Clock, ArrowRight,
} from 'lucide-react';
import { API_URL, api, clearTokens, formatINR, getToken, setTokens } from './lib/api';
import { playRocketWheelOrderChime } from './lib/sound';
import { LeafletMap } from '../../admin-web/src/components/LeafletMap';

function BrandBadge({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const cls = size === 'lg' ? 'h-16 w-16 rounded-2xl' : 'h-9 w-9 rounded-xl';
  return (
    <div className={`${cls} bg-[#2525D9] overflow-hidden shadow-rwFloat shrink-0 flex items-center justify-center ring-1 ring-white/20`}>
      <img src="/brand/rocketwheel-logo-blue.jpg" alt="RocketWheel" className="w-full h-full object-contain select-none" draggable={false} />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [dark, setDark] = useState(() => localStorage.getItem('rw_delivery_theme') === 'dark');
  const [tab, setTab] = useState<'active' | 'earnings' | 'history'>('active');
  const [dash, setDash] = useState<any>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [loginForm, setLoginForm] = useState({ identifier: 'rider@rocketwheel.in', password: '' });
  const [loginErr, setLoginErr] = useState('');
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const socketRef = useRef<any>(null);

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('rw_delivery_theme', dark ? 'dark' : 'light');
  }, [dark]);

  async function loadDash() {
    try {
      const me = await api('/auth/me');
      setUser(me);
      const d = await api('/delivery/me/dashboard');
      setDash(d);
    } catch {
      clearTokens();
      setUser(null);
    }
  }

  useEffect(() => { if (getToken()) loadDash(); }, []);

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, { auth: { token: getToken() } });
    socketRef.current = socket;
    socket.on('delivery:assignment_offer', () => {
      playRocketWheelOrderChime(true);
      notify('New Delivery Assignment Available!');
      loadDash();
    });
    return () => { socket.disconnect(); };
  }, [user?.id]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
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
      notify(`You are now ${nextOnline ? 'ONLINE' : 'OFFLINE'}`);
      loadDash();
    } catch (e: any) { notify(e.message, true); }
  }

  async function respondOffer(id: string, action: 'ACCEPT' | 'REJECT') {
    try {
      await api(`/delivery/assignments/${id}/respond`, { method: 'POST', body: JSON.stringify({ action }) });
      notify(action === 'ACCEPT' ? 'Assignment accepted! Head to shop.' : 'Declined — auto-reassigned to next partner.');
      loadDash();
    } catch (e: any) { notify(e.message, true); }
  }

  async function confirmPickup(id: string) {
    try {
      await api(`/delivery/assignments/${id}/pickup`, { method: 'POST' });
      notify('Order picked up! Navigate to customer.');
      loadDash();
    } catch (e: any) { notify(e.message, true); }
  }

  async function completeDelivery(id: string) {
    const otp = otpInputs[id] || '';
    if (!otp) return notify('Enter customer 4-digit delivery OTP.', true);
    try {
      await api(`/delivery/assignments/${id}/complete`, { method: 'POST', body: JSON.stringify({ otp }) });
      notify('Delivery verified & completed! Earnings credited.');
      loadDash();
    } catch (e: any) { notify(e.message, true); }
  }

  function pingLiveGps(assignmentId: string) {
    const send = (lat: number, lng: number) => {
      socketRef.current?.emit('delivery:location', { assignmentId, latitude: lat, longitude: lng });
      api('/delivery/me/location', { method: 'POST', body: JSON.stringify({ assignmentId, latitude: lat, longitude: lng }) }).catch(() => {});
      notify(`GPS ping sent (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    };
    navigator.geolocation?.getCurrentPosition(
      (p) => send(p.coords.latitude, p.coords.longitude),
      () => send(9.963 + Math.random() * 0.004, 76.289 + Math.random() * 0.004)
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#0F172A] via-[#1B1BAE] to-[#F00062] p-4">
        <form onSubmit={login} className="w-full max-w-md rw-card p-8 space-y-5 shadow-2xl rw-fade-up">
          <div className="text-center space-y-2.5">
            <div className="flex justify-center"><BrandBadge size="lg" /></div>
            <div>
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-[0.16em] text-rwBlue bg-indigo-50 dark:bg-rwBlue/30 dark:text-indigo-200 px-2.5 py-0.5 rounded-full">Live Fleet Command</span>
              <h1 className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white mt-1.5">ROCKET WHEEL DELIVERY</h1>
              <p className="text-xs text-slate-500">Real-time pickups, live GPS routes & instant payouts</p>
            </div>
          </div>
          {loginErr && <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">{loginErr}</div>}
          <input className="rw-input" required placeholder="Email" value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
          <input className="rw-input" required type="password" placeholder="Password" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
          <button type="submit" className="rw-btn-primary w-full py-3.5">Sign In to Fleet Command</button>
          <p className="text-xs bg-slate-50 dark:bg-slate-900 p-3 rounded-xl text-slate-600 dark:text-slate-300">Demo: <code>rider@rocketwheel.in</code> / <code>Delivery@123</code></p>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FC] dark:bg-[#0F172A] pb-24 max-w-lg mx-auto shadow-2xl relative">
      {/* Command Header */}
      <header className="sticky top-0 z-30 rw-glass rw-safe-top border-b border-slate-200/70 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <BrandBadge />
          <div>
            <p className="font-display text-xs font-extrabold leading-tight">RocketWheel Rider</p>
            <p className="text-[10px] text-slate-500">{dash?.partner?.fullName || user.fullName}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {dash && (
            <button
              onClick={toggleOnline}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold transition ${
                dash.partner.isOnline ? 'bg-emerald-500 text-white shadow-sm' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Power className="w-3.5 h-3.5" /> {dash.partner.isOnline ? 'ONLINE' : 'OFFLINE'}
            </button>
          )}
          <button onClick={() => setDark(!dark)} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700">
            {dark ? <Sun className="w-4 h-4 text-rwOrange" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>
          <button onClick={() => { clearTokens(); setUser(null); }} className="p-2 rounded-xl bg-rose-50 text-rose-600"><LogOut className="w-4 h-4" /></button>
        </div>
      </header>

      {toast && (
        <div className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl text-xs font-bold text-white shadow-xl max-w-[90%] text-center pointer-events-none rw-fade-up ${toast.err ? 'bg-rwPink' : 'bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {tab === 'active' && dash && (
        <main className="p-4 space-y-4 rw-fade-up">
          {/* Telemetry Hero Strip */}
          <div className="rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#1B1BAE] to-[#2525D9] p-5 text-white shadow-rwFloat">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-rwOrange">Today's Earnings</p>
                <p className="font-display text-3xl font-extrabold mt-0.5 tabular-nums">{formatINR(dash.dailyEarnings)}</p>
              </div>
              <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full ${dash.partner.isOnline ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50' : 'bg-white/10 text-slate-300'}`}>
                {dash.partner.isOnline ? '● READY FOR RIDES' : 'OFF DUTY'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-white/15 text-center">
              <div><p className="text-[10px] text-white/65">This Week</p><p className="font-display font-extrabold text-sm tabular-nums">{formatINR(dash.weeklyEarnings)}</p></div>
              <div><p className="text-[10px] text-white/65">Total Trips</p><p className="font-display font-extrabold text-sm tabular-nums">{dash.partner.totalDeliveries}</p></div>
              <div><p className="text-[10px] text-white/65">Wallet</p><p className="font-display font-extrabold text-sm tabular-nums">{formatINR(dash.partner.availableBalance)}</p></div>
            </div>
          </div>

          {/* Incoming Offered Assignments */}
          {dash.offeredAssignments.map((a: any) => (
            <div key={a.id} className="rw-card p-4 border-2 border-rwOrange bg-amber-50/60 dark:bg-amber-950/30 space-y-3 rw-pulse-ring">
              <div className="flex justify-between items-center">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-800 dark:text-amber-300"><Bell className="w-4 h-4" /> New Ride Offer</span>
                <span className="font-display font-extrabold text-emerald-700 dark:text-emerald-400 text-base tabular-nums">+{formatINR(a.earningAmount)}</span>
              </div>
              <div className="text-xs space-y-1.5 bg-white dark:bg-slate-900 rounded-xl p-3">
                <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-rwBlue shrink-0" /> <span><b>Pickup:</b> {a.vendorOrder.vendor.shopName}</span></p>
                <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-rwPink shrink-0" /> <span><b>Drop:</b> {a.vendorOrder.order.deliveryAddress?.addressLine1}, {a.vendorOrder.order.deliveryAddress?.city}</span></p>
                <p className="text-slate-500 text-[11px]">{a.distanceKm} km • {a.vendorOrder.order.paymentMethod}</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button onClick={() => respondOffer(a.id, 'REJECT')} className="rw-btn-pink py-2.5 text-xs">Decline</button>
                <button onClick={() => respondOffer(a.id, 'ACCEPT')} className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1">Accept Ride <ArrowRight className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}

          {/* Active Deliveries */}
          <h2 className="font-display font-extrabold text-base">Active Deliveries ({dash.activeAssignments.length})</h2>
          {dash.activeAssignments.length === 0 ? (
            <div className="rw-card p-10 text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-slate-800 text-rwBlue flex items-center justify-center mx-auto"><Bike className="w-7 h-7" /></div>
              <p className="font-display font-bold text-sm">No active deliveries right now</p>
              <p className="text-xs text-slate-500">Stay ONLINE to receive auto-assigned pickups nearby.</p>
            </div>
          ) : dash.activeAssignments.map((a: any) => {
            const vo = a.vendorOrder;
            const shopLat = vo.vendor.location?.latitude || 9.967;
            const shopLng = vo.vendor.location?.longitude || 76.286;
            const dropLat = vo.order.deliveryAddress?.latitude || 9.961;
            const dropLng = vo.order.deliveryAddress?.longitude || 76.290;
            return (
              <div key={a.id} className="rw-card p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="font-mono text-xs font-extrabold text-rwBlue dark:text-indigo-300">{vo.subOrderNumber}</span>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-100 text-rwBlue dark:bg-rwBlue/30 dark:text-indigo-200">{a.status}</span>
                </div>
                <div className="text-xs space-y-1.5">
                  <p className="font-semibold flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-rwBlue shrink-0" /> Pickup: {vo.vendor.shopName}</p>
                  <p className="font-semibold flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-rwPink shrink-0" /> Drop: {vo.order.customer?.user?.fullName} — {vo.order.deliveryAddress?.addressLine1}</p>
                  <p className="text-slate-500 flex items-center gap-1.5"><Phone className="w-3 h-3" /> <a href={`tel:${vo.order.customer?.user?.phone}`} className="underline">{vo.order.customer?.user?.phone}</a></p>
                </div>
                <LeafletMap
                  latitude={a.status === 'ACCEPTED' ? shopLat : dropLat}
                  longitude={a.status === 'ACCEPTED' ? shopLng : dropLng}
                  height="185px"
                  markers={[
                    { lat: shopLat, lng: shopLng, label: `Shop: ${vo.vendor.shopName}` },
                    { lat: dropLat, lng: dropLng, label: 'Customer Drop' },
                  ]}
                />
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${a.status === 'ACCEPTED' ? `${shopLat},${shopLng}` : `${dropLat},${dropLng}`}`}
                    target="_blank" rel="noreferrer"
                    className="rw-btn-ghost py-2 text-xs"
                  >
                    <Navigation className="w-3.5 h-3.5 text-rwBlue" /> Navigate
                  </a>
                  <button onClick={() => pingLiveGps(a.id)} className="rw-btn-ghost py-2 text-xs"><LocateFixed className="w-3.5 h-3.5 text-rwPink" /> Send GPS Ping</button>
                </div>
                {a.status === 'ACCEPTED' && (
                  <button onClick={() => confirmPickup(a.id)} className="rw-btn-primary w-full py-3 text-xs">Confirm Pickup from Shop</button>
                )}
                {a.status === 'PICKED_UP' && (
                  <div className="flex gap-2">
                    <input
                      className="rw-input py-2.5 text-xs font-mono tracking-[0.25em] text-center font-bold"
                      placeholder="OTP"
                      maxLength={6}
                      value={otpInputs[a.id] || ''}
                      onChange={(e) => setOtpInputs({ ...otpInputs, [a.id]: e.target.value })}
                    />
                    <button onClick={() => completeDelivery(a.id)} className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" /> Verify & Deliver
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </main>
      )}

      {tab === 'earnings' && dash && (
        <main className="p-4 space-y-4 rw-fade-up">
          <h2 className="font-display font-extrabold text-xl">Earnings & Cash</h2>
          <div className="rounded-3xl bg-gradient-to-br from-[#0F172A] to-[#2525D9] p-6 text-white space-y-1.5 shadow-rwFloat">
            <p className="text-[11px] uppercase tracking-wider text-rwOrange font-bold">Total Lifetime Earnings</p>
            <p className="font-display text-4xl font-extrabold tabular-nums">{formatINR(dash.partner.totalEarnings)}</p>
            <p className="text-xs text-white/80">Available Balance: {formatINR(dash.partner.availableBalance)}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rw-card p-4"><p className="text-xs text-slate-500">Today</p><p className="font-display text-2xl font-extrabold text-rwBlue mt-1 tabular-nums">{formatINR(dash.dailyEarnings)}</p></div>
            <div className="rw-card p-4"><p className="text-xs text-slate-500">This Week</p><p className="font-display text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">{formatINR(dash.weeklyEarnings)}</p></div>
          </div>
          <div className="rw-card p-4 text-xs space-y-1.5">
            <p className="font-display font-bold text-sm">Fleet Profile</p>
            <p className="text-slate-600 dark:text-slate-300"><b>Vehicle:</b> {dash.partner.vehicleType} • {dash.partner.vehicleRegistration || 'Verified'}</p>
            <p className="text-slate-600 dark:text-slate-300"><b>Status:</b> {dash.partner.status}</p>
          </div>
        </main>
      )}

      {tab === 'history' && dash && (
        <main className="p-4 space-y-3 rw-fade-up">
          <h2 className="font-display font-extrabold text-xl">Delivery History ({dash.completedAssignments.length})</h2>
          {dash.completedAssignments.length === 0 ? (
            <div className="rw-card p-10 text-center text-xs text-slate-500">No completed deliveries yet.</div>
          ) : dash.completedAssignments.map((a: any) => (
            <div key={a.id} className="rw-card p-3.5 flex justify-between items-center text-xs">
              <div>
                <p className="font-mono font-bold text-rwBlue dark:text-indigo-300">{a.vendorOrder.subOrderNumber}</p>
                <p className="text-slate-500 flex items-center gap-1 mt-0.5"><Clock className="w-3 h-3" /> {a.vendorOrder.vendor.shopName}</p>
              </div>
              <span className="font-display font-extrabold text-sm text-emerald-600 tabular-nums">+{formatINR(a.earningAmount)}</span>
            </div>
          ))}
        </main>
      )}

      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg rw-glass rw-safe-bottom border-t border-slate-200/70 dark:border-slate-800 flex justify-around py-2 z-30">
        {[
          { id: 'active', label: 'Deliveries', icon: Bike },
          { id: 'earnings', label: 'Earnings', icon: Wallet },
          { id: 'history', label: 'History', icon: CheckCircle2 },
        ].map((n) => {
          const Icon = n.icon;
          const active = tab === n.id;
          return (
            <button key={n.id} onClick={() => setTab(n.id as any)} className={`flex flex-col items-center gap-0.5 text-[10px] font-bold px-5 py-1.5 rounded-xl transition ${active ? 'text-rwBlue dark:text-white bg-indigo-50/90 dark:bg-rwBlue/30' : 'text-slate-500 dark:text-slate-400'}`}>
              <Icon className="w-5 h-5" /> {n.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

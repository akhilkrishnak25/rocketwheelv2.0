import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Bike, MapPin, Navigation, CheckCircle2, Wallet, LogOut, Bell, Power, Phone,
} from 'lucide-react';
import { API_URL, api, clearTokens, formatINR, getToken, setTokens } from './lib/api';
import { playRocketWheelOrderChime } from './lib/sound';
import { LeafletMap } from '../../admin-web/src/components/LeafletMap';

function Logo() {
  return (
    <div className="inline-flex items-center rounded-xl bg-white px-2.5 py-1 border border-slate-100 shadow-sm">
      <img src="/brand/rocketwheel-logo.jpg" alt="RocketWheel" className="h-9 w-auto object-contain" />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);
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
    try {
      await api('/delivery/me/online', { method: 'PATCH', body: JSON.stringify({ isOnline: !dash.partner.isOnline, latitude: 9.9645, longitude: 76.2890 }) });
      notify(`You are now ${!dash.partner.isOnline ? 'ONLINE' : 'OFFLINE'}`);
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
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 via-white to-indigo-50 p-4">
        <form onSubmit={login} className="w-full max-w-md rw-card p-8 space-y-5 shadow-xl">
          <div className="text-center space-y-2">
            <div className="flex justify-center"><Logo /></div>
            <h1 className="text-2xl font-bold">Delivery Partner App</h1>
            <p className="text-sm text-slate-500">Accept rides, track live routes & earn instantly</p>
          </div>
          {loginErr && <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">{loginErr}</div>}
          <input className="rw-input" required placeholder="Email" value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
          <input className="rw-input" required type="password" placeholder="Password" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
          <button type="submit" className="rw-btn-primary w-full py-3">Sign In as Rider</button>
          <p className="text-xs bg-slate-50 p-3 rounded-xl text-slate-600">Demo: <code>rider@rocketwheel.in</code> / <code>Delivery@123</code></p>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB] pb-24 max-w-lg mx-auto shadow-xl relative">
      <header className="sticky top-0 z-30 bg-white border-b px-4 py-3 flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          {dash && (
            <button onClick={toggleOnline} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold ${dash.partner.isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
              <Power className="w-3.5 h-3.5" /> {dash.partner.isOnline ? 'ONLINE' : 'OFFLINE'}
            </button>
          )}
          <button onClick={() => { clearTokens(); setUser(null); }} className="p-2 text-rose-600"><LogOut className="w-4 h-4" /></button>
        </div>
      </header>

      {toast && (
        <div className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold text-white shadow-lg ${toast.err ? 'bg-rwPink' : 'bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {tab === 'active' && dash && (
        <main className="p-4 space-y-4">
          {/* Quick Earnings Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rw-card p-3 text-center"><p className="text-[10px] text-slate-500 uppercase">Today</p><p className="font-bold text-base text-rwBlue">{formatINR(dash.dailyEarnings)}</p></div>
            <div className="rw-card p-3 text-center"><p className="text-[10px] text-slate-500 uppercase">This Week</p><p className="font-bold text-base text-emerald-600">{formatINR(dash.weeklyEarnings)}</p></div>
            <div className="rw-card p-3 text-center"><p className="text-[10px] text-slate-500 uppercase">Trips</p><p className="font-bold text-base">{dash.partner.totalDeliveries}</p></div>
          </div>

          {/* Incoming Offered Assignments */}
          {dash.offeredAssignments.map((a: any) => (
            <div key={a.id} className="rw-card p-4 border-2 border-rwOrange bg-amber-50/40 space-y-3">
              <div className="flex justify-between items-center">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800"><Bell className="w-4 h-4" /> New Assignment Offer</span>
                <span className="font-bold text-emerald-700 text-sm">Earn {formatINR(a.earningAmount)}</span>
              </div>
              <div className="text-xs space-y-1">
                <p><b>Pickup:</b> {a.vendorOrder.vendor.shopName} ({a.vendorOrder.vendor.location?.address})</p>
                <p><b>Drop:</b> {a.vendorOrder.order.deliveryAddress?.addressLine1}, {a.vendorOrder.order.deliveryAddress?.city}</p>
                <p className="text-slate-500">{a.distanceKm} km · {a.vendorOrder.order.paymentMethod}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => respondOffer(a.id, 'REJECT')} className="rw-btn-pink py-2 text-xs">Reject</button>
                <button onClick={() => respondOffer(a.id, 'ACCEPT')} className="rw-btn-primary py-2 text-xs bg-emerald-600">Accept Ride</button>
              </div>
            </div>
          ))}

          {/* Active Deliveries */}
          <h2 className="font-bold text-base">Active Deliveries ({dash.activeAssignments.length})</h2>
          {dash.activeAssignments.length === 0 ? (
            <div className="rw-card p-10 text-center text-sm text-slate-500 space-y-2">
              <Bike className="w-10 h-10 mx-auto text-slate-300" />
              <p>No active deliveries. Stay ONLINE to receive auto-assigned pickups!</p>
            </div>
          ) : dash.activeAssignments.map((a: any) => {
            const vo = a.vendorOrder;
            const shopLat = vo.vendor.location?.latitude || 9.967;
            const shopLng = vo.vendor.location?.longitude || 76.286;
            const dropLat = vo.order.deliveryAddress?.latitude || 9.961;
            const dropLng = vo.order.deliveryAddress?.longitude || 76.290;
            return (
              <div key={a.id} className="rw-card p-4 space-y-3">
                <div className="flex justify-between">
                  <span className="font-mono text-xs font-bold text-rwBlue">{vo.subOrderNumber}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-rwBlue">{a.status}</span>
                </div>
                <div className="text-xs space-y-1">
                  <p className="font-semibold"><MapPin className="w-3.5 h-3.5 inline text-rwBlue" /> Pickup: {vo.vendor.shopName}</p>
                  <p className="font-semibold"><MapPin className="w-3.5 h-3.5 inline text-rwPink" /> Drop: {vo.order.customer?.user?.fullName} — {vo.order.deliveryAddress?.addressLine1}</p>
                  <p className="text-slate-500"><Phone className="w-3 h-3 inline" /> {vo.order.customer?.user?.phone}</p>
                </div>
                <LeafletMap
                  latitude={a.status === 'ACCEPTED' ? shopLat : dropLat}
                  longitude={a.status === 'ACCEPTED' ? shopLng : dropLng}
                  height="180px"
                  markers={[
                    { lat: shopLat, lng: shopLng, label: `Shop: ${vo.vendor.shopName}` },
                    { lat: dropLat, lng: dropLng, label: 'Customer Drop' },
                  ]}
                />
                <div className="flex gap-2">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${a.status === 'ACCEPTED' ? `${shopLat},${shopLng}` : `${dropLat},${dropLng}`}`}
                    target="_blank" rel="noreferrer"
                    className="rw-btn-ghost flex-1 py-2 text-xs"
                  >
                    <Navigation className="w-3.5 h-3.5" /> Navigate
                  </a>
                  <button onClick={() => pingLiveGps(a.id)} className="rw-btn-ghost flex-1 py-2 text-xs">Send GPS Ping</button>
                </div>
                {a.status === 'ACCEPTED' && (
                  <button onClick={() => confirmPickup(a.id)} className="rw-btn-primary w-full py-2.5 text-xs">Confirm Pickup from Shop</button>
                )}
                {a.status === 'PICKED_UP' && (
                  <div className="flex gap-2">
                    <input
                      className="rw-input py-2 text-xs font-mono tracking-widest"
                      placeholder="4-digit Customer OTP"
                      value={otpInputs[a.id] || ''}
                      onChange={(e) => setOtpInputs({ ...otpInputs, [a.id]: e.target.value })}
                    />
                    <button onClick={() => completeDelivery(a.id)} className="rw-btn-primary bg-emerald-600 px-4 py-2 text-xs shrink-0">Verify & Deliver</button>
                  </div>
                )}
              </div>
            );
          })}
        </main>
      )}

      {tab === 'earnings' && dash && (
        <main className="p-4 space-y-4">
          <h2 className="font-bold text-lg">Earnings Wallet</h2>
          <div className="rw-card p-6 bg-gradient-to-r from-rwBlue to-indigo-800 text-white space-y-1">
            <p className="text-xs uppercase opacity-80">Total Lifetime Earnings</p>
            <p className="text-3xl font-bold">{formatINR(dash.partner.totalEarnings)}</p>
            <p className="text-xs opacity-80">Available Balance: {formatINR(dash.partner.availableBalance)}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rw-card p-4"><p className="text-xs text-slate-500">Today</p><p className="text-xl font-bold">{formatINR(dash.dailyEarnings)}</p></div>
            <div className="rw-card p-4"><p className="text-xs text-slate-500">This Week</p><p className="text-xl font-bold">{formatINR(dash.weeklyEarnings)}</p></div>
          </div>
        </main>
      )}

      {tab === 'history' && dash && (
        <main className="p-4 space-y-3">
          <h2 className="font-bold text-lg">Completed Deliveries ({dash.completedAssignments.length})</h2>
          {dash.completedAssignments.map((a: any) => (
            <div key={a.id} className="rw-card p-3 flex justify-between items-center text-xs">
              <div><p className="font-bold">{a.vendorOrder.subOrderNumber}</p><p className="text-slate-500">{a.vendorOrder.vendor.shopName}</p></div>
              <span className="font-bold text-emerald-600">+{formatINR(a.earningAmount)}</span>
            </div>
          ))}
        </main>
      )}

      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg bg-white border-t flex justify-around py-2 z-30">
        {[
          { id: 'active', label: 'Deliveries', icon: Bike },
          { id: 'earnings', label: 'Earnings', icon: Wallet },
          { id: 'history', label: 'History', icon: CheckCircle2 },
        ].map((n) => {
          const Icon = n.icon;
          return (
            <button key={n.id} onClick={() => setTab(n.id as any)} className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold px-4 py-1 ${tab === n.id ? 'text-rwBlue' : 'text-slate-500'}`}>
              <Icon className="w-5 h-5" /> {n.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

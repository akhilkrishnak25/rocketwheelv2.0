import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Home, Wallet, Package, BarChart3, User, Bell, Power, IndianRupee,
  CheckCircle2, Truck, ClipboardList, AlertTriangle, Navigation, MapPin,
  ChevronRight, Phone,
} from 'lucide-react';
import { API_URL, api, clearTokens, formatINR, getToken, setTokens } from './lib/api';
import { playRocketWheelOrderChime } from './lib/sound';
import { CashManagementView } from './components/CashManagementView';
import { OrdersTab, OrdersLogView, OrderDetailModal, ReportsTab } from './components/OrdersAndReports';
import { EarningsTab, ProfileTab, NotificationsSheet } from './components/EarningsAndProfile';

function Logo() {
  return (
    <div className="inline-flex items-center rounded-xl bg-white px-2 py-1 border border-slate-100 shadow-sm">
      <img src="/brand/rocketwheel-logo.jpg" alt="RocketWheel" className="h-8 w-auto object-contain" />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [checking, setChecking] = useState(true);
  const [tab, setTab] = useState<'home' | 'earnings' | 'activity' | 'reports' | 'profile'>('home');
  const [overlay, setOverlay] = useState<null | 'cash' | 'deposit' | 'log'>(null);
  const [showNotifs, setShowNotifs] = useState(false);
  const [dash, setDash] = useState<any>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [detailOrder, setDetailOrder] = useState<any>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [loginForm, setLoginForm] = useState({ identifier: 'rider@rocketwheel.in', password: '' });
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const socketRef = useRef<any>(null);

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3500);
  };

  async function loadDash() {
    try {
      const [me, d] = await Promise.all([api('/auth/me'), api('/delivery/me/dashboard')]);
      setUser(me);
      setDash(d);
    } catch {
      clearTokens();
      setUser(null);
      setDash(null);
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    if (getToken()) loadDash();
    else setChecking(false);
  }, []);

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, { auth: { token: getToken() } });
    socketRef.current = socket;
    socket.on('delivery:assignment_offer', () => {
      playRocketWheelOrderChime(true);
      notify('New Delivery Order Request!');
      loadDash();
      setRefreshKey((k) => k + 1);
    });
    socket.on('delivery:cash_updated', (ev: any) => {
      notify(ev?.status === 'APPROVED' ? 'Cash deposit approved!' : ev?.status === 'REJECTED' ? 'Cash deposit rejected — check remarks.' : 'Cash balance updated!', ev?.status === 'REJECTED');
      loadDash();
      setRefreshKey((k) => k + 1);
    });
    return () => { socket.disconnect(); };
  }, [user?.id]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    setLoggingIn(true);
    try {
      const res = await api('/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
      if (res.user.role !== 'DELIVERY_PARTNER') {
        setLoginErr('Please sign in with a Delivery Partner account.');
        return;
      }
      setTokens(res.accessToken, res.refreshToken);
      await loadDash();
    } catch (err: any) {
      setLoginErr(err.message);
    } finally {
      setLoggingIn(false);
    }
  }

  async function toggleOnline() {
    if (!dash?.partner) return;
    try {
      await api('/delivery/me/online', {
        method: 'PATCH',
        body: JSON.stringify({ isOnline: !dash.partner.isOnline, latitude: 9.9645, longitude: 76.289 }),
      });
      notify(`You are now ${!dash.partner.isOnline ? 'ONLINE' : 'OFFLINE'}`);
      loadDash();
    } catch (e: any) {
      notify(e.message, true);
    }
  }

  async function respondOffer(id: string, action: 'ACCEPT' | 'REJECT') {
    try {
      await api(`/delivery/assignments/${id}/respond`, { method: 'POST', body: JSON.stringify({ action }) });
      notify(action === 'ACCEPT' ? 'Order accepted! Head to vendor.' : 'Order declined — reassigned.');
      loadDash();
      setRefreshKey((k) => k + 1);
    } catch (e: any) {
      notify(e.message, true);
    }
  }

  async function confirmPickup(id: string) {
    try {
      await api(`/delivery/assignments/${id}/pickup`, { method: 'POST' });
      notify('Pickup confirmed! Navigate to customer.');
      loadDash();
      setRefreshKey((k) => k + 1);
    } catch (e: any) {
      notify(e.message, true);
    }
  }

  async function completeDelivery(id: string, otp: string) {
    if (!otp.trim()) return notify('Enter customer 4-digit delivery OTP.', true);
    try {
      const res = await api(`/delivery/assignments/${id}/complete`, { method: 'POST', body: JSON.stringify({ otp: otp.trim() }) });
      notify(
        res.codCollected > 0
          ? `Delivered! Earned ${formatINR(res.earningAdded)} · COD collected ${formatINR(res.codCollected)}`
          : `Delivered! Earned ${formatINR(res.earningAdded)}`
      );
      loadDash();
      setRefreshKey((k) => k + 1);
    } catch (e: any) {
      notify(e.message, true);
    }
  }

  function pingLiveGps(assignmentId: string) {
    const send = (lat: number, lng: number) => {
      socketRef.current?.emit('delivery:location', { assignmentId, latitude: lat, longitude: lng });
      api('/delivery/me/location', { method: 'POST', body: JSON.stringify({ assignmentId, latitude: lat, longitude: lng }) }).catch(() => {});
      notify(`GPS updated (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    };
    navigator.geolocation?.getCurrentPosition(
      (p) => send(p.coords.latitude, p.coords.longitude),
      () => send(9.963 + Math.random() * 0.004, 76.289 + Math.random() * 0.004)
    );
  }

  function logout() {
    clearTokens();
    setUser(null);
    setDash(null);
    setOverlay(null);
    setTab('home');
  }

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F5F7FB]">
        <Logo />
        <p className="text-xs text-slate-500 animate-pulse">Loading RocketWheel Rider...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 via-white to-indigo-50 p-4">
        <form onSubmit={login} className="w-full max-w-md rw-card p-7 space-y-5 shadow-xl">
          <div className="text-center space-y-2">
            <div className="flex justify-center"><Logo /></div>
            <h1 className="text-2xl font-bold text-slate-900">Delivery Partner App</h1>
            <p className="text-xs text-slate-500">Manage orders, earnings, COD cash & deposits in one place</p>
          </div>
          {loginErr && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-700 font-medium">{loginErr}</div>
          )}
          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-bold uppercase text-slate-500">Email or Phone</label>
              <input className="rw-input mt-1" required placeholder="rider@rocketwheel.in" value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase text-slate-500">Password</label>
              <input className="rw-input mt-1" required type="password" placeholder="••••••••" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
            </div>
          </div>
          <button type="submit" disabled={loggingIn} className="rw-btn-primary w-full py-3">
            {loggingIn ? 'Signing in...' : 'Sign In as Delivery Partner'}
          </button>
          <p className="text-[11px] bg-slate-50 p-3 rounded-xl text-slate-600">
            Demo: <code>rider@rocketwheel.in</code> / <code>Delivery@123</code>
          </p>
        </form>
      </div>
    );
  }

  // Full-screen overlays (Cash Management, Deposit, Orders Log)
  if (overlay === 'cash' || overlay === 'deposit') {
    return (
      <>
        {toast && (
          <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl text-xs font-semibold text-white shadow-lg ${toast.err ? 'bg-rwPink' : 'bg-emerald-600'}`}>
            {toast.msg}
          </div>
        )}
        <CashManagementView
          onBack={() => { setOverlay(null); loadDash(); }}
          notify={notify}
          initialShowDeposit={overlay === 'deposit'}
          refreshKey={refreshKey}
        />
      </>
    );
  }

  if (overlay === 'log') {
    return (
      <>
        {toast && (
          <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl text-xs font-semibold text-white shadow-lg ${toast.err ? 'bg-rwPink' : 'bg-emerald-600'}`}>
            {toast.msg}
          </div>
        )}
        <OrdersLogView onBack={() => setOverlay(null)} notify={notify} />
      </>
    );
  }

  const s = dash?.summary;
  const activeOrder = dash?.activeAssignments?.[0];

  return (
    <div className="min-h-screen bg-[#F5F7FB] pb-24 max-w-lg mx-auto shadow-xl relative">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b px-4 py-3 flex items-center justify-between gap-2">
        <Logo />
        <div className="flex items-center gap-2">
          {dash?.partner && (
            <button
              onClick={toggleOnline}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition ${
                dash.partner.isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
              }`}
            >
              <Power className="w-3.5 h-3.5" /> {dash.partner.isOnline ? 'ONLINE' : 'OFFLINE'}
            </button>
          )}
          <button
            onClick={() => setShowNotifs(true)}
            className="relative p-2 rounded-xl bg-slate-100 text-slate-700"
          >
            <Bell className="w-4 h-4" />
            {(s?.unreadNotifications || 0) > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-rwPink text-white text-[9px] font-bold rounded-full px-1.5">
                {s.unreadNotifications}
              </span>
            )}
          </button>
        </div>
      </header>

      {toast && (
        <div className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold text-white shadow-lg max-w-xs text-center ${toast.err ? 'bg-rwPink' : 'bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {/* HOME TAB */}
      {tab === 'home' && dash && s && (
        <main className="p-4 space-y-4">
          {/* Greeting Strip */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">Welcome back,</p>
              <h1 className="font-bold text-lg text-slate-900">{dash.partner.fullName}</h1>
            </div>
            <span className="font-mono text-[10px] font-bold bg-indigo-50 text-rwBlue px-2.5 py-1 rounded-full">
              {dash.partner.employeeId}
            </span>
          </div>

          {/* 4 PRIMARY DASHBOARD SUMMARY CARDS */}
          <div className="grid grid-cols-2 gap-3">
            {/* A. Active Orders */}
            <button onClick={() => setTab('activity')} className="rw-card p-3.5 text-left hover:border-rwBlue/40 transition">
              <div className="flex items-center justify-between">
                <span className="p-2 rounded-xl bg-blue-50 text-rwBlue"><Truck className="w-4 h-4" /></span>
                <ChevronRight className="w-4 h-4 text-slate-300" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900 mt-2">{s.activeOrdersCount}</p>
              <p className="text-[11px] font-semibold text-slate-500">Active Orders</p>
            </button>

            {/* B. Get Orders */}
            <button onClick={() => setTab('activity')} className={`rw-card p-3.5 text-left transition ${s.getOrdersCount > 0 ? 'border-2 border-rwOrange bg-amber-50/40' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="p-2 rounded-xl bg-amber-100 text-amber-700"><Bell className="w-4 h-4" /></span>
                {s.getOrdersCount > 0 && <span className="text-[9px] font-bold bg-rwPink text-white px-1.5 py-0.5 rounded-full animate-pulse">NEW</span>}
              </div>
              <p className="text-2xl font-extrabold text-amber-700 mt-2">{s.getOrdersCount}</p>
              <p className="text-[11px] font-semibold text-slate-600">Get Orders</p>
            </button>

            {/* C. Total Orders Delivered */}
            <button onClick={() => setOverlay('log')} className="rw-card p-3.5 text-left hover:border-emerald-300 transition">
              <div className="flex items-center justify-between">
                <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="w-4 h-4" /></span>
                <ChevronRight className="w-4 h-4 text-slate-300" />
              </div>
              <p className="text-2xl font-extrabold text-emerald-600 mt-2">{s.totalDelivered}</p>
              <p className="text-[11px] font-semibold text-slate-500">Total Delivered</p>
            </button>

            {/* D. Pending Amount to Pay Company */}
            <button onClick={() => setOverlay('cash')} className={`rw-card p-3.5 text-left transition ${s.pendingAmountToPay > 0 ? 'border-2 border-orange-400 bg-orange-50/50' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="p-2 rounded-xl bg-orange-100 text-orange-600"><IndianRupee className="w-4 h-4" /></span>
                <ChevronRight className="w-4 h-4 text-orange-400" />
              </div>
              <p className={`text-xl font-extrabold mt-2 ${s.pendingAmountToPay > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                {formatINR(s.pendingAmountToPay)}
              </p>
              <p className="text-[11px] font-semibold text-slate-600 leading-tight">Pending to Pay Co.</p>
            </button>
          </div>

          {/* Today's Earnings + Quick Cash Deposit */}
          <div className="rounded-2xl bg-gradient-to-r from-rwBlue via-indigo-700 to-rwPink text-white p-4 shadow-md flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-wider font-semibold text-white/80">Today's Earnings</p>
              <p className="text-2xl font-extrabold">{formatINR(s.todayEarnings)}</p>
              <p className="text-[11px] text-white/85">COD Collected Today: <b>{formatINR(s.todayCashCollected)}</b></p>
            </div>
            <button
              onClick={() => setOverlay('deposit')}
              className="shrink-0 bg-white text-rwBlue px-3.5 py-2.5 rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5"
            >
              <IndianRupee className="w-3.5 h-3.5" /> Deposit Cash
            </button>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button onClick={() => setOverlay('cash')} className="rw-card p-3 flex items-center gap-2.5 text-left hover:bg-slate-50">
              <div className="p-2 rounded-xl bg-orange-50 text-orange-600"><Wallet className="w-4 h-4" /></div>
              <div>
                <p className="text-xs font-bold text-slate-900">Cash Management</p>
                <p className="text-[10px] text-slate-500">Collected {formatINR(s.totalCashCollected)}</p>
              </div>
            </button>
            <button onClick={() => setOverlay('log')} className="rw-card p-3 flex items-center gap-2.5 text-left hover:bg-slate-50">
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600"><ClipboardList className="w-4 h-4" /></div>
              <div>
                <p className="text-xs font-bold text-slate-900">Orders Log</p>
                <p className="text-[10px] text-slate-500">{s.totalDelivered} completed</p>
              </div>
            </button>
          </div>

          {s.pendingVerificationAmount > 0 && (
            <button onClick={() => setOverlay('cash')} className="w-full text-left rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span><b>{formatINR(s.pendingVerificationAmount)}</b> deposit awaiting Super Admin verification.</span>
            </button>
          )}

          {/* New Delivery Requests (Get Orders) */}
          {dash.offeredAssignments?.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-rwPink" /> New Order Requests ({dash.offeredAssignments.length})
              </h2>
              {dash.offeredAssignments.map((a: any) => (
                <div key={a.id} className="rw-card p-4 border-2 border-rwOrange bg-amber-50/40 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <span className="font-mono text-xs font-bold text-rwBlue">{a.vendorOrder.subOrderNumber}</span>
                    <span className="font-bold text-emerald-700 text-sm">Earn {formatINR(a.earningAmount)}</span>
                  </div>
                  <div className="text-xs space-y-1 text-slate-700">
                    <p><MapPin className="w-3.5 h-3.5 inline text-rwBlue mr-1" /><b>Pickup:</b> {a.vendorOrder.vendor.shopName} ({a.vendorOrder.vendor.location?.address})</p>
                    <p><MapPin className="w-3.5 h-3.5 inline text-rwPink mr-1" /><b>Drop:</b> {a.vendorOrder.order.deliveryAddress?.addressLine1}, {a.vendorOrder.order.deliveryAddress?.city}</p>
                    <p className="text-[11px] text-slate-500">{a.distanceKm} km · {a.vendorOrder.order.paymentMethod} · {formatINR(a.vendorOrder.totalAmount)}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => respondOffer(a.id, 'REJECT')} className="rw-btn-pink py-2 text-xs">Reject</button>
                    <button onClick={() => respondOffer(a.id, 'ACCEPT')} className="rw-btn-primary bg-emerald-600 py-2 text-xs">Accept Order</button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Current Active Delivery Highlight */}
          {activeOrder && (
            <section className="space-y-2">
              <h2 className="font-bold text-sm text-slate-900">Current Active Delivery</h2>
              <div className="rw-card p-4 border-l-4 border-rwBlue space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-mono text-xs font-bold text-rwBlue">{activeOrder.vendorOrder.subOrderNumber}</p>
                    <p className="font-bold text-sm">{activeOrder.vendorOrder.vendor.shopName}</p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-rwBlue">
                    {activeOrder.status === 'ACCEPTED' ? 'PICKUP PENDING' : 'OUT FOR DELIVERY'}
                  </span>
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <p><b>Customer:</b> {activeOrder.vendorOrder.order.customer?.user?.fullName}</p>
                  <p><b>Drop:</b> {activeOrder.vendorOrder.order.deliveryAddress?.addressLine1}</p>
                  <p className="flex items-center gap-1"><Phone className="w-3 h-3" /> {activeOrder.vendorOrder.order.customer?.user?.phone}</p>
                </div>
                <div className="flex gap-2">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${
                      activeOrder.status === 'ACCEPTED'
                        ? `${activeOrder.vendorOrder.vendor.location?.latitude},${activeOrder.vendorOrder.vendor.location?.longitude}`
                        : `${activeOrder.vendorOrder.order.deliveryAddress?.latitude},${activeOrder.vendorOrder.order.deliveryAddress?.longitude}`
                    }`}
                    target="_blank" rel="noreferrer"
                    className="rw-btn-ghost flex-1 py-2 text-xs"
                  >
                    <Navigation className="w-3.5 h-3.5" /> Navigate
                  </a>
                  <button onClick={() => pingLiveGps(activeOrder.id)} className="rw-btn-ghost flex-1 py-2 text-xs">Send GPS</button>
                </div>
                {activeOrder.status === 'ACCEPTED' ? (
                  <button onClick={() => confirmPickup(activeOrder.id)} className="rw-btn-primary w-full py-2.5 text-xs">Confirm Pickup</button>
                ) : (
                  <div className="flex gap-2">
                    <input
                      className="rw-input py-2 text-xs font-mono tracking-widest"
                      placeholder="4-digit OTP"
                      value={otpInputs[activeOrder.id] || ''}
                      onChange={(e) => setOtpInputs({ ...otpInputs, [activeOrder.id]: e.target.value })}
                    />
                    <button onClick={() => completeDelivery(activeOrder.id, otpInputs[activeOrder.id] || '')} className="rw-btn-primary bg-emerald-600 px-4 py-2 text-xs shrink-0">
                      Deliver
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Recent Completed Deliveries */}
          <section className="space-y-2">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-sm text-slate-900">Recent Completed Deliveries</h2>
              <button onClick={() => setOverlay('log')} className="text-xs font-bold text-rwBlue">View All</button>
            </div>
            {dash.completedAssignments?.length === 0 ? (
              <div className="rw-card p-6 text-center text-xs text-slate-500">No completed deliveries yet. Stay ONLINE to receive orders!</div>
            ) : (
              dash.completedAssignments.slice(0, 5).map((a: any) => (
                <button key={a.id} onClick={() => setDetailOrder(a)} className="w-full rw-card p-3 flex justify-between items-center text-left text-xs">
                  <div>
                    <p className="font-mono font-bold text-rwBlue">{a.vendorOrder.subOrderNumber}</p>
                    <p className="text-slate-600">{a.vendorOrder.vendor.shopName} · {a.vendorOrder.order.paymentMethod}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-emerald-600">+{formatINR(a.earningAmount)}</p>
                    <p className="text-[10px] text-slate-400">{a.deliveredAt ? new Date(a.deliveredAt).toLocaleDateString() : ''}</p>
                  </div>
                </button>
              ))
            )}
          </section>
        </main>
      )}

      {/* EARNINGS TAB */}
      {tab === 'earnings' && <EarningsTab notify={notify} />}

      {/* ORDER ACTIVITY TAB */}
      {tab === 'activity' && (
        <OrdersTab
          notify={notify}
          onRespondOffer={respondOffer}
          onPickup={confirmPickup}
          onComplete={completeDelivery}
          onPingGps={pingLiveGps}
          onOpenLog={() => setOverlay('log')}
          refreshKey={refreshKey}
        />
      )}

      {/* REPORTS TAB */}
      {tab === 'reports' && <ReportsTab notify={notify} />}

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <ProfileTab
          notify={notify}
          onLogout={logout}
          onOpenCash={() => setOverlay('cash')}
        />
      )}

      {/* 5-OPTION BOTTOM NAVIGATION */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg bg-white border-t border-slate-200 flex justify-around py-2 z-30 shadow-[0_-2px_10px_rgba(0,0,0,0.04)]">
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'earnings', label: 'Earnings', icon: Wallet },
          { id: 'activity', label: 'Activity', icon: Package, badge: s?.getOrdersCount || 0 },
          { id: 'reports', label: 'Reports', icon: BarChart3 },
          { id: 'profile', label: 'Profile', icon: User },
        ].map((n) => {
          const Icon = n.icon;
          const active = tab === n.id;
          return (
            <button
              key={n.id}
              onClick={() => setTab(n.id as any)}
              className={`relative flex flex-col items-center gap-0.5 text-[10px] font-bold px-2.5 py-1 transition ${
                active ? 'text-rwBlue' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              {n.label}
              {n.badge ? (
                <span className="absolute -top-0.5 right-0.5 bg-rwPink text-white text-[9px] font-bold rounded-full px-1.5">
                  {n.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {showNotifs && (
        <NotificationsSheet
          onClose={() => setShowNotifs(false)}
          onChanged={loadDash}
        />
      )}
      {detailOrder && <OrderDetailModal assignment={detailOrder} onClose={() => setDetailOrder(null)} />}
    </div>
  );
}

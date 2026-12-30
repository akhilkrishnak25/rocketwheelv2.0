import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Home, ShoppingBag, Package, Boxes, Wallet, BarChart3, Megaphone, User,
  Volume2, Bell, Check, X, Moon, Sun, Globe,
} from 'lucide-react';
import { API_URL, api, clearTokens, formatINR, getToken, setTokens } from './lib/api';
import { playRocketWheelOrderChime } from './lib/sound';
import { Lang, TRANSLATIONS } from './lib/i18n';
import { HomeTab, OrdersTab } from './pages/HomeAndOrders';
import { ProductsTab, InventoryTab } from './pages/ProductsAndInventory';
import { EarningsTab, AnalyticsTab, MarketingTab } from './pages/FinanceAnalyticsMarketing';
import { AccountTab } from './pages/AccountTools';

type TabId = 'home' | 'orders' | 'products' | 'inventory' | 'earnings' | 'analytics' | 'marketing' | 'account';

function Logo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const cls = size === 'lg' ? 'h-16 w-16 rounded-2xl' : 'h-9 w-9 rounded-xl';
  return (
    <div className={`${cls} bg-[#2525D9] overflow-hidden shadow-rwFloat shrink-0 flex items-center justify-center ring-1 ring-white/20`}>
      <img src="/brand/rocketwheel-logo-blue.jpg" alt="RocketWheel" className="w-full h-full object-contain select-none" draggable={false} />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [tab, setTab] = useState<TabId>('home');
  const [lang, setLang] = useState<Lang>('en');
  const [dark, setDark] = useState(() => localStorage.getItem('rw_vendor_theme') === 'dark');
  const [overview, setOverview] = useState<any>(null);
  const [vendor, setVendor] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [incomingOrder, setIncomingOrder] = useState<any>(null);
  const [modOrder, setModOrder] = useState<any>(null);
  const [modNote, setModNote] = useState('');
  const [modDraft, setModDraft] = useState<Record<string, any>>({});
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loginForm, setLoginForm] = useState({ identifier: 'freshmart@rocketwheel.in', password: '' });
  const [regForm, setRegForm] = useState({ fullName: '', email: '', phone: '', password: '', shopName: '', shopCategoryId: '', city: 'Kochi', state: 'Kerala', postalCode: '682016', address: '' });
  const [loginErr, setLoginErr] = useState('');
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const alertTimer = useRef<any>(null);

  const t = TRANSLATIONS[lang];

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('rw_vendor_theme', dark ? 'dark' : 'light');
  }, [dark]);

  async function loadAll() {
    try {
      const [me, v, ov, o, p, c] = await Promise.all([
        api('/auth/me'),
        api('/vendors/me'),
        api('/vendor-hub/overview'),
        api('/orders/vendor'),
        api('/products'),
        api('/categories'),
      ]);
      setUser(me);
      setVendor(v);
      setOverview(ov);
      setOrders(o);
      setProducts(p);
      setCategories(c);
      if (v.preferredLanguage === 'te' || v.preferredLanguage === 'en') setLang(v.preferredLanguage);

      const unack = o.find((x: any) => x.status === 'VENDOR_NOTIFIED' && !x.vendorAckAt);
      if (unack && !incomingOrder) {
        setIncomingOrder({
          vendorOrderId: unack.id,
          subOrderNumber: unack.subOrderNumber,
          customerName: unack.order?.customer?.user?.fullName,
          totalAmount: unack.totalAmount,
          items: unack.items,
          deliveryAddressSummary: `${unack.order?.deliveryAddress?.addressLine1 || ''}, ${unack.order?.deliveryAddress?.city || ''}`,
        });
      }
    } catch {
      clearTokens();
      setUser(null);
    }
  }

  useEffect(() => {
    api('/categories').then(setCategories).catch(() => {});
    if (getToken()) loadAll();
  }, []);

  // Repeat RocketWheel custom alert sound until acknowledged!
  useEffect(() => {
    if (incomingOrder) {
      playRocketWheelOrderChime(true);
      alertTimer.current = setInterval(() => playRocketWheelOrderChime(true), 4000);
    } else if (alertTimer.current) {
      clearInterval(alertTimer.current);
      alertTimer.current = null;
    }
    return () => { if (alertTimer.current) clearInterval(alertTimer.current); };
  }, [incomingOrder?.vendorOrderId]);

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, { auth: { token: getToken() } });
    socket.on('vendor:incoming_order', (data: any) => { setIncomingOrder(data); loadAll(); });
    socket.on('vendor:order_acknowledged', () => { setIncomingOrder(null); loadAll(); });
    socket.on('order:modification_responded', () => { notify('Customer responded to modification!'); loadAll(); });
    socket.on('order:status_updated', () => loadAll());
    return () => { socket.disconnect(); };
  }, [user?.id]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    try {
      const res = await api('/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
      if (res.user.role !== 'VENDOR') { setLoginErr('Sign in with a Vendor Partner account.'); return; }
      setTokens(res.accessToken, res.refreshToken);
      await loadAll();
    } catch (err: any) { setLoginErr(err.message); }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    try {
      const reg = await api('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName: regForm.fullName, email: regForm.email, phone: regForm.phone, password: regForm.password, role: 'VENDOR' }),
      });
      setTokens(reg.accessToken, reg.refreshToken);
      await api('/vendors/register', {
        method: 'POST',
        body: JSON.stringify({
          shopName: regForm.shopName,
          ownerName: regForm.fullName,
          mobile: regForm.phone,
          email: regForm.email,
          shopCategoryId: regForm.shopCategoryId || null,
          address: regForm.address,
          state: regForm.state,
          district: regForm.city,
          city: regForm.city,
          postalCode: regForm.postalCode,
          latitude: 9.9612,
          longitude: 76.2905,
          isPinConfirmed: true,
        }),
      });
      notify('Application submitted! Pending admin verification.');
      await loadAll();
    } catch (err: any) { setLoginErr(err.message); }
  }

  async function respondIncoming(action: 'ACCEPT' | 'REJECT') {
    if (!incomingOrder) return;
    try {
      await api(`/orders/vendor-orders/${incomingOrder.vendorOrderId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action, reason: action === 'REJECT' ? 'Temporarily out of stock' : null }),
      });
      setIncomingOrder(null);
      notify(action === 'ACCEPT' ? 'Order accepted!' : 'Order rejected.');
      loadAll();
    } catch (e: any) { notify(e.message, true); }
  }

  async function toggleOpen() {
    const next = !vendor.isOpen;
    await api('/vendor-hub/preferences', { method: 'PATCH', body: JSON.stringify({ isOpen: next, emergencyClosed: false }) });
    notify(next ? 'Shop is now OPEN!' : 'Shop is now CLOSED.');
    loadAll();
  }

  async function toggleRush() {
    const next = !vendor.rushHourMode;
    await api('/vendor-hub/preferences', { method: 'PATCH', body: JSON.stringify({ rushHourMode: next }) });
    notify(next ? 'Rush hour mode enabled.' : 'Rush hour mode disabled.');
    loadAll();
  }

  async function switchLang(next: Lang) {
    setLang(next);
    if (vendor) {
      await api('/vendor-hub/preferences', { method: 'PATCH', body: JSON.stringify({ preferredLanguage: next }) }).catch(() => {});
    }
  }

  async function submitMod() {
    if (!modOrder) return;
    const items = Object.entries(modDraft).map(([orderItemId, d]: [string, any]) => ({
      orderItemId,
      type: d.type,
      replacementProductName: d.replacementProductName || undefined,
      replacementVariantName: d.replacementVariantName || undefined,
      replacementPrice: d.replacementPrice ? Number(d.replacementPrice) : undefined,
      replacementQuantity: d.replacementQuantity ? Number(d.replacementQuantity) : undefined,
      reason: d.type === 'REMOVE_ITEM' ? 'Out of stock' : 'Suggested replacement',
    }));
    if (items.length === 0) return notify('Select at least one item to modify.', true);
    try {
      await api(`/orders/vendor-orders/${modOrder.id}/modifications`, { method: 'POST', body: JSON.stringify({ vendorNote: modNote, items }) });
      setModOrder(null);
      notify('Modification proposal sent to customer!');
      loadAll();
    } catch (e: any) { notify(e.message, true); }
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] dark:bg-slate-950 p-4">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-7 space-y-5 shadow-sm rw-fade-up">
          <div className="text-center space-y-2.5">
            <div className="flex justify-center"><Logo size="lg" /></div>
            <div>
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#FF6B00] bg-orange-50 dark:bg-orange-950/50 border border-orange-200/80 dark:border-orange-900 px-2.5 py-0.5 rounded-full">Merchant Partner Hub</span>
              <h1 className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white mt-2">ROCKET WHEEL VENDOR</h1>
              <p className="text-xs text-slate-500">12 Business Categories • English & తెలుగు • Live Orders</p>
            </div>
          </div>
          <div className="grid grid-cols-2 bg-slate-100 dark:bg-slate-800 rounded-xl p-1 text-xs font-bold">
            <button onClick={() => setAuthMode('login')} className={`py-2 rounded-lg transition ${authMode === 'login' ? 'bg-white dark:bg-slate-900 text-[#FF6B00] shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Sign In</button>
            <button onClick={() => setAuthMode('register')} className={`py-2 rounded-lg transition ${authMode === 'register' ? 'bg-white dark:bg-slate-900 text-[#FF6B00] shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Register Shop</button>
          </div>
          {loginErr && <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">{loginErr}</div>}

          {authMode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3">
              <input className="rw-input" required placeholder="Email or Phone" value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
              <input className="rw-input" required type="password" placeholder="Password" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
              <button type="submit" className="w-full py-3 rounded-xl bg-[#FF6B00] hover:bg-orange-600 text-white font-bold text-sm">Sign In to Partner Hub</button>
              <div className="bg-orange-50 p-3 rounded-xl text-[11px] text-slate-700 space-y-1">
                <p><b>FreshMart (Grocery):</b> <code>freshmart@rocketwheel.in</code> / <code>Vendor@123</code></p>
                <p><b>SpiceHub (Bakery/Food):</b> <code>spicehub@rocketwheel.in</code> / <code>Vendor@123</code></p>
              </div>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-2.5 text-xs">
              <input className="rw-input py-2" required placeholder="Owner Full Name *" value={regForm.fullName} onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })} />
              <input className="rw-input py-2" required placeholder="Shop Name *" value={regForm.shopName} onChange={(e) => setRegForm({ ...regForm, shopName: e.target.value })} />
              <select className="rw-input py-2" required value={regForm.shopCategoryId} onChange={(e) => setRegForm({ ...regForm, shopCategoryId: e.target.value })}>
                <option value="">Select Business Category (12 Types) *</option>
                {categories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input className="rw-input py-2" required placeholder="Phone *" value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} />
                <input className="rw-input py-2" required type="email" placeholder="Email *" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} />
              </div>
              <input className="rw-input py-2" required placeholder="Shop Address *" value={regForm.address} onChange={(e) => setRegForm({ ...regForm, address: e.target.value })} />
              <input className="rw-input py-2" required type="password" placeholder="Create Password (min 6) *" value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} />
              <button type="submit" className="w-full py-3 rounded-xl bg-[#FF6B00] text-white font-bold text-sm">Submit Vendor Application</button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: TabId; label: string; icon: any; badge?: number }> = [
    { id: 'home', label: t.navHome, icon: Home },
    { id: 'orders', label: t.navOrders, icon: ShoppingBag, badge: overview?.kpis?.newOrders || 0 },
    { id: 'products', label: t.navProducts, icon: Package },
    { id: 'inventory', label: t.navInventory, icon: Boxes, badge: overview?.kpis?.lowStockCount || 0 },
    { id: 'earnings', label: t.navEarnings, icon: Wallet },
    { id: 'analytics', label: t.navAnalytics, icon: BarChart3 },
    { id: 'marketing', label: t.navMarketing, icon: Megaphone },
    { id: 'account', label: t.navAccount, icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#F7F8FC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24 max-w-3xl mx-auto border-x border-slate-200/70 dark:border-slate-800/80 relative">
      {/* Clean White Merchant Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rw-safe-top border-b border-slate-200/80 dark:border-slate-800 px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Logo />
          <div className="min-w-0">
            <p className="font-display text-xs font-extrabold text-[#0F172A] dark:text-white leading-tight truncate">{vendor?.shopName || t.appName}</p>
            <p className="text-[10px] font-semibold text-[#FF6B00] truncate max-w-[180px]">{vendor?.isOpen && !vendor?.emergencyClosed ? `● ${t.acceptingOrders || 'Accepting Orders'}` : `○ ${t.currentlyClosed || 'Currently Closed'}`}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => playRocketWheelOrderChime(true)} className="p-2 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-[#FF6B00] hover:bg-orange-100 transition" title={t.soundTest}><Volume2 className="w-4 h-4" /></button>
          <button onClick={() => switchLang(lang === 'en' ? 'te' : 'en')} className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1">
            <Globe className="w-3.5 h-3.5 text-[#FF6B00]" /> {lang === 'en' ? 'తెలుగు' : 'EN'}
          </button>
          <button onClick={() => setDark(!dark)} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {dark ? <Sun className="w-4 h-4 text-[#FFA52B]" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>
        </div>
      </header>

      {toast && (
        <div className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-lg ${toast.err ? 'bg-rose-600' : 'bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {/* Full-Screen Incoming Order Alert w/ Repeating Chime */}
      {incomingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-3xl p-6 space-y-4 shadow-2xl border-4 border-[#FF6B00]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 bg-[#FF6B00] text-white px-3 py-1 rounded-full text-xs font-bold">
                <Bell className="w-4 h-4" /> {t.incomingOrder}
              </span>
              <span className="text-xs font-mono font-bold text-[#FF6B00]">{incomingOrder.subOrderNumber}</span>
            </div>
            <div>
              <p className="font-extrabold text-lg">{incomingOrder.customerName || 'Customer'}</p>
              <p className="text-xs text-slate-500">{incomingOrder.deliveryAddressSummary}</p>
            </div>
            <div className="bg-orange-50 dark:bg-slate-800 rounded-xl p-3 space-y-1 text-xs max-h-40 overflow-y-auto">
              {(incomingOrder.items || []).map((it: any, idx: number) => (
                <div key={idx} className="flex justify-between"><span>{it.quantity}× {it.productName}</span><b>{formatINR(it.lineTotal)}</b></div>
              ))}
            </div>
            <div className="flex justify-between font-extrabold text-lg border-t pt-2">
              <span>Total</span><span className="text-[#FF6B00]">{formatINR(incomingOrder.totalAmount)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => respondIncoming('REJECT')} className="py-3 rounded-xl bg-rose-600 text-white font-bold text-sm flex items-center justify-center gap-1"><X className="w-4 h-4" /> {t.rejectOrder}</button>
              <button onClick={() => respondIncoming('ACCEPT')} className="py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-1"><Check className="w-4 h-4" /> {t.acceptOrder}</button>
            </div>
          </div>
        </div>
      )}

      {/* Order Modification Modal */}
      {modOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl p-5 space-y-3">
            <div className="flex justify-between items-center"><h3 className="font-bold">Modify {modOrder.subOrderNumber}</h3><button onClick={() => setModOrder(null)}><X className="w-5 h-5" /></button></div>
            <p className="text-xs text-slate-500">Customer approval is required before packing can continue.</p>
            {modOrder.items.filter((x: any) => !x.isRemoved).map((it: any) => {
              const d = modDraft[it.id];
              return (
                <div key={it.id} className="border rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex justify-between font-bold"><span>{it.quantity}× {it.productName}</span><span>{formatINR(it.unitPrice)}</span></div>
                  <select className="rw-input py-1.5 text-xs" value={d?.type || ''} onChange={(e) => {
                    if (!e.target.value) { const c = { ...modDraft }; delete c[it.id]; setModDraft(c); }
                    else setModDraft({ ...modDraft, [it.id]: { type: e.target.value, replacementProductName: it.productName, replacementVariantName: it.variantName || '', replacementPrice: String(it.unitPrice), replacementQuantity: String(it.quantity) } });
                  }}>
                    <option value="">Keep item as ordered</option>
                    <option value="REPLACE_PRODUCT">Suggest Replacement</option>
                    <option value="CHANGE_VARIANT">Change Variant</option>
                    <option value="CHANGE_QUANTITY">Change Quantity</option>
                    <option value="REMOVE_ITEM">Mark Unavailable / Remove</option>
                  </select>
                  {d && d.type !== 'REMOVE_ITEM' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input className="rw-input py-1.5 text-xs" placeholder="Name" value={d.replacementProductName} onChange={(e) => setModDraft({ ...modDraft, [it.id]: { ...d, replacementProductName: e.target.value } })} />
                      <input className="rw-input py-1.5 text-xs" placeholder="Variant" value={d.replacementVariantName} onChange={(e) => setModDraft({ ...modDraft, [it.id]: { ...d, replacementVariantName: e.target.value } })} />
                      <input className="rw-input py-1.5 text-xs" type="number" placeholder="Price" value={d.replacementPrice} onChange={(e) => setModDraft({ ...modDraft, [it.id]: { ...d, replacementPrice: e.target.value } })} />
                      <input className="rw-input py-1.5 text-xs" type="number" placeholder="Qty" value={d.replacementQuantity} onChange={(e) => setModDraft({ ...modDraft, [it.id]: { ...d, replacementQuantity: e.target.value } })} />
                    </div>
                  )}
                </div>
              );
            })}
            <input className="rw-input text-xs" placeholder="Note to customer..." value={modNote} onChange={(e) => setModNote(e.target.value)} />
            <button onClick={submitMod} className="w-full py-2.5 rounded-xl bg-[#FF6B00] text-white font-bold text-sm">Send Proposal to Customer</button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="p-3.5">
        {tab === 'home' && (
          <HomeTab
            overview={overview} t={t}
            onToggleOpen={toggleOpen} onToggleRush={toggleRush}
            onGoProducts={() => setTab('products')} onGoInventory={() => setTab('inventory')} onGoOrders={() => setTab('orders')}
          />
        )}
        {tab === 'orders' && <OrdersTab orders={orders} t={t} notify={notify} onRefresh={loadAll} onOpenMod={(o: any) => { setModOrder(o); setModNote('Some items are unavailable.'); setModDraft({}); }} />}
        {tab === 'products' && <ProductsTab products={products} categories={categories} vendor={vendor} notify={notify} onRefresh={loadAll} />}
        {tab === 'inventory' && <InventoryTab notify={notify} />}
        {tab === 'earnings' && <EarningsTab t={t} notify={notify} />}
        {tab === 'analytics' && <AnalyticsTab t={t} notify={notify} />}
        {tab === 'marketing' && <MarketingTab notify={notify} />}
        {tab === 'account' && <AccountTab vendor={vendor} products={products} t={t} lang={lang} setLang={switchLang} dark={dark} setDark={setDark} notify={notify} onRefresh={loadAll} onLogout={() => { clearTokens(); setUser(null); }} />}
      </main>

      {/* Clean White 8-Tab Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rw-safe-bottom border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-8 py-1.5 px-1 z-30">
        {navItems.map((n) => {
          const Icon = n.icon;
          const active = tab === n.id;
          return (
            <button key={n.id} onClick={() => setTab(n.id)} className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[9px] font-bold transition ${active ? 'text-[#FF6B00] bg-orange-50 dark:bg-orange-950/50' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`}>
              <Icon className={`w-4 h-4 ${active ? 'stroke-[2.5]' : ''}`} />
              <span className="truncate max-w-full px-0.5">{n.label}</span>
              {n.badge ? <span className="absolute -top-0.5 right-0.5 text-[8px] font-extrabold rounded-full px-1 leading-tight bg-[#F00062] text-white">{n.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

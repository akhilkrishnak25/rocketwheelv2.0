import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Home, Store, ShoppingCart, Package, User, MapPin, Search, Star, Clock,
  Plus, Minus, Tag, CheckCircle2, AlertTriangle, Navigation, X, LogOut,
  Moon, Sun, Sparkles, UtensilsCrossed, ShoppingBasket, ArrowRight, Bell,
  ShieldCheck, CreditCard, Banknote, Smartphone, ChevronRight,
} from 'lucide-react';
import { createApi } from './lib/api';
import { LeafletMap } from '../../admin-web/src/components/LeafletMap';

const { API_URL, getToken, setTokens, clearTokens, api, resolveAsset, formatINR } = createApi('customer');

function BrandBadge({ size = 'sm' }: { size?: 'sm' | 'md' | 'lg' }) {
  const cls =
    size === 'lg'
      ? 'h-16 w-16 rounded-2xl'
      : size === 'md'
      ? 'h-11 w-11 rounded-xl'
      : 'h-9 w-9 rounded-xl';
  return (
    <div className={`${cls} bg-[#2525D9] overflow-hidden shadow-rwFloat shrink-0 flex items-center justify-center ring-1 ring-white/20`}>
      <img
        src="/brand/rocketwheel-logo-blue.jpg"
        alt="RocketWheel"
        className="w-full h-full object-contain select-none"
        draggable={false}
      />
    </div>
  );
}

const ORDER_STEPS = ['ORDER_PLACED', 'ACCEPTED_BY_VENDOR', 'PREPARING', 'READY_FOR_PICKUP', 'ON_THE_WAY', 'DELIVERED'];

export default function App() {
  const [tab, setTab] = useState<'home' | 'shops' | 'cart' | 'orders' | 'profile'>('home');
  const [dark, setDark] = useState(() => localStorage.getItem('rw_cust_theme') === 'dark');
  const [user, setUser] = useState<any>(null);
  const [coords, setCoords] = useState({ lat: 9.9612, lng: 76.2905, label: 'Ravipuram, Kochi' });
  const [showLocModal, setShowLocModal] = useState(false);
  const [home, setHome] = useState<any>(null);
  const [loadingHome, setLoadingHome] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('');
  const [vertical, setVertical] = useState<'all' | 'food' | 'grocery'>('all');
  const [shopDetail, setShopDetail] = useState<any>(null);
  const [productModal, setProductModal] = useState<any>(null);
  const [selectedVariant, setSelectedVariant] = useState<any>(null);
  const [qty, setQty] = useState(1);
  const [cart, setCart] = useState<any>({ groups: [], itemCount: 0, subtotal: 0, deliveryCharge: 0, platformFee: 0, taxAmount: 0, totalAmount: 0 });
  const [orders, setOrders] = useState<any[]>([]);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [selectedAddrId, setSelectedAddrId] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'ONLINE' | 'COD'>('UPI');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authForm, setAuthForm] = useState({ identifier: 'customer@rocketwheel.in', password: '' });
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [newAddr, setNewAddr] = useState({ label: 'Home', addressLine1: '', city: 'Kochi', state: 'Kerala', postalCode: '682016' });

  const notify = (msg: string, err = false) => {
    const clean = String(msg || '').replace(/\s+/g, ' ').trim();
    const shortMsg = clean.includes("Can't reach database server")
      ? 'Server is waking up — please tap retry in a moment.'
      : clean.length > 140
      ? `${clean.slice(0, 140)}…`
      : clean;
    setToast({ msg: shortMsg, err });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('rw_cust_theme', dark ? 'dark' : 'light');
  }, [dark]);

  async function loadHome() {
    setLoadingHome(true);
    try {
      const data = await api(`/customer/home?lat=${coords.lat}&lng=${coords.lng}`);
      setHome(data);
    } catch (e: any) {
      notify(e.message, true);
    }
    setLoadingHome(false);
  }

  async function loadAuthedData() {
    try {
      const me = await api('/auth/me');
      setUser(me);
      const [c, o, a] = await Promise.all([api('/customer/cart'), api('/orders/my-orders'), api('/customer/addresses')]);
      setCart(c);
      setOrders(o);
      setAddresses(a);
      if (a[0] && !selectedAddrId) setSelectedAddrId(a[0].id);
    } catch {
      clearTokens();
      setUser(null);
    }
  }

  useEffect(() => { loadHome(); }, [coords.lat, coords.lng]);
  useEffect(() => { if (getToken()) loadAuthedData(); }, []);

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, { auth: { token: getToken() } });
    socket.on('order:status_updated', () => { loadAuthedData(); notify('Order status updated!'); });
    socket.on('order:modification_requested', (d: any) => {
      loadAuthedData();
      setTab('orders');
      notify(`Action Required: ${d.shopName || 'Vendor'} suggested order changes!`, true);
    });
    socket.on('delivery:location_update', () => { loadAuthedData(); });
    return () => { socket.disconnect(); };
  }, [user?.id]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api('/auth/login', { method: 'POST', body: JSON.stringify(authForm) });
      setTokens(res.accessToken, res.refreshToken);
      setShowAuthModal(false);
      await loadAuthedData();
      notify('Welcome to RocketWheel!');
    } catch (err: any) { notify(err.message, true); }
  }

  async function addToCart(productId: string, variantId?: string | null, quantity = 1) {
    if (!user) { setShowAuthModal(true); return notify('Please sign in to add items to cart.'); }
    try {
      const updated = await api('/customer/cart/items', { method: 'POST', body: JSON.stringify({ productId, variantId: variantId || null, quantity }) });
      setCart(updated);
      setProductModal(null);
      notify('Added to cart!');
    } catch (err: any) { notify(err.message, true); }
  }

  async function updateQty(itemId: string, quantity: number) {
    try {
      setCart(await api(`/customer/cart/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }));
    } catch (err: any) { notify(err.message, true); }
  }

  async function applyCoupon() {
    try {
      const res = await api('/customer/coupons/validate', { method: 'POST', body: JSON.stringify({ code: couponCode, subtotal: cart.subtotal }) });
      setAppliedCoupon({ code: res.coupon.code, discount: res.discount });
      notify(`Coupon ${res.coupon.code} applied! Saved ${formatINR(res.discount)}`);
    } catch (err: any) { notify(err.message, true); }
  }

  async function checkout() {
    if (!user) { setShowAuthModal(true); return; }
    if (!selectedAddrId) { setTab('profile'); return notify('Please add/select a delivery address first.', true); }
    try {
      const res = await api('/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({ addressId: selectedAddrId, paymentMethod, couponCode: appliedCoupon?.code || null }),
      });
      setAppliedCoupon(null);
      setCouponCode('');
      await loadAuthedData();
      setTab('orders');
      notify(`Order ${res.order.orderNumber} placed across ${res.vendorOrders.length} shop(s)!`);
    } catch (err: any) { notify(err.message, true); }
  }

  async function respondModification(modId: string, action: 'ACCEPT_ALL' | 'REJECT_ALL') {
    try {
      await api(`/orders/modifications/${modId}/respond`, { method: 'POST', body: JSON.stringify({ action }) });
      await loadAuthedData();
      notify(action === 'ACCEPT_ALL' ? 'Modification approved! Shop can now pack your order.' : 'Modification rejected.');
    } catch (err: any) { notify(err.message, true); }
  }

  async function respondModItem(modId: string, modificationItemId: string, decision: 'APPROVED' | 'REJECTED' | 'REMOVAL_APPROVED') {
    try {
      await api(`/orders/modifications/${modId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action: 'ITEM_DECISIONS', decisions: [{ modificationItemId, decision }] }),
      });
      await loadAuthedData();
      notify('Decision recorded!');
    } catch (err: any) { notify(err.message, true); }
  }

  async function openShop(id: string) {
    setShopDetail(await api(`/vendors/public/${id}?lat=${coords.lat}&lng=${coords.lng}`));
  }

  function detectGps() {
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'Current GPS Location' });
        notify('GPS location detected!');
      },
      () => notify('GPS permission denied — tap map to pin manually.', true)
    );
  }

  const foodSlugs = new Set(['food', 'bakery', 'meat', 'beverages', 'snacks']);
  const allProducts = [
    ...(home?.popularProducts || []),
    ...(home?.trendingProducts || []),
    ...(home?.recommendedProducts || []),
    ...(home?.bestOffers || []),
  ]
    .filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i)
    .filter((p) => {
      if (selectedCat && p.categoryId !== selectedCat) return false;
      if (vertical !== 'all') {
        const cat = home?.categories?.find((c: any) => c.id === p.categoryId);
        const isFood = foodSlugs.has(cat?.slug || '');
        if (vertical === 'food' && !isFood) return false;
        if (vertical === 'grocery' && isFood) return false;
      }
      if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });

  const filteredShops = (home?.nearbyShops || []).filter((s: any) => {
    if (vertical !== 'all') {
      const isFood = foodSlugs.has(s.shopCategory?.slug || '');
      if (vertical === 'food' && !isFood) return false;
      if (vertical === 'grocery' && isFood) return false;
    }
    if (search && !s.shopName.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const pendingModCount = orders.reduce(
    (sum, o) => sum + (o.vendorOrders || []).filter((vo: any) => vo.modifications?.some((m: any) => m.status === 'PENDING_CUSTOMER_APPROVAL')).length,
    0
  );

  return (
    <div className="min-h-screen bg-[#F7F8FC] dark:bg-[#0F172A] pb-28 max-w-lg mx-auto shadow-2xl relative overflow-x-clip">
      {/* Glassmorphic Header */}
      <header className="sticky top-0 z-30 rw-glass rw-safe-top border-b border-slate-200/60 dark:border-slate-800/80 px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandBadge size="sm" />
          <div className="min-w-0">
            <button onClick={() => setShowLocModal(true)} className="flex items-center gap-1 text-xs font-bold text-[#0F172A] dark:text-white hover:text-rwBlue transition">
              <MapPin className="w-3.5 h-3.5 text-rwPink shrink-0" />
              <span className="truncate max-w-[140px]">{coords.label}</span>
              <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
            </button>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Delivering in ~20–30 mins</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setTab('orders')}
            className="relative p-2 rounded-xl bg-slate-100/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50"
            aria-label="Order Alerts"
          >
            <Bell className="w-4 h-4" />
            {pendingModCount > 0 && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rwPink text-white text-[9px] font-bold flex items-center justify-center rw-pulse-ring">{pendingModCount}</span>}
          </button>
          <button
            onClick={() => setDark(!dark)}
            className="p-2 rounded-xl bg-slate-100/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            aria-label="Toggle theme"
          >
            {dark ? <Sun className="w-4 h-4 text-rwOrange" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {toast && (
        <div className={`fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl text-xs font-bold text-white shadow-xl max-w-[90%] w-fit break-words text-center pointer-events-none rw-fade-up ${toast.err ? 'bg-rwPink' : 'bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {/* HOME TAB */}
      {tab === 'home' && (
        <main className="p-4 space-y-5 rw-fade-up">
          {/* Personalized Editorial Greeting + Search */}
          <div className="space-y-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-rwBlue dark:text-indigo-300 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-rwPink" />
                {user ? `Hi, ${user.fullName.split(' ')[0]}` : 'RocketWheel Express'}
              </p>
              <h1 className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white leading-tight mt-0.5">
                What can we deliver<br />right to your door?
              </h1>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                className="rw-input !pl-11 !py-3 !rounded-2xl shadow-sm"
                placeholder="Search biryani, fresh rice, bakery, shops..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {/* Futuristic Editorial Hero Card */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2525D9] via-[#1C1CB5] to-[#F00062] p-5 text-white shadow-rwFloat">
            <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-rwOrange/30 blur-2xl" />
            <div className="relative flex items-center justify-between gap-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider bg-rwOrange text-[#0F172A] px-2.5 py-1 rounded-full">
                  <Sparkles className="w-3 h-3" /> Hyperlocal Express
                </span>
                <h2 className="font-display text-xl font-extrabold leading-tight">
                  Multi-Shop Checkout.<br />One Lightning Ride.
                </h2>
                <button
                  onClick={() => { navigator.clipboard?.writeText('ROCKET20'); notify('Copied coupon ROCKET20!'); }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-white/15 hover:bg-white/25 backdrop-blur border border-white/25 px-3 py-1.5 rounded-xl transition"
                >
                  <Tag className="w-3.5 h-3.5 text-rwOrange" /> Code: <span className="font-mono tracking-wider">ROCKET20</span> · 20% OFF
                </button>
              </div>
              <BrandBadge size="lg" />
            </div>
          </div>

          {/* Dual Flagship Entry Points: Food vs Grocery */}
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setVertical(vertical === 'food' ? 'all' : 'food')}
              className={`relative overflow-hidden rounded-2xl p-4 text-left transition-all duration-200 border ${
                vertical === 'food'
                  ? 'bg-gradient-to-br from-rwPink to-rose-600 text-white border-transparent shadow-lg scale-[1.01]'
                  : 'rw-card hover:border-rwPink/40'
              }`}
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2.5 ${vertical === 'food' ? 'bg-white/20 text-white' : 'bg-pink-50 dark:bg-pink-950/50 text-rwPink'}`}>
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <p className="font-display font-extrabold text-sm">Food & Dining</p>
              <p className={`text-[11px] mt-0.5 ${vertical === 'food' ? 'text-white/85' : 'text-slate-500'}`}>Biryani, bakery & hot meals</p>
            </button>

            <button
              onClick={() => setVertical(vertical === 'grocery' ? 'all' : 'grocery')}
              className={`relative overflow-hidden rounded-2xl p-4 text-left transition-all duration-200 border ${
                vertical === 'grocery'
                  ? 'bg-gradient-to-br from-rwBlue to-indigo-700 text-white border-transparent shadow-lg scale-[1.01]'
                  : 'rw-card hover:border-rwBlue/40'
              }`}
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2.5 ${vertical === 'grocery' ? 'bg-white/20 text-white' : 'bg-indigo-50 dark:bg-indigo-950/50 text-rwBlue'}`}>
                <ShoppingBasket className="w-5 h-5" />
              </div>
              <p className="font-display font-extrabold text-sm">Fresh Grocery</p>
              <p className={`text-[11px] mt-0.5 ${vertical === 'grocery' ? 'text-white/85' : 'text-slate-500'}`}>Produce, dairy & essentials</p>
            </button>
          </div>

          {loadingHome ? (
            <div className="space-y-3">
              <div className="h-24 rounded-2xl rw-skeleton" />
              <div className="grid grid-cols-2 gap-3">
                <div className="h-44 rounded-2xl rw-skeleton" />
                <div className="h-44 rounded-2xl rw-skeleton" />
              </div>
            </div>
          ) : home && (
            <>
              {/* Categories Carousel */}
              <div>
                <div className="flex justify-between items-center mb-2.5">
                  <h3 className="font-display font-bold text-sm">Explore Categories</h3>
                  {(selectedCat || vertical !== 'all') && (
                    <button onClick={() => { setSelectedCat(''); setVertical('all'); }} className="text-xs text-rwPink font-bold">Reset Filter</button>
                  )}
                </div>
                <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                  {home.categories.map((c: any) => {
                    const active = selectedCat === c.id;
                    return (
                      <button
                        key={c.id}
                        onClick={() => setSelectedCat(active ? '' : c.id)}
                        className={`shrink-0 w-[76px] flex flex-col items-center gap-1.5 p-2 rounded-2xl border transition-all ${
                          active
                            ? 'bg-rwBlue text-white border-rwBlue shadow-rwFloat'
                            : 'bg-white dark:bg-[#1E293B] border-slate-200/70 dark:border-slate-700/60 hover:border-rwBlue/40'
                        }`}
                      >
                        <img src={resolveAsset(c.imageUrl)} alt={c.name} className="w-11 h-11 rounded-xl object-cover bg-slate-100" />
                        <span className="text-[10px] font-semibold text-center leading-tight line-clamp-2">{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nearby Approved Shops */}
              <div>
                <div className="flex justify-between items-center mb-2.5">
                  <h3 className="font-display font-bold text-sm">Featured Local Shops ({filteredShops.length})</h3>
                  <button onClick={() => setTab('shops')} className="text-xs font-bold text-rwBlue flex items-center gap-0.5">See all <ArrowRight className="w-3 h-3" /></button>
                </div>
                <div className="space-y-3">
                  {filteredShops.map((s: any) => (
                    <button key={s.id} onClick={() => openShop(s.id)} className="w-full rw-card-hover p-3 flex gap-3.5 text-left">
                      <div className="relative w-22 h-22 shrink-0">
                        <img src={resolveAsset(s.shopImageUrl)} alt={s.shopName} className="w-20 h-20 rounded-2xl object-cover bg-slate-100" />
                        <span className={`absolute bottom-1.5 left-1.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded-full backdrop-blur ${s.isOpen ? 'bg-emerald-500/90 text-white' : 'bg-slate-900/80 text-white'}`}>
                          {s.isOpen ? 'OPEN' : 'CLOSED'}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-display font-extrabold text-sm truncate">{s.shopName}</h4>
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-amber-600 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 rounded-lg shrink-0">
                              <Star className="w-3 h-3 fill-current" /> {s.rating}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{s.shopCategory?.name} • {s.distanceKm} km away</p>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-2">
                          <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-rwBlue" /> {s.deliveryEstimateMin}m</span>
                          <span>•</span>
                          <span>Delivery {formatINR(s.deliveryCharge)}</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Trending & Recommended Products Bento Grid */}
              <div>
                <h3 className="font-display font-bold text-sm mb-2.5">Curated For You ({allProducts.length})</h3>
                <div className="grid grid-cols-2 gap-3">
                  {allProducts.map((p: any) => (
                    <div key={p.id} className="rw-card-hover overflow-hidden flex flex-col">
                      <button onClick={() => { setProductModal(p); setSelectedVariant(p.variants?.[0] || null); setQty(1); }} className="text-left">
                        <div className="relative h-32 bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-full object-cover transition duration-300 hover:scale-105" />
                          {p.discountPercent > 0 && (
                            <span className="absolute top-2 left-2 rounded-lg bg-rwPink text-white text-[10px] font-extrabold px-2 py-0.5 shadow">
                              {Math.round(p.discountPercent)}% OFF
                            </span>
                          )}
                        </div>
                        <div className="p-3 space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-rwBlue dark:text-indigo-300 truncate">{p.vendor?.shopName}</p>
                          <h4 className="font-bold text-xs line-clamp-1">{p.name}</h4>
                          {p.variants?.length > 0 && <p className="text-[10px] text-slate-500">{p.variants.length} pack options</p>}
                          <div className="flex items-baseline gap-1.5 pt-0.5 tabular-nums">
                            <span className="font-display font-extrabold text-sm">{formatINR(p.variants?.[0]?.sellingPrice ?? p.sellingPrice)}</span>
                            {p.discountPercent > 0 && <span className="text-[10px] line-through text-slate-400">{formatINR(p.regularPrice)}</span>}
                          </div>
                        </div>
                      </button>
                      <div className="px-3 pb-3 mt-auto">
                        <button
                          onClick={() => p.variants?.length > 0 ? (setProductModal(p), setSelectedVariant(p.variants[0]), setQty(1)) : addToCart(p.id, null, 1)}
                          className="w-full py-2 rounded-xl bg-indigo-50 dark:bg-rwBlue/20 text-rwBlue dark:text-indigo-200 text-xs font-extrabold hover:bg-rwBlue hover:text-white transition"
                        >
                          {p.variants?.length > 0 ? 'Choose Pack' : '+ Add to Cart'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </main>
      )}

      {/* SHOPS TAB */}
      {tab === 'shops' && home && (
        <main className="p-4 space-y-3 rw-fade-up">
          <h2 className="font-display font-extrabold text-xl">All Local Shops</h2>
          {filteredShops.map((s: any) => (
            <button key={s.id} onClick={() => openShop(s.id)} className="w-full rw-card-hover p-3 flex gap-3 text-left">
              <img src={resolveAsset(s.shopImageUrl)} alt="" className="w-18 h-18 rounded-2xl object-cover bg-slate-100 shrink-0" />
              <div className="flex-1 min-w-0">
                <h4 className="font-display font-extrabold text-sm truncate">{s.shopName}</h4>
                <p className="text-xs text-slate-500">{s.city} • {s.distanceKm} km • Min {formatINR(s.minOrderAmount)}</p>
                <p className="text-xs font-bold text-rwBlue mt-1.5">Est. {s.deliveryEstimateMin} mins • Delivery {formatINR(s.deliveryCharge)}</p>
              </div>
            </button>
          ))}
        </main>
      )}

      {/* CART TAB */}
      {tab === 'cart' && (
        <main className="p-4 space-y-4 rw-fade-up">
          <h2 className="font-display font-extrabold text-xl">Your Cart</h2>
          {cart.groups.length === 0 ? (
            <div className="rw-card p-10 text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-slate-800 text-rwBlue flex items-center justify-center mx-auto">
                <ShoppingCart className="w-8 h-8" />
              </div>
              <p className="font-display font-bold text-base">Your RocketWheel cart is empty</p>
              <p className="text-xs text-slate-500">Add fresh groceries or meals from multiple nearby shops.</p>
              <button onClick={() => setTab('home')} className="rw-btn-primary text-xs">Explore Local Shops</button>
            </div>
          ) : (
            <>
              {cart.groups.length > 1 && (
                <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex gap-2">
                  <Sparkles className="w-4 h-4 shrink-0 text-rwOrange" />
                  <span><b>Multi-Shop Order:</b> {cart.groups.length} separate shop suborders with independent riders and live tracking.</span>
                </div>
              )}
              {cart.groups.map((g: any) => (
                <div key={g.vendorId} className="rw-card p-4 space-y-3">
                  <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                    <div>
                      <h3 className="font-display font-bold text-sm">{g.shopName}</h3>
                      <p className="text-[11px] text-slate-500">{g.distanceKm} km • {g.deliveryEstimateMin} mins • Fee {formatINR(g.deliveryCharge)}</p>
                    </div>
                    <span className="font-display font-extrabold text-sm text-rwBlue tabular-nums">{formatINR(g.subtotal)}</span>
                  </div>
                  {g.items.map((it: any) => (
                    <div key={it.id} className="flex items-center gap-3">
                      <img src={resolveAsset(it.imageUrl)} alt="" className="w-12 h-12 rounded-xl object-cover bg-slate-100" />
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-xs truncate">{it.name}</p>
                        {it.variantName && <p className="text-[10px] text-slate-500">{it.variantName}</p>}
                        <p className="text-xs font-extrabold tabular-nums">{formatINR(it.unitPrice)}</p>
                      </div>
                      <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl p-1">
                        <button onClick={() => updateQty(it.id, it.quantity - 1)} className="p-1.5 hover:text-rwPink"><Minus className="w-3 h-3" /></button>
                        <span className="text-xs font-extrabold w-5 text-center tabular-nums">{it.quantity}</span>
                        <button onClick={() => updateQty(it.id, it.quantity + 1)} className="p-1.5 hover:text-rwBlue"><Plus className="w-3 h-3" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              ))}

              <div className="rw-card p-3.5 flex gap-2 items-center">
                <Tag className="w-4 h-4 text-rwPink shrink-0" />
                <input className="rw-input !py-2 text-xs" placeholder="Enter coupon (ROCKET20)" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} />
                <button onClick={applyCoupon} className="rw-btn-pink py-2 px-3.5 text-xs shrink-0">Apply</button>
              </div>

              <div className="rw-card p-4 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Payment Method</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'UPI', label: 'UPI', icon: Smartphone },
                    { id: 'ONLINE', label: 'Card/Net', icon: CreditCard },
                    { id: 'COD', label: 'Cash', icon: Banknote },
                  ].map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        onClick={() => setPaymentMethod(m.id as any)}
                        className={`py-2.5 rounded-xl text-xs font-bold border flex flex-col items-center gap-1 transition ${
                          paymentMethod === m.id ? 'bg-rwBlue text-white border-rwBlue shadow-rwFloat' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Icon className="w-4 h-4" /> {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rw-card p-4 space-y-2 text-xs tabular-nums">
                <div className="flex justify-between"><span>Items Subtotal</span><span>{formatINR(cart.subtotal)}</span></div>
                <div className="flex justify-between"><span>Delivery Fees ({cart.groups.length} shop)</span><span>{formatINR(cart.deliveryCharge)}</span></div>
                <div className="flex justify-between"><span>Platform Fee</span><span>{formatINR(cart.platformFee)}</span></div>
                <div className="flex justify-between"><span>Taxes</span><span>{formatINR(cart.taxAmount)}</span></div>
                {appliedCoupon && <div className="flex justify-between text-emerald-600 font-bold"><span>Discount ({appliedCoupon.code})</span><span>-{formatINR(appliedCoupon.discount)}</span></div>}
                <div className="flex justify-between font-display font-extrabold text-lg border-t border-slate-100 dark:border-slate-700 pt-2.5 mt-1">
                  <span>Payable Total</span><span className="text-rwBlue dark:text-indigo-300">{formatINR(cart.totalAmount - (appliedCoupon?.discount || 0))}</span>
                </div>
                <button onClick={checkout} className="rw-btn-primary w-full mt-2 py-3.5 text-sm">
                  <ShieldCheck className="w-4 h-4" /> Place RocketWheel Order
                </button>
              </div>
            </>
          )}
        </main>
      )}

      {/* ORDERS & LIVE TRACKING TAB */}
      {tab === 'orders' && (
        <main className="p-4 space-y-4 rw-fade-up">
          <h2 className="font-display font-extrabold text-xl">Orders & Live Tracking</h2>
          {!user ? (
            <div className="rw-card p-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">Sign in to track active deliveries and approve vendor modifications.</p>
              <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary w-full">Sign In</button>
            </div>
          ) : orders.length === 0 ? (
            <div className="rw-card p-10 text-center text-sm text-slate-500">No orders placed yet.</div>
          ) : orders.map((order) => (
            <div key={order.id} className="rw-card p-4 space-y-3">
              <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                <div>
                  <p className="font-mono text-xs font-extrabold text-rwBlue dark:text-indigo-300">{order.orderNumber}</p>
                  <p className="text-[10px] text-slate-500">{new Date(order.createdAt).toLocaleString()} • {order.paymentMethod}</p>
                </div>
                <span className="font-display font-extrabold text-base tabular-nums">{formatINR(order.totalAmount)}</span>
              </div>

              {order.vendorOrders.map((vo: any) => {
                const pendingMod = vo.modifications?.find((m: any) => m.status === 'PENDING_CUSTOMER_APPROVAL');
                const activeAssignment = vo.deliveryAssignments?.[0];
                const stepIdx = Math.max(0, ORDER_STEPS.indexOf(vo.status));
                return (
                  <div key={vo.id} className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 p-3.5 space-y-2.5 border border-slate-200/60 dark:border-slate-700/60">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="font-display font-bold text-xs">{vo.vendor?.shopName}</p>
                        <p className="text-[10px] font-mono text-slate-500">{vo.subOrderNumber}</p>
                      </div>
                      <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-100 text-rwBlue dark:bg-rwBlue/30 dark:text-indigo-200">{vo.status.replace(/_/g, ' ')}</span>
                    </div>

                    {/* Visual Progress Bar */}
                    <div className="flex gap-1">
                      {ORDER_STEPS.map((st, idx) => (
                        <div key={st} className={`h-1.5 flex-1 rounded-full transition-all ${idx <= stepIdx && !['CANCELLED', 'REJECTED_BY_VENDOR'].includes(vo.status) ? 'bg-gradient-to-r from-rwBlue to-rwPink' : 'bg-slate-200 dark:bg-slate-700'}`} />
                      ))}
                    </div>

                    <div className="text-[11px] space-y-1">
                      {vo.items.map((it: any) => (
                        <div key={it.id} className={`flex justify-between ${it.isRemoved ? 'line-through text-rose-500' : ''}`}>
                          <span>{it.quantity}× {it.productName} {it.variantName ? `(${it.variantName})` : ''}</span>
                          <span className="font-bold tabular-nums">{formatINR(it.lineTotal)}</span>
                        </div>
                      ))}
                    </div>

                    {vo.deliveryOtp && ['READY_FOR_PICKUP', 'DELIVERY_PARTNER_ASSIGNED', 'PICKED_UP', 'ON_THE_WAY'].includes(vo.status) && (
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 flex justify-between items-center text-xs">
                        <span className="text-emerald-800 dark:text-emerald-200 font-semibold">Delivery Handover OTP</span>
                        <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300 text-base tracking-[0.2em]">{vo.deliveryOtp}</span>
                      </div>
                    )}

                    {/* Customer Order Modification Approval Card */}
                    {pendingMod && (
                      <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-400 p-3 space-y-2">
                        <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600" /> Vendor Proposed Order Changes
                        </p>
                        <p className="text-[11px] text-amber-800 dark:text-amber-300">{pendingMod.vendorNote || 'Please review these suggested replacements.'}</p>
                        <div className="space-y-2">
                          {pendingMod.items.map((mi: any) => (
                            <div key={mi.id} className="bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-amber-200 text-[11px] space-y-1">
                              <p className="font-semibold text-rose-600 line-through">Original: {mi.originalQuantity}× {mi.originalProductName} ({formatINR(mi.originalPrice)})</p>
                              <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                                {mi.type === 'REMOVE_ITEM' || mi.type === 'MARK_UNAVAILABLE'
                                  ? 'Proposed: Remove unavailable item'
                                  : `Suggested: ${mi.replacementQuantity}× ${mi.replacementProductName} ${mi.replacementVariantName || ''} (${formatINR(mi.replacementPrice)})`}
                              </p>
                              <div className="flex gap-1.5 pt-1">
                                <button onClick={() => respondModItem(pendingMod.id, mi.id, mi.type === 'REMOVE_ITEM' ? 'REMOVAL_APPROVED' : 'APPROVED')} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold">Approve Item</button>
                                <button onClick={() => respondModItem(pendingMod.id, mi.id, 'REJECTED')} className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold">Reject</button>
                              </div>
                            </div>
                          ))}
                        </div>
                        <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">Updated Total: {formatINR(pendingMod.previousTotal)} → {formatINR(pendingMod.proposedTotal)}</p>
                        <div className="flex gap-2">
                          <button onClick={() => respondModification(pendingMod.id, 'ACCEPT_ALL')} className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Accept All</button>
                          <button onClick={() => respondModification(pendingMod.id, 'REJECT_ALL')} className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">Reject All</button>
                        </div>
                      </div>
                    )}

                    {activeAssignment?.deliveryPartner?.currentLatitude && vo.status !== 'DELIVERED' && (
                      <div className="pt-1">
                        <p className="text-[11px] font-bold text-rwBlue dark:text-indigo-300 mb-1.5 flex items-center gap-1"><Navigation className="w-3.5 h-3.5" /> Live Rider: {activeAssignment.deliveryPartner.fullName}</p>
                        <LeafletMap
                          latitude={activeAssignment.deliveryPartner.currentLatitude}
                          longitude={activeAssignment.deliveryPartner.currentLongitude}
                          height="160px"
                          markers={[{ lat: activeAssignment.deliveryPartner.currentLatitude, lng: activeAssignment.deliveryPartner.currentLongitude, label: `Rider: ${activeAssignment.deliveryPartner.fullName}` }]}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </main>
      )}

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <main className="p-4 space-y-4 rw-fade-up">
          {!user ? (
            <div className="rw-card p-8 text-center space-y-4">
              <div className="flex justify-center"><BrandBadge size="lg" /></div>
              <div>
                <h3 className="font-display font-extrabold text-xl">Welcome to RocketWheel</h3>
                <p className="text-xs text-slate-500 mt-1">Sign in to manage addresses, coupons & real-time orders.</p>
              </div>
              <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary w-full py-3">Sign In / Register</button>
            </div>
          ) : (
            <>
              <div className="rw-card p-4 flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <BrandBadge size="md" />
                  <div>
                    <h3 className="font-display font-extrabold">{user.fullName}</h3>
                    <p className="text-xs text-slate-500">{user.email} • {user.phone}</p>
                  </div>
                </div>
                <button onClick={() => { clearTokens(); setUser(null); setOrders([]); }} className="p-2 rounded-xl bg-rose-50 text-rose-600"><LogOut className="w-4 h-4" /></button>
              </div>
              <div className="rw-card p-4 space-y-3">
                <h3 className="font-display font-bold text-sm">Saved Delivery Addresses</h3>
                {addresses.map((a) => (
                  <div key={a.id} onClick={() => setSelectedAddrId(a.id)} className={`p-3 rounded-xl border text-xs cursor-pointer flex justify-between transition ${selectedAddrId === a.id ? 'border-rwBlue bg-indigo-50/50 dark:bg-rwBlue/20' : 'border-slate-200 dark:border-slate-700'}`}>
                    <div><p className="font-bold">{a.label}</p><p className="text-slate-500">{a.addressLine1}, {a.city}</p></div>
                    {selectedAddrId === a.id && <CheckCircle2 className="w-4 h-4 text-rwBlue" />}
                  </div>
                ))}
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  const added = await api('/customer/addresses', { method: 'POST', body: JSON.stringify({ ...newAddr, latitude: coords.lat, longitude: coords.lng }) });
                  setAddresses([added, ...addresses]); setSelectedAddrId(added.id); setNewAddr({ ...newAddr, addressLine1: '' });
                  notify('Address saved!');
                }} className="space-y-2 border-t border-slate-100 dark:border-slate-700 pt-3">
                  <input className="rw-input text-xs py-2" required placeholder="Flat / Street Address *" value={newAddr.addressLine1} onChange={(e) => setNewAddr({ ...newAddr, addressLine1: e.target.value })} />
                  <div className="grid grid-cols-2 gap-2">
                    <input className="rw-input text-xs py-2" placeholder="City" value={newAddr.city} onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })} />
                    <input className="rw-input text-xs py-2" placeholder="Postal Code" value={newAddr.postalCode} onChange={(e) => setNewAddr({ ...newAddr, postalCode: e.target.value })} />
                  </div>
                  <button type="submit" className="rw-btn-primary w-full py-2.5 text-xs">Save Current Map Pin Address</button>
                </form>
              </div>
            </>
          )}
        </main>
      )}

      {/* SHOP DETAIL SHEET */}
      {shopDetail && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-2">
          <div className="bg-white dark:bg-[#1E293B] w-full max-w-lg max-h-[88vh] rounded-3xl overflow-hidden flex flex-col rw-fade-up">
            <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center">
              <div><h3 className="font-display font-extrabold">{shopDetail.shopName}</h3><p className="text-xs text-slate-500">{shopDetail.distanceKm} km • Est. {shopDetail.deliveryEstimateMin} mins</p></div>
              <button onClick={() => setShopDetail(null)} className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-2 gap-3">
              {shopDetail.products?.map((p: any) => (
                <div key={p.id} className="rw-card overflow-hidden">
                  <img src={resolveAsset(p.images?.[0]?.url)} alt="" className="w-full h-24 object-cover bg-slate-100" />
                  <div className="p-2.5 space-y-1">
                    <p className="font-bold text-xs truncate">{p.name}</p>
                    <p className="font-display text-xs font-extrabold text-rwBlue">{formatINR(p.variants?.[0]?.sellingPrice ?? p.sellingPrice)}</p>
                    <button onClick={() => { setProductModal(p); setSelectedVariant(p.variants?.[0] || null); setQty(1); }} className="w-full py-1.5 rounded-xl bg-rwBlue text-white text-[11px] font-bold">
                      {p.variants?.length > 0 ? 'Choose Pack' : '+ Add'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PRODUCT DETAIL & VARIANT SHEET */}
      {productModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-2">
          <div className="bg-white dark:bg-[#1E293B] w-full max-w-md rounded-3xl overflow-hidden shadow-2xl rw-fade-up">
            <div className="relative h-44 bg-slate-100">
              <img src={resolveAsset(productModal.images?.[0]?.url)} alt="" className="w-full h-full object-cover" />
              <button onClick={() => setProductModal(null)} className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-slate-900 shadow"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-rwBlue">{productModal.brand || 'RocketWheel Fresh'}</p>
                <h3 className="font-display font-extrabold text-lg">{productModal.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{productModal.description}</p>
              </div>
              {productModal.variants?.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Select Pack Size / Variant</p>
                  <div className="grid grid-cols-2 gap-2">
                    {productModal.variants.map((v: any) => (
                      <button
                        key={v.id}
                        onClick={() => setSelectedVariant(v)}
                        className={`p-2.5 rounded-xl border text-left text-xs transition ${
                          selectedVariant?.id === v.id ? 'border-rwBlue bg-indigo-50 dark:bg-rwBlue/20 font-bold' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <p>{v.name}</p>
                        <p className="text-rwBlue dark:text-indigo-300 font-extrabold">{formatINR(v.sellingPrice)} <span className="text-[10px] text-slate-400 font-normal">({v.stockQuantity} left)</span></p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-800 rounded-xl px-2.5 py-1.5">
                  <button onClick={() => setQty(Math.max(1, qty - 1))}><Minus className="w-4 h-4" /></button>
                  <span className="font-extrabold tabular-nums">{qty}</span>
                  <button onClick={() => setQty(qty + 1)}><Plus className="w-4 h-4" /></button>
                </div>
                <button onClick={() => addToCart(productModal.id, selectedVariant?.id, qty)} className="rw-btn-pink px-5 py-3">
                  Add • {formatINR((selectedVariant?.sellingPrice ?? productModal.sellingPrice) * qty)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LOCATION PICKER MODAL */}
      {showLocModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white dark:bg-[#1E293B] w-full max-w-md rounded-3xl p-5 space-y-3 rw-fade-up">
            <div className="flex justify-between items-center"><h3 className="font-display font-extrabold">Delivery Location</h3><button onClick={() => setShowLocModal(false)}><X className="w-5 h-5" /></button></div>
            <button onClick={detectGps} className="rw-btn-ghost w-full py-2 text-xs"><Navigation className="w-4 h-4 text-rwBlue" /> Detect Current GPS</button>
            <LeafletMap latitude={coords.lat} longitude={coords.lng} height="230px" onSelect={(lat, lng) => setCoords({ lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` })} />
            <p className="text-[11px] font-mono text-center text-slate-500">Pin: {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}</p>
            <button onClick={() => setShowLocModal(false)} className="rw-btn-primary w-full py-2.5 text-sm">Confirm Delivery Pin</button>
          </div>
        </div>
      )}

      {/* AUTH MODAL */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={login} className="bg-white dark:bg-[#1E293B] w-full max-w-sm rounded-3xl p-6 space-y-4 rw-fade-up">
            <div className="flex justify-between items-center"><BrandBadge size="md" /><button type="button" onClick={() => setShowAuthModal(false)}><X className="w-5 h-5" /></button></div>
            <h3 className="font-display font-extrabold text-xl">Sign In to RocketWheel</h3>
            <input className="rw-input" required placeholder="Email or Phone" value={authForm.identifier} onChange={(e) => setAuthForm({ ...authForm, identifier: e.target.value })} />
            <input className="rw-input" required type="password" placeholder="Password" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
            <button className="rw-btn-primary w-full py-3" type="submit">Sign In</button>
            <p className="text-[11px] bg-slate-50 dark:bg-slate-900 p-2.5 rounded-xl text-slate-500">Demo: <code>customer@rocketwheel.in</code> / <code>Customer@123</code></p>
          </form>
        </div>
      )}

      {/* Floating Glassmorphic Bottom Navigation */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg rw-glass rw-safe-bottom border-t border-slate-200/70 dark:border-slate-700/70 flex justify-around py-2 z-30">
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'shops', label: 'Shops', icon: Store },
          { id: 'cart', label: 'Cart', icon: ShoppingCart, badge: cart.itemCount },
          { id: 'orders', label: 'Orders', icon: Package, badge: pendingModCount },
          { id: 'profile', label: 'Profile', icon: User },
        ].map((n) => {
          const Icon = n.icon;
          const active = tab === n.id;
          return (
            <button
              key={n.id}
              onClick={() => setTab(n.id as any)}
              className={`relative flex flex-col items-center gap-0.5 text-[10px] font-bold px-3 py-1 rounded-xl transition ${
                active ? 'text-rwBlue dark:text-white bg-indigo-50/90 dark:bg-rwBlue/30' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              {n.label}
              {n.badge ? <span className="absolute -top-0.5 right-0.5 bg-rwPink text-white text-[9px] font-extrabold rounded-full px-1.5 leading-tight">{n.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

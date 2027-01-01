import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Home, LayoutGrid, RotateCcw, Percent, Search, Heart, Package, User, MapPin,
  Star, Plus, Minus, CheckCircle2, AlertTriangle, Navigation, X, LogOut,
  Moon, Sun, ShoppingCart, ChevronDown, Tag,
} from 'lucide-react';
import { createApi } from './lib/api';
import { LeafletMap } from './components/LeafletMap';
import { FoodHome, RestaurantDetailView } from './pages/FoodHome';
import { QuickHomeGrid } from './pages/QuickHomeGrid';
import { SplitCatalogView } from './pages/SplitCatalogView';
import { CheckoutView, PaymentView } from './pages/CheckoutFlow';

const { API_URL, getToken, setTokens, clearTokens, api, resolveAsset, formatINR } = createApi('customer');

const ORDER_STEPS = ['ORDER_PLACED', 'ACCEPTED_BY_VENDOR', 'PREPARING', 'READY_FOR_PICKUP', 'ON_THE_WAY', 'DELIVERED'];

export default function App() {
  const [topTab, setTopTab] = useState<'low_price' | 'groceries' | 'coupons' | 'food'>('groceries');
  const [tab, setTab] = useState<'home' | 'buy_again' | 'offers' | 'orders' | 'cart' | 'saved' | 'profile'>('home');
  const [catalogState, setCatalogState] = useState<{ open: boolean; categoryId: string; title: string }>({
    open: false,
    categoryId: '',
    title: 'All Products',
  });
  const [showPayment, setShowPayment] = useState(false);
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [dark, setDark] = useState(() => localStorage.getItem('rw_cust_theme') === 'dark');
  const [user, setUser] = useState<any>(null);
  const [coords, setCoords] = useState({ lat: 9.9612, lng: 76.2905, label: 'Ravipuram, Kochi' });
  const [showLocModal, setShowLocModal] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [home, setHome] = useState<any>(null);
  const [loadingHome, setLoadingHome] = useState(true);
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
  const [favs, setFavs] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('rw_cust_favs') || '[]'); } catch { return []; }
  });
  const [reviewOrder, setReviewOrder] = useState<any>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authForm, setAuthForm] = useState({ identifier: 'customer@rocketwheel.in', password: '' });
  const [newAddr, setNewAddr] = useState({ label: 'Home', addressLine1: '', city: 'Kochi', state: 'Kerala', postalCode: '682016' });
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);

  const notify = (msg: string, err = false) => {
    const clean = String(msg || '').replace(/\s+/g, ' ').trim();
    const shortMsg = clean.includes("Can't reach database server")
      ? 'Server is waking up — please tap retry in a moment.'
      : clean.length > 140 ? `${clean.slice(0, 140)}…` : clean;
    setToast({ msg: shortMsg, err });
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('rw_cust_theme', dark ? 'dark' : 'light');
  }, [dark]);

  async function loadHome() {
    setLoadingHome(true);
    try { setHome(await api(`/customer/home?lat=${coords.lat}&lng=${coords.lng}`)); }
    catch (e: any) { notify(e.message, true); }
    setLoadingHome(false);
  }

  async function loadAuthedData() {
    try {
      const me = await api('/auth/me');
      setUser(me);
      const [c, o, a] = await Promise.all([api('/customer/cart'), api('/orders/my-orders'), api('/customer/addresses')]);
      setCart(c); setOrders(o); setAddresses(a);
      if (a[0] && !selectedAddrId) setSelectedAddrId(a[0].id);
    } catch { clearTokens(); setUser(null); }
  }

  useEffect(() => { loadHome(); }, [coords.lat, coords.lng]);
  useEffect(() => { if (getToken()) loadAuthedData(); }, []);

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, { auth: { token: getToken() } });
    socket.on('order:status_updated', () => { loadAuthedData(); notify('Order status updated'); });
    socket.on('order:modification_requested', (d: any) => {
      loadAuthedData(); setShowPayment(false); setCatalogState((s) => ({ ...s, open: false })); setTab('orders');
      notify(`Action required: ${d.shopName || 'Vendor'} suggested order changes`, true);
    });
    socket.on('delivery:location_update', () => loadAuthedData());
    return () => { socket.disconnect(); };
  }, [user?.id]);

  function toggleFav(id: string) {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      localStorage.setItem('rw_cust_favs', JSON.stringify(next));
      return next;
    });
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api('/auth/login', { method: 'POST', body: JSON.stringify(authForm) });
      setTokens(res.accessToken, res.refreshToken);
      setShowAuthModal(false);
      await loadAuthedData();
      notify('Signed in successfully');
    } catch (err: any) { notify(err.message, true); }
  }

  async function addToCart(productId: string, variantId?: string | null, quantity = 1) {
    if (!user) { setShowAuthModal(true); return notify('Please sign in to add items'); }
    try {
      setCart(await api('/customer/cart/items', { method: 'POST', body: JSON.stringify({ productId, variantId: variantId || null, quantity }) }));
      setProductModal(null);
      notify('Added to cart');
    } catch (err: any) { notify(err.message, true); }
  }

  async function updateQty(itemId: string, quantity: number) {
    try { setCart(await api(`/customer/cart/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) })); }
    catch (err: any) { notify(err.message, true); }
  }

  async function applyCoupon(overrideCode?: string) {
    const code = (overrideCode ?? couponCode).trim().toUpperCase();
    if (!code) return notify('Enter a coupon code', true);
    setCouponCode(code);
    try {
      if (!cart.subtotal) {
        notify(`Code ${code} saved — add items to apply!`);
        return;
      }
      const res = await api('/customer/coupons/validate', { method: 'POST', body: JSON.stringify({ code, subtotal: cart.subtotal }) });
      setAppliedCoupon({ code: res.coupon.code, discount: res.discount });
      notify(`Saved ${formatINR(res.discount)} with ${res.coupon.code}`);
    } catch (err: any) { notify(err.message, true); }
  }

  async function placeOrder(methodOverride?: 'UPI' | 'ONLINE' | 'COD', notesOverride?: string) {
    if (!user) { setShowAuthModal(true); return; }
    if (!selectedAddrId) {
      setShowPayment(false); setTab('profile');
      return notify('Please save/select a delivery address', true);
    }
    const method = methodOverride || paymentMethod;
    try {
      const res = await api('/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({
          addressId: selectedAddrId,
          paymentMethod: method,
          couponCode: appliedCoupon?.code || null,
          notes: notesOverride ?? checkoutNotes ?? 'Express delivery',
        }),
      });
      setAppliedCoupon(null); setCouponCode(''); setShowPayment(false); setCheckoutNotes('');
      setCatalogState((s) => ({ ...s, open: false }));
      await loadAuthedData(); setTab('orders');
      notify(`Order ${res.order.orderNumber} placed!`);
    } catch (err: any) { notify(err.message, true); }
  }

  async function reorderOrder(vo: any) {
    if (!user) { setShowAuthModal(true); return; }
    let added = 0;
    for (const it of vo.items || []) {
      if (!it.isRemoved && it.productId) {
        try {
          await api('/customer/cart/items', { method: 'POST', body: JSON.stringify({ productId: it.productId, variantId: it.variantId || null, quantity: Math.max(1, it.quantity) }) });
          added++;
        } catch { /* skip */ }
      }
    }
    await loadAuthedData(); setTab('cart');
    notify(added > 0 ? `Added ${added} item(s) to cart` : 'Items unavailable right now', added === 0);
  }

  async function openRestaurant(shop: any) {
    setShopDetail(await api(`/vendors/public/${shop.id}?lat=${coords.lat}&lng=${coords.lng}`));
  }

  function openProduct(p: any) {
    setProductModal(p); setSelectedVariant(p.variants?.[0] || null); setQty(1);
    if (user) api(`/customer/recently-viewed/${p.id}`, { method: 'POST' }).catch(() => {});
  }

  function startVoiceSearch() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { setShowSearch(true); return notify('Voice search not supported here'); }
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.onresult = (ev: any) => {
      setSearchQuery(ev.results[0][0].transcript);
      setShowSearch(true);
    };
    rec.start();
    notify('Listening…');
  }

  async function respondModification(modId: string, action: 'ACCEPT_ALL' | 'REJECT_ALL') {
    await api(`/orders/modifications/${modId}/respond`, { method: 'POST', body: JSON.stringify({ action }) });
    await loadAuthedData();
    notify(action === 'ACCEPT_ALL' ? 'Approved — shop can pack now' : 'Changes rejected');
  }

  async function respondModItem(modId: string, modificationItemId: string, decision: 'APPROVED' | 'REJECTED' | 'REMOVAL_APPROVED') {
    await api(`/orders/modifications/${modId}/respond`, { method: 'POST', body: JSON.stringify({ action: 'ITEM_DECISIONS', decisions: [{ modificationItemId, decision }] }) });
    await loadAuthedData(); notify('Decision saved');
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewOrder) return;
    await api('/admin/reviews', { method: 'POST', body: JSON.stringify({ targetType: 'VENDOR', targetId: reviewOrder.vendorId, vendorOrderId: reviewOrder.id, rating: reviewRating, comment: reviewComment || 'Great!' }) });
    setReviewOrder(null); setReviewComment(''); notify('Thanks for your rating!');
  }

  const allProducts = [
    ...(home?.popularProducts || []),
    ...(home?.trendingProducts || []),
    ...(home?.recommendedProducts || []),
    ...(home?.bestOffers || []),
  ].filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i);

  const foodSlugs = new Set(['food', 'bakery', 'meat', 'beverages', 'snacks']);
  const foodDishes = allProducts.filter((p) => {
    const c = home?.categories?.find((x: any) => x.id === p.categoryId);
    return foodSlugs.has((c?.slug || '').toLowerCase());
  });

  const cartQtyMap: Record<string, number> = {};
  const cartItemMap: Record<string, any> = {};
  (cart.groups || []).forEach((g: any) => g.items.forEach((it: any) => {
    cartQtyMap[it.productId] = (cartQtyMap[it.productId] || 0) + it.quantity;
    if (!cartItemMap[it.productId]) cartItemMap[it.productId] = it;
  }));

  const pendingModCount = orders.reduce(
    (sum, o) => sum + (o.vendorOrders || []).filter((vo: any) => vo.modifications?.some((m: any) => m.status === 'PENDING_CUSTOMER_APPROVAL')).length,
    0
  );

  const selectedAddress = addresses.find((a) => a.id === selectedAddrId) || addresses[0] || null;
  const searchResults = searchQuery
    ? allProducts.filter((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase()) || (p.brand || '').toLowerCase().includes(searchQuery.toLowerCase()))
    : [];

  return (
    <div className="min-h-screen bg-white dark:bg-[#0F172A] max-w-lg mx-auto shadow-xl relative">
      {/* Compact White Location Header (Home, Buy Again, Offers, Orders, Saved, Profile) */}
      {tab !== 'cart' && (
        <header className="sticky top-0 z-30 h-[54px] bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md px-4 flex items-center justify-between gap-2 border-b border-slate-100/80 dark:border-slate-800 rw-safe-top">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#2525D9] overflow-hidden shrink-0">
              <img src="/brand/rocketwheel-logo-blue.jpg" alt="RocketWheel" className="w-full h-full object-contain" />
            </div>
            <button onClick={() => setShowLocModal(true)} className="text-left min-w-0">
              <div className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#F00062] shrink-0" />
                <span className="font-display text-[13px] font-extrabold text-[#0F172A] dark:text-white truncate">{coords.label}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
              <p className="text-[10px] text-slate-500 leading-tight pl-4">Express • 16–25 mins</p>
            </button>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button onClick={() => setTab('saved')} className="relative p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200" aria-label="Saved">
              <Heart className="w-4 h-4" />
              {favs.length > 0 && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#F00062] text-white text-[9px] font-extrabold flex items-center justify-center">{favs.length}</span>}
            </button>
            <button onClick={() => setDark(!dark)} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200" aria-label="Theme">
              {dark ? <Sun className="w-4 h-4 text-[#FFA52B]" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>
      )}

      {toast && (
        <div className={`fixed bottom-28 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-full text-xs font-bold text-white shadow-xl max-w-[90%] text-center pointer-events-none rw-fade-up ${toast.err ? 'bg-[#F00062]' : 'bg-[#0F172A] dark:bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {/* PAGE 1: HOME (Quick Commerce Grid + Low Price + Food + Coupons) */}
      {tab === 'home' && (
        loadingHome ? (
          <div className="p-4 space-y-4">
            <div className="h-11 rounded-full rw-skeleton" />
            <div className="h-14 rounded-xl rw-skeleton" />
            <div className="grid grid-cols-4 gap-2.5">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-square rounded-2xl rw-skeleton" />)}</div>
          </div>
        ) : (
          <QuickHomeGrid
            topTab={topTab}
            setTopTab={setTopTab}
            categories={home?.categories || []}
            products={allProducts}
            onOpenCategory={(categoryId, title) => setCatalogState({ open: true, categoryId, title: title || 'All Products' })}
            onSelectProduct={openProduct}
            onQuickAdd={(p) => addToCart(p.id, null, 1)}
            onSearchFocus={() => setShowSearch(true)}
            onVoiceSearch={startVoiceSearch}
            onApplyCouponCode={(code) => applyCoupon(code)}
            resolveAsset={resolveAsset}
            formatINR={formatINR}
            cartQtyMap={cartQtyMap}
            cartItemMap={cartItemMap}
            onUpdateCartQty={updateQty}
            foodSlot={
              <FoodHome
                restaurants={home?.nearbyShops || []}
                dishes={foodDishes.length ? foodDishes : allProducts}
                categories={home?.categories || []}
                favs={favs}
                toggleFav={toggleFav}
                onOpenRestaurant={openRestaurant}
                onAddDish={(p) => (p.variants?.length > 0 ? openProduct(p) : addToCart(p.id, null, 1))}
                resolveAsset={resolveAsset}
                formatINR={formatINR}
                cartQtyMap={cartQtyMap}
                onSearchFocus={() => setShowSearch(true)}
              />
            }
          />
        )
      )}

      {/* BUY AGAIN TAB */}
      {tab === 'buy_again' && (
        <main className="p-4 pb-28 space-y-4 rw-fade-up">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-extrabold">Buy Again</h1>
            <button onClick={() => setTab('orders')} className="text-xs font-bold text-[#2525D9]">All orders{pendingModCount ? ` (${pendingModCount})` : ''}</button>
          </div>
          {!user ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
              <RotateCcw className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold">Sign in to reorder past items</p>
              <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary px-6 py-2.5 text-xs">Sign In</button>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <Package className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold">No previous orders yet</p>
              <button onClick={() => setCatalogState({ open: true, categoryId: '', title: 'All Groceries' })} className="rw-btn-primary px-5 py-2 text-xs">Start Shopping</button>
            </div>
          ) : (
            <div className="space-y-3">
              {orders.flatMap((o) => o.vendorOrders || []).map((vo: any) => (
                <div key={vo.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <div>
                      <p className="font-display font-bold text-sm">{vo.vendor?.shopName}</p>
                      <p className="text-[11px] text-slate-500">{vo.items?.length || 0} items • {formatINR(vo.totalAmount)}</p>
                    </div>
                    <button onClick={() => reorderOrder(vo)} className="px-4 py-1.5 rounded-full bg-[#2525D9] text-white text-xs font-extrabold">Reorder</button>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {(vo.items || []).map((it: any) => `${it.quantity}× ${it.productName}`).join(', ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </main>
      )}

      {/* OFFERS TAB */}
      {tab === 'offers' && (
        <main className="p-4 pb-28 space-y-4 rw-fade-up">
          <h1 className="font-display text-xl font-extrabold">Offers &amp; Coupons</h1>
          {[
            { code: 'ROCKET20', title: '20% OFF on Orders above ₹299', desc: 'Max ₹100 savings on groceries & meals' },
            { code: 'WELCOME50', title: 'Flat ₹50 OFF on First Order', desc: 'Valid above ₹199 across all local shops' },
          ].map((cp) => (
            <div key={cp.code} className="rounded-2xl bg-[#FAF6EE] dark:bg-slate-800 border border-[#EFE8D8] dark:border-slate-700 p-4 flex items-center justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[#2525D9] bg-white dark:bg-slate-900 px-2 py-0.5 rounded-lg">
                  <Tag className="w-3 h-3 text-[#F00062]" /> {cp.code}
                </span>
                <p className="font-display font-extrabold text-sm">{cp.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">{cp.desc}</p>
              </div>
              <button onClick={() => applyCoupon(cp.code)} className="shrink-0 px-4 py-2 rounded-full bg-[#2525D9] text-white text-xs font-extrabold">Apply</button>
            </div>
          ))}
        </main>
      )}

      {/* SAVED / WISHLIST TAB */}
      {tab === 'saved' && (
        <main className="p-4 pb-28 space-y-3 rw-fade-up">
          <h1 className="font-display text-xl font-extrabold">Saved &amp; Favourites</h1>
          {favs.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <Heart className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold">No saved items yet</p>
              <p className="text-xs text-slate-500">Tap the heart icon on products or restaurants.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {allProducts.filter((p) => favs.includes(p.id)).map((p) => (
                <div key={p.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                  <button onClick={() => openProduct(p)} className="w-full aspect-square block rounded-xl overflow-hidden bg-slate-50">
                    <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-full object-cover" />
                  </button>
                  <p className="text-xs font-bold truncate">{p.name}</p>
                  <div className="flex justify-between items-center">
                    <span className="font-display font-extrabold text-xs">{formatINR(p.variants?.[0]?.sellingPrice ?? p.sellingPrice)}</span>
                    <button onClick={() => toggleFav(p.id)} className="text-[#F00062]"><Heart className="w-4 h-4 fill-[#F00062]" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      )}

      {/* PAGE 4: CHECKOUT VIEW */}
      {tab === 'cart' && (
        cart.groups.length === 0 ? (
          <main className="p-4 pb-28 rw-fade-up">
            <h1 className="font-display text-xl font-extrabold mb-4">Checkout</h1>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
              <ShoppingCart className="w-10 h-10 mx-auto text-slate-300" />
              <p className="font-display font-bold">Your cart is empty</p>
              <button onClick={() => setTab('home')} className="rw-btn-primary text-xs px-5 py-2.5">Browse Categories</button>
            </div>
          </main>
        ) : (
          <CheckoutView
            cart={cart}
            products={allProducts}
            address={selectedAddress}
            appliedCoupon={appliedCoupon}
            onBack={() => setTab('home')}
            onOpenSearch={() => setShowSearch(true)}
            onChangeAddress={() => setTab('profile')}
            onUpdateQty={updateQty}
            onQuickAddProduct={(p) => (p.variants?.length > 0 ? openProduct(p) : addToCart(p.id, null, 1))}
            onProceedCash={(notes) => { setCheckoutNotes(notes); setPaymentMethod('COD'); placeOrder('COD', notes); }}
            onProceedOnline={(notes) => { setCheckoutNotes(notes); setPaymentMethod('UPI'); setShowPayment(true); }}
            resolveAsset={resolveAsset}
            formatINR={formatINR}
          />
        )
      )}

      {/* ORDERS & LIVE TRACKING TAB */}
      {tab === 'orders' && (
        <main className="p-4 pb-28 space-y-4 rw-fade-up">
          <h1 className="font-display text-xl font-extrabold">Orders &amp; Tracking</h1>
          {!user ? (
            <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary w-full py-3">Sign in to view orders</button>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500">No orders yet.</div>
          ) : orders.map((order) => (
            <div key={order.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800">
                <div><p className="font-mono text-xs font-extrabold text-[#2525D9]">{order.orderNumber}</p><p className="text-[10px] text-slate-500">{new Date(order.createdAt).toLocaleString()}</p></div>
                <span className="font-display font-extrabold text-sm">{formatINR(order.totalAmount)}</span>
              </div>
              {order.vendorOrders.map((vo: any) => {
                const pendingMod = vo.modifications?.find((m: any) => m.status === 'PENDING_CUSTOMER_APPROVAL');
                const activeAssignment = vo.deliveryAssignments?.[0];
                const stepIdx = Math.max(0, ORDER_STEPS.indexOf(vo.status));
                return (
                  <div key={vo.id} className="rounded-xl bg-slate-50 dark:bg-[#1E293B] p-3 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <p className="font-display font-bold text-xs">{vo.vendor?.shopName}</p>
                      <span className="text-[10px] font-extrabold text-[#2525D9] bg-indigo-100 dark:bg-indigo-950/60 px-2 py-0.5 rounded-full">{vo.status.replace(/_/g, ' ')}</span>
                    </div>
                    <div className="flex gap-1">
                      {ORDER_STEPS.map((st, idx) => (
                        <div key={st} className={`h-1 flex-1 rounded-full ${idx <= stepIdx && !['CANCELLED', 'REJECTED_BY_VENDOR'].includes(vo.status) ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
                      ))}
                    </div>
                    {vo.deliveryOtp && ['READY_FOR_PICKUP', 'DELIVERY_PARTNER_ASSIGNED', 'PICKED_UP', 'ON_THE_WAY'].includes(vo.status) && (
                      <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 px-3 py-1.5 flex justify-between items-center text-xs">
                        <span className="font-semibold text-emerald-800 dark:text-emerald-200">Delivery OTP</span>
                        <span className="font-mono font-extrabold text-emerald-700 text-sm tracking-widest">{vo.deliveryOtp}</span>
                      </div>
                    )}
                    {pendingMod && (
                      <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-3 space-y-2 text-xs">
                        <p className="font-bold text-amber-900 flex items-center gap-1"><AlertTriangle className="w-4 h-4" /> Vendor Proposed Changes</p>
                        {pendingMod.items.map((mi: any) => (
                          <div key={mi.id} className="bg-white rounded-lg p-2 space-y-1 text-[11px]">
                            <p className="line-through text-rose-600">Original: {mi.originalQuantity}× {mi.originalProductName}</p>
                            <p className="font-semibold text-emerald-700">{mi.type === 'REMOVE_ITEM' ? 'Remove item' : `Suggested: ${mi.replacementQuantity}× ${mi.replacementProductName} (${formatINR(mi.replacementPrice)})`}</p>
                            <div className="flex gap-1.5">
                              <button onClick={() => respondModItem(pendingMod.id, mi.id, mi.type === 'REMOVE_ITEM' ? 'REMOVAL_APPROVED' : 'APPROVED')} className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold">Approve</button>
                              <button onClick={() => respondModItem(pendingMod.id, mi.id, 'REJECTED')} className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold">Reject</button>
                            </div>
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <button onClick={() => respondModification(pendingMod.id, 'ACCEPT_ALL')} className="flex-1 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">Accept All</button>
                          <button onClick={() => respondModification(pendingMod.id, 'REJECT_ALL')} className="flex-1 py-1.5 rounded-lg bg-rose-600 text-white font-bold">Reject All</button>
                        </div>
                      </div>
                    )}
                    {activeAssignment?.deliveryPartner?.currentLatitude && vo.status !== 'DELIVERED' && (
                      <LeafletMap latitude={activeAssignment.deliveryPartner.currentLatitude} longitude={activeAssignment.deliveryPartner.currentLongitude} height="150px" markers={[{ lat: activeAssignment.deliveryPartner.currentLatitude, lng: activeAssignment.deliveryPartner.currentLongitude, label: activeAssignment.deliveryPartner.fullName }]} />
                    )}
                    <div className="flex gap-2">
                      <button onClick={() => reorderOrder(vo)} className="rw-btn-ghost flex-1 py-1.5 text-[11px]"><RotateCcw className="w-3 h-3" /> Reorder</button>
                      {vo.status === 'DELIVERED' && (
                        <button onClick={() => { setReviewOrder(vo); setReviewRating(5); }} className="rw-btn-ghost flex-1 py-1.5 text-[11px] text-amber-600"><Star className="w-3 h-3 fill-amber-400" /> Rate</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </main>
      )}

      {/* PROFILE & ADDRESSES TAB */}
      {tab === 'profile' && (
        <main className="p-4 pb-28 space-y-4 rw-fade-up">
          {!user ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#2525D9] overflow-hidden shadow-md">
                <img src="/brand/rocketwheel-logo-blue.jpg" alt="RocketWheel" className="w-full h-full object-contain" />
              </div>
              <p className="text-xs text-slate-500">Sign in to manage addresses, saved items and live orders.</p>
              <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary w-full py-3">Sign In</button>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex justify-between items-center">
                <div><h2 className="font-display font-extrabold text-lg">{user.fullName}</h2><p className="text-xs text-slate-500">{user.email} • {user.phone}</p></div>
                <button onClick={() => { clearTokens(); setUser(null); setOrders([]); }} className="p-2 rounded-xl bg-rose-50 text-rose-600"><LogOut className="w-4 h-4" /></button>
              </div>
              <button onClick={() => setTab('orders')} className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex justify-between items-center text-left">
                <span className="font-display font-bold text-sm flex items-center gap-2"><Package className="w-4 h-4 text-[#2525D9]" /> My Orders &amp; Tracking</span>
                <span className="text-xs font-bold text-[#2525D9]">{orders.length}</span>
              </button>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <h3 className="font-display font-bold text-sm">Saved Addresses</h3>
                {addresses.map((a) => (
                  <div key={a.id} onClick={() => setSelectedAddrId(a.id)} className={`p-3 rounded-xl border text-xs cursor-pointer flex justify-between ${selectedAddrId === a.id ? 'border-[#2525D9] bg-indigo-50/50 dark:bg-indigo-950/30' : 'border-slate-200 dark:border-slate-700'}`}>
                    <div><p className="font-bold">{a.label}</p><p className="text-slate-500">{a.addressLine1}, {a.city}</p></div>
                    {selectedAddrId === a.id && <CheckCircle2 className="w-4 h-4 text-[#2525D9]" />}
                  </div>
                ))}
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  const added = await api('/customer/addresses', { method: 'POST', body: JSON.stringify({ ...newAddr, latitude: coords.lat, longitude: coords.lng }) });
                  setAddresses([added, ...addresses]); setSelectedAddrId(added.id); setNewAddr({ ...newAddr, addressLine1: '' }); notify('Address saved');
                }} className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <input className="rw-input text-xs py-2" required placeholder="Flat / Street Address *" value={newAddr.addressLine1} onChange={(e) => setNewAddr({ ...newAddr, addressLine1: e.target.value })} />
                  <button type="submit" className="rw-btn-primary w-full py-2 text-xs">Save Current Map Pin Address</button>
                </form>
              </div>
            </>
          )}
        </main>
      )}

      {/* PAGES 2 & 3: FULL-SCREEN SPLIT-PANE CATEGORY / PRODUCT CATALOG */}
      {catalogState.open && (
        <SplitCatalogView
          title={catalogState.title}
          addressLabel={coords.label}
          categories={home?.categories || []}
          products={allProducts}
          selectedCategoryId={catalogState.categoryId}
          onSelectCategory={(categoryId, title) => setCatalogState({ open: true, categoryId, title })}
          onBack={() => setCatalogState((s) => ({ ...s, open: false }))}
          onOpenLocation={() => setShowLocModal(true)}
          onOpenSearch={() => setShowSearch(true)}
          onSelectProduct={openProduct}
          onQuickAdd={(p) => addToCart(p.id, null, 1)}
          onUpdateCartQty={updateQty}
          cart={cart}
          cartQtyMap={cartQtyMap}
          cartItemMap={cartItemMap}
          favs={favs}
          toggleFav={toggleFav}
          onViewCart={() => { setCatalogState((s) => ({ ...s, open: false })); setTab('cart'); }}
          resolveAsset={resolveAsset}
          formatINR={formatINR}
        />
      )}

      {/* PAGE 5: FULL-SCREEN PAYMENT VIEW */}
      {showPayment && (
        <PaymentView
          cart={cart}
          couponCode={couponCode}
          setCouponCode={setCouponCode}
          appliedCoupon={appliedCoupon}
          onApplyCoupon={() => applyCoupon()}
          onQuickApplyCode={(c) => applyCoupon(c)}
          paymentMethod={paymentMethod}
          setPaymentMethod={setPaymentMethod}
          onBack={() => setShowPayment(false)}
          onPlaceOrder={() => placeOrder(paymentMethod, checkoutNotes)}
          formatINR={formatINR}
        />
      )}

      {/* Full-Screen Restaurant Detail View */}
      {shopDetail && (
        <RestaurantDetailView
          shop={shopDetail}
          onBack={() => setShopDetail(null)}
          onAddItem={(p) => (p.variants?.length > 0 ? openProduct(p) : addToCart(p.id, null, 1))}
          resolveAsset={resolveAsset}
          formatINR={formatINR}
        />
      )}

      {/* Search Overlay */}
      {showSearch && (
        <div className="fixed inset-0 z-50 bg-white dark:bg-[#0F172A] max-w-lg mx-auto flex flex-col">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 rw-safe-top">
            <Search className="w-4 h-4 text-slate-400" />
            <input autoFocus className="flex-1 bg-transparent outline-none text-sm" placeholder="Search dishes, groceries, brands..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
            <button onClick={() => { setShowSearch(false); setSearchQuery(''); }} className="p-1.5"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {searchResults.map((p) => (
              <button key={p.id} onClick={() => { setShowSearch(false); openProduct(p); }} className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-left">
                <img src={resolveAsset(p.images?.[0]?.url)} alt="" className="w-12 h-12 rounded-lg object-cover bg-slate-100" />
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-xs truncate">{p.name}</p>
                  <p className="text-[11px] text-slate-500">{p.brand || p.vendor?.shopName} • {formatINR(p.variants?.[0]?.sellingPrice ?? p.sellingPrice)}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Product Detail / Variant Picker Sheet */}
      {productModal && (
        <div className="fixed inset-0 z-[55] bg-black/60 flex items-end sm:items-center justify-center p-2">
          <div className="bg-white dark:bg-[#1E293B] w-full max-w-md rounded-3xl overflow-hidden shadow-2xl rw-fade-up">
            <div className="relative h-48 bg-slate-100">
              <img src={resolveAsset(productModal.images?.[0]?.url)} alt="" className="w-full h-full object-cover" />
              <button onClick={() => setProductModal(null)} className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-slate-900"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <p className="text-[10px] font-bold uppercase text-[#2525D9]">{productModal.brand || 'RocketWheel'}</p>
                <h3 className="font-display font-extrabold text-lg">{productModal.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{productModal.description}</p>
              </div>
              {productModal.variants?.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {productModal.variants.map((v: any) => (
                    <button key={v.id} onClick={() => setSelectedVariant(v)} className={`p-2.5 rounded-xl border text-left text-xs ${selectedVariant?.id === v.id ? 'border-[#2525D9] bg-indigo-50 dark:bg-indigo-950/40 font-bold' : 'border-slate-200 dark:border-slate-700'}`}>
                      <p>{v.name}</p>
                      <p className="text-[#2525D9] font-extrabold">{formatINR(v.sellingPrice)}</p>
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-800 rounded-xl px-2.5 py-1.5">
                  <button onClick={() => setQty(Math.max(1, qty - 1))}><Minus className="w-4 h-4" /></button>
                  <span className="font-extrabold">{qty}</span>
                  <button onClick={() => setQty(qty + 1)}><Plus className="w-4 h-4" /></button>
                </div>
                <button onClick={() => addToCart(productModal.id, selectedVariant?.id, qty)} className="rw-btn-primary px-6 py-3 rounded-full">
                  Add • {formatINR((selectedVariant?.sellingPrice ?? productModal.sellingPrice) * qty)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Location Modal */}
      {showLocModal && (
        <div className="fixed inset-0 z-[55] bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-[#1E293B] w-full max-w-md rounded-3xl p-5 space-y-3">
            <div className="flex justify-between"><h3 className="font-display font-extrabold">Delivery Location</h3><button onClick={() => setShowLocModal(false)}><X className="w-5 h-5" /></button></div>
            <button onClick={() => navigator.geolocation?.getCurrentPosition((p) => { setCoords({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'Current GPS' }); notify('GPS detected'); })} className="rw-btn-ghost w-full py-2 text-xs"><Navigation className="w-4 h-4 text-[#2525D9]" /> Detect GPS</button>
            <LeafletMap latitude={coords.lat} longitude={coords.lng} height="220px" onSelect={(lat, lng) => setCoords({ lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` })} />
            <button onClick={() => setShowLocModal(false)} className="rw-btn-primary w-full py-2.5 text-sm">Confirm Location</button>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-3">
          <form onSubmit={login} className="bg-white dark:bg-[#1E293B] w-full max-w-sm rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <div className="w-10 h-10 rounded-xl bg-[#2525D9] overflow-hidden"><img src="/brand/rocketwheel-logo-blue.jpg" alt="RocketWheel" className="w-full h-full object-contain" /></div>
              <button type="button" onClick={() => setShowAuthModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <h3 className="font-display font-extrabold text-lg">Sign In</h3>
            <input className="rw-input" required placeholder="Email or Phone" value={authForm.identifier} onChange={(e) => setAuthForm({ ...authForm, identifier: e.target.value })} />
            <input className="rw-input" required type="password" placeholder="Password" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
            <button className="rw-btn-primary w-full py-2.5" type="submit">Sign In</button>
            <p className="text-[11px] text-slate-500">Demo: <code>customer@rocketwheel.in</code> / <code>Customer@123</code></p>
          </form>
        </div>
      )}

      {/* Rating Modal */}
      {reviewOrder && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-3">
          <form onSubmit={submitReview} className="bg-white dark:bg-[#1E293B] w-full max-w-sm rounded-3xl p-5 space-y-3">
            <div className="flex justify-between"><h3 className="font-display font-extrabold">Rate {reviewOrder.vendor?.shopName}</h3><button type="button" onClick={() => setReviewOrder(null)}><X className="w-5 h-5" /></button></div>
            <div className="flex justify-center gap-2">{[1, 2, 3, 4, 5].map((s) => <button key={s} type="button" onClick={() => setReviewRating(s)}><Star className={`w-7 h-7 ${s <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} /></button>)}</div>
            <textarea className="rw-input text-xs" placeholder="Write a quick review..." value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} />
            <button type="submit" className="rw-btn-primary w-full py-2.5 text-sm">Submit Review</button>
          </form>
        </div>
      )}

      {/* Page 1 Signature Floating Pill Bottom Nav + Circular Action Bubble */}
      {tab !== 'cart' && !catalogState.open && !shopDetail && !showPayment && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[488px] z-30 flex items-center gap-2.5 rw-safe-bottom">
          <nav className="flex-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg rounded-full border border-slate-200/80 dark:border-slate-700/80 shadow-[0_8px_28px_rgba(15,23,42,0.12)] grid grid-cols-4 px-1.5 py-1">
            {[
              { id: 'home', label: 'Home', icon: Home, act: () => setTab('home') },
              { id: 'categories', label: 'Categories', icon: LayoutGrid, act: () => setCatalogState({ open: true, categoryId: '', title: 'All Categories' }) },
              { id: 'buy_again', label: 'Buy Again', icon: RotateCcw, act: () => setTab('buy_again') },
              { id: 'offers', label: 'Offers', icon: Percent, act: () => setTab('offers') },
            ].map(({ id, label, icon: Icon, act }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  onClick={act}
                  className={`flex flex-col items-center justify-center py-1.5 rounded-full transition ${
                    active ? 'bg-slate-100 dark:bg-slate-800 text-[#F00062] font-bold' : 'text-slate-600 dark:text-slate-400 font-medium'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
                  <span className="text-[10px] mt-0.5 leading-tight">{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Circular Action Bubble: Cart (when items exist) or Account */}
          <button
            onClick={() => (cart.itemCount > 0 ? setTab('cart') : setTab('profile'))}
            aria-label={cart.itemCount > 0 ? 'Open Cart' : 'Account'}
            className="relative w-14 h-14 rounded-full bg-[#2525D9] text-white shadow-[0_8px_24px_rgba(37,37,217,0.38)] flex flex-col items-center justify-center shrink-0 active:scale-95 transition"
          >
            {cart.itemCount > 0 ? (
              <>
                <ShoppingCart className="w-5 h-5" />
                <span className="text-[9px] font-extrabold">{cart.itemCount}</span>
              </>
            ) : (
              <>
                <User className="w-5 h-5" />
                <span className="text-[8px] font-bold">Account</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

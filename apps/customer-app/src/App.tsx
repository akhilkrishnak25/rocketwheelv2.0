import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Home, Search, Heart, Package, User, MapPin, Star, Clock, Plus, Minus,
  Tag, CheckCircle2, AlertTriangle, Navigation, X, LogOut, Moon, Sun,
  UtensilsCrossed, ShoppingBasket, ShoppingCart, ChevronRight, RotateCcw,
  CreditCard, Smartphone, Banknote, ShieldCheck, ArrowRight,
} from 'lucide-react';
import { createApi } from './lib/api';
import { LeafletMap } from '../../admin-web/src/components/LeafletMap';
import { FoodHome, RestaurantDetailView } from './pages/FoodHome';
import { GroceryHome } from './pages/GroceryHome';

const { API_URL, getToken, setTokens, clearTokens, api, resolveAsset, formatINR } = createApi('customer');

const ORDER_STEPS = ['ORDER_PLACED', 'ACCEPTED_BY_VENDOR', 'PREPARING', 'READY_FOR_PICKUP', 'ON_THE_WAY', 'DELIVERED'];

export default function App() {
  const [mode, setMode] = useState<'food' | 'grocery'>('food');
  const [tab, setTab] = useState<'home' | 'saved' | 'cart' | 'orders' | 'profile'>('home');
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
  const [deliverySlot, setDeliverySlot] = useState('Express (20–30 mins)');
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
      loadAuthedData(); setTab('orders');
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

  async function applyCoupon() {
    try {
      const res = await api('/customer/coupons/validate', { method: 'POST', body: JSON.stringify({ code: couponCode, subtotal: cart.subtotal }) });
      setAppliedCoupon({ code: res.coupon.code, discount: res.discount });
      notify(`Saved ${formatINR(res.discount)} with ${res.coupon.code}`);
    } catch (err: any) { notify(err.message, true); }
  }

  async function checkout() {
    if (!user) { setShowAuthModal(true); return; }
    if (!selectedAddrId) { setTab('profile'); return notify('Please save/select a delivery address', true); }
    try {
      const res = await api('/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({ addressId: selectedAddrId, paymentMethod, couponCode: appliedCoupon?.code || null, notes: deliverySlot }),
      });
      setAppliedCoupon(null); setCouponCode('');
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
  const groceryProducts = allProducts.filter((p) => !foodDishes.some((d) => d.id === p.id));

  const cartQtyMap: Record<string, number> = {};
  (cart.groups || []).forEach((g: any) => g.items.forEach((it: any) => { cartQtyMap[it.productId] = (cartQtyMap[it.productId] || 0) + it.quantity; }));

  const pendingModCount = orders.reduce(
    (sum, o) => sum + (o.vendorOrders || []).filter((vo: any) => vo.modifications?.some((m: any) => m.status === 'PENDING_CUSTOMER_APPROVAL')).length,
    0
  );

  const searchResults = searchQuery
    ? allProducts.filter((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase()) || (p.brand || '').toLowerCase().includes(searchQuery.toLowerCase()))
    : [];

  return (
    <div className="min-h-screen bg-white dark:bg-[#0F172A] max-w-lg mx-auto shadow-xl relative pb-28">
      {/* Crisp Minimal Native-Style Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-b border-slate-100 dark:border-slate-800 px-4 pt-3 pb-2.5 space-y-2.5 rw-safe-top">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#2525D9] overflow-hidden shrink-0">
              <img src="/brand/rocketwheel-logo-blue.jpg" alt="RocketWheel" className="w-full h-full object-contain" />
            </div>
            <button onClick={() => setShowLocModal(true)} className="text-left min-w-0">
              <div className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-rwPink shrink-0" />
                <span className="font-display text-sm font-extrabold text-[#0F172A] dark:text-white truncate">{coords.label}</span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
              <p className="text-[10px] text-slate-500 pl-4">RocketWheel Express • 20–30 mins</p>
            </button>
          </div>
          <button onClick={() => setDark(!dark)} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0">
            {dark ? <Sun className="w-4 h-4 text-rwOrange" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Distinct Dual Experience Switcher: Swiggy Food vs JioMart Grocery */}
        {tab === 'home' && (
          <div className="grid grid-cols-2 bg-slate-100 dark:bg-slate-800 rounded-xl p-1 gap-1">
            <button
              onClick={() => setMode('food')}
              className={`py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                mode === 'food'
                  ? 'bg-white dark:bg-slate-900 text-rwPink shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <UtensilsCrossed className="w-3.5 h-3.5" /> Food Delivery
            </button>
            <button
              onClick={() => setMode('grocery')}
              className={`py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                mode === 'grocery'
                  ? 'bg-white dark:bg-slate-900 text-rwBlue shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ShoppingBasket className="w-3.5 h-3.5" /> Fresh Grocery
            </button>
          </div>
        )}
      </header>

      {toast && (
        <div className={`fixed bottom-28 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full text-xs font-bold text-white shadow-xl max-w-[90%] text-center pointer-events-none rw-fade-up ${toast.err ? 'bg-rwPink' : 'bg-[#0F172A] dark:bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {/* HOME TAB: TWO DISTINCT EXPERIENCES */}
      {tab === 'home' && (
        loadingHome ? (
          <div className="p-4 space-y-4">
            <div className="h-12 rounded-2xl rw-skeleton" />
            <div className="h-32 rounded-2xl rw-skeleton" />
            <div className="grid grid-cols-2 gap-3"><div className="h-44 rounded-2xl rw-skeleton" /><div className="h-44 rounded-2xl rw-skeleton" /></div>
          </div>
        ) : mode === 'food' ? (
          <div className="pt-3">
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
          </div>
        ) : (
          <GroceryHome
            products={groceryProducts.length ? groceryProducts : allProducts}
            categories={home?.categories || []}
            recentlyViewed={home?.recentlyViewed || []}
            favs={favs}
            toggleFav={toggleFav}
            onSelectProduct={openProduct}
            onQuickAdd={(p) => addToCart(p.id, null, 1)}
            resolveAsset={resolveAsset}
            formatINR={formatINR}
            onSearchFocus={() => setShowSearch(true)}
          />
        )
      )}

      {/* SAVED / WISHLIST TAB */}
      {tab === 'saved' && (
        <main className="p-4 space-y-3 rw-fade-up">
          <h1 className="font-display text-xl font-extrabold">Saved & Favourites</h1>
          {favs.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <Heart className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold">No saved items yet</p>
              <p className="text-xs text-slate-500">Tap the heart icon on dishes, groceries or restaurants.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {allProducts.filter((p) => favs.includes(p.id)).map((p) => (
                <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                  <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-24 rounded-lg object-cover bg-slate-100" />
                  <p className="text-xs font-bold truncate">{p.name}</p>
                  <div className="flex justify-between items-center">
                    <span className="font-display font-extrabold text-xs">{formatINR(p.variants?.[0]?.sellingPrice ?? p.sellingPrice)}</span>
                    <button onClick={() => toggleFav(p.id)} className="text-rwPink"><Heart className="w-4 h-4 fill-rwPink" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      )}

      {/* CART & CHECKOUT TAB */}
      {tab === 'cart' && (
        <main className="p-4 space-y-4 rw-fade-up">
          <h1 className="font-display text-xl font-extrabold">Cart & Checkout</h1>
          {cart.groups.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
              <ShoppingCart className="w-10 h-10 mx-auto text-slate-300" />
              <p className="font-display font-bold">Your cart is empty</p>
              <button onClick={() => setTab('home')} className="rw-btn-primary text-xs">Browse Food & Grocery</button>
            </div>
          ) : (
            <>
              {cart.groups.map((g: any) => (
                <div key={g.vendorId} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <p className="font-display font-bold text-sm">{g.shopName}</p>
                      <p className="text-[11px] text-slate-500">{g.deliveryEstimateMin} mins • Delivery {formatINR(g.deliveryCharge)}</p>
                    </div>
                    <span className="font-display font-extrabold text-sm">{formatINR(g.subtotal)}</span>
                  </div>
                  {g.items.map((it: any) => (
                    <div key={it.id} className="flex items-center gap-3">
                      <img src={resolveAsset(it.imageUrl)} alt="" className="w-11 h-11 rounded-lg object-cover bg-slate-100" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold truncate">{it.name}</p>
                        {it.variantName && <p className="text-[10px] text-slate-500">{it.variantName}</p>}
                        <p className="text-xs font-extrabold tabular-nums">{formatINR(it.unitPrice)}</p>
                      </div>
                      <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-lg px-1 py-0.5">
                        <button onClick={() => updateQty(it.id, it.quantity - 1)} className="p-1 text-emerald-700"><Minus className="w-3 h-3" /></button>
                        <span className="text-xs font-extrabold w-5 text-center tabular-nums">{it.quantity}</span>
                        <button onClick={() => updateQty(it.id, it.quantity + 1)} className="p-1 text-emerald-700"><Plus className="w-3 h-3" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              ))}

              {/* Coupon */}
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-4 h-4 text-rwPink absolute left-3 top-1/2 -translate-y-1/2" />
                  <input className="rw-input !pl-9 !py-2.5 text-xs" placeholder="Coupon code (ROCKET20)" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} />
                </div>
                <button onClick={applyCoupon} className="rw-btn-pink px-4 py-2 text-xs">Apply</button>
              </div>

              {/* Delivery Slot */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Delivery Slot</p>
                <div className="flex gap-2 overflow-x-auto no-scrollbar">
                  {['Express (20–30 mins)', 'Today 6–8 PM', 'Tomorrow Morning'].map((sl) => (
                    <button key={sl} onClick={() => setDeliverySlot(sl)} className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold border ${deliverySlot === sl ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'border-slate-200 dark:border-slate-700'}`}>{sl}</button>
                  ))}
                </div>
              </div>

              {/* Payment Method */}
              <div className="grid grid-cols-3 gap-2">
                {[{ id: 'UPI', l: 'UPI', I: Smartphone }, { id: 'ONLINE', l: 'Card', I: CreditCard }, { id: 'COD', l: 'Cash', I: Banknote }].map(({ id, l, I }) => (
                  <button key={id} onClick={() => setPaymentMethod(id as any)} className={`py-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 ${paymentMethod === id ? 'border-rwBlue bg-indigo-50 dark:bg-rwBlue/20 text-rwBlue dark:text-white' : 'border-slate-200 dark:border-slate-700'}`}>
                    <I className="w-4 h-4" /> {l}
                  </button>
                ))}
              </div>

              {/* Bill Summary */}
              <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-4 space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between"><span>Item Total</span><span>{formatINR(cart.subtotal)}</span></div>
                <div className="flex justify-between"><span>Delivery Fees</span><span>{formatINR(cart.deliveryCharge)}</span></div>
                <div className="flex justify-between"><span>Platform Fee</span><span>{formatINR(cart.platformFee)}</span></div>
                <div className="flex justify-between"><span>Taxes & Charges</span><span>{formatINR(cart.taxAmount)}</span></div>
                {appliedCoupon && <div className="flex justify-between text-emerald-600 font-bold"><span>Coupon ({appliedCoupon.code})</span><span>-{formatINR(appliedCoupon.discount)}</span></div>}
                <div className="flex justify-between font-display font-extrabold text-base border-t border-slate-200 dark:border-slate-700 pt-2 mt-2">
                  <span>To Pay</span><span>{formatINR(cart.totalAmount - (appliedCoupon?.discount || 0))}</span>
                </div>
                <button onClick={checkout} className="rw-btn-primary w-full mt-3 py-3.5 text-sm">
                  <ShieldCheck className="w-4 h-4" /> Pay & Place Order
                </button>
              </div>
            </>
          )}
        </main>
      )}

      {/* ORDERS & TRACKING TAB */}
      {tab === 'orders' && (
        <main className="p-4 space-y-4 rw-fade-up">
          <h1 className="font-display text-xl font-extrabold">Orders & Tracking</h1>
          {!user ? (
            <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary w-full py-3">Sign in to view orders</button>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500">No orders yet.</div>
          ) : orders.map((order) => (
            <div key={order.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800">
                <div><p className="font-mono text-xs font-extrabold text-rwBlue">{order.orderNumber}</p><p className="text-[10px] text-slate-500">{new Date(order.createdAt).toLocaleString()}</p></div>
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
                      <span className="text-[10px] font-extrabold text-rwBlue bg-indigo-100 dark:bg-rwBlue/30 px-2 py-0.5 rounded-full">{vo.status.replace(/_/g, ' ')}</span>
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

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <main className="p-4 space-y-4 rw-fade-up">
          {!user ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
              <img src="/brand/rocketwheel-logo-light.jpg" alt="RocketWheel" className="h-16 mx-auto object-contain rounded-xl" />
              <p className="text-xs text-slate-500">Sign in to manage addresses, saved items and live orders.</p>
              <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary w-full py-3">Sign In</button>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex justify-between items-center">
                <div><h2 className="font-display font-extrabold text-lg">{user.fullName}</h2><p className="text-xs text-slate-500">{user.email} • {user.phone}</p></div>
                <button onClick={() => { clearTokens(); setUser(null); setOrders([]); }} className="p-2 rounded-xl bg-rose-50 text-rose-600"><LogOut className="w-4 h-4" /></button>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <h3 className="font-display font-bold text-sm">Saved Addresses</h3>
                {addresses.map((a) => (
                  <div key={a.id} onClick={() => setSelectedAddrId(a.id)} className={`p-3 rounded-xl border text-xs cursor-pointer flex justify-between ${selectedAddrId === a.id ? 'border-rwBlue bg-indigo-50/50 dark:bg-rwBlue/20' : 'border-slate-200 dark:border-slate-700'}`}>
                    <div><p className="font-bold">{a.label}</p><p className="text-slate-500">{a.addressLine1}, {a.city}</p></div>
                    {selectedAddrId === a.id && <CheckCircle2 className="w-4 h-4 text-rwBlue" />}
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

      {/* Floating View Cart Bar (Swiggy / JioMart pattern) */}
      {cart.itemCount > 0 && tab !== 'cart' && !shopDetail && !productModal && (
        <button
          onClick={() => setTab('cart')}
          className="fixed bottom-[68px] left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[488px] z-30 rounded-2xl bg-emerald-600 text-white px-4 py-3 shadow-xl flex items-center justify-between transition active:scale-[0.98]"
        >
          <div className="text-left">
            <p className="text-xs font-extrabold">{cart.itemCount} item{cart.itemCount > 1 ? 's' : ''} • {formatINR(cart.subtotal)}</p>
            <p className="text-[10px] text-emerald-100">Tap to review cart & checkout</p>
          </div>
          <span className="font-display text-xs font-extrabold flex items-center gap-1">VIEW CART <ArrowRight className="w-4 h-4" /></span>
        </button>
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
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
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

      {/* Product Detail Sheet */}
      {productModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-2">
          <div className="bg-white dark:bg-[#1E293B] w-full max-w-md rounded-3xl overflow-hidden shadow-2xl rw-fade-up">
            <div className="relative h-48 bg-slate-100">
              <img src={resolveAsset(productModal.images?.[0]?.url)} alt="" className="w-full h-full object-cover" />
              <button onClick={() => setProductModal(null)} className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-slate-900"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <p className="text-[10px] font-bold uppercase text-rwBlue">{productModal.brand || 'RocketWheel'}</p>
                <h3 className="font-display font-extrabold text-lg">{productModal.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{productModal.description}</p>
              </div>
              {productModal.variants?.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {productModal.variants.map((v: any) => (
                    <button key={v.id} onClick={() => setSelectedVariant(v)} className={`p-2.5 rounded-xl border text-left text-xs ${selectedVariant?.id === v.id ? 'border-rwBlue bg-indigo-50 dark:bg-rwBlue/20 font-bold' : 'border-slate-200 dark:border-slate-700'}`}>
                      <p>{v.name}</p>
                      <p className="text-rwBlue font-extrabold">{formatINR(v.sellingPrice)}</p>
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
                <button onClick={() => addToCart(productModal.id, selectedVariant?.id, qty)} className="rw-btn-primary px-6 py-3">
                  Add • {formatINR((selectedVariant?.sellingPrice ?? productModal.sellingPrice) * qty)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Location Modal */}
      {showLocModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-[#1E293B] w-full max-w-md rounded-3xl p-5 space-y-3">
            <div className="flex justify-between"><h3 className="font-display font-extrabold">Delivery Location</h3><button onClick={() => setShowLocModal(false)}><X className="w-5 h-5" /></button></div>
            <button onClick={() => navigator.geolocation?.getCurrentPosition((p) => { setCoords({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'Current GPS' }); notify('GPS detected'); })} className="rw-btn-ghost w-full py-2 text-xs"><Navigation className="w-4 h-4 text-rwBlue" /> Detect GPS</button>
            <LeafletMap latitude={coords.lat} longitude={coords.lng} height="220px" onSelect={(lat, lng) => setCoords({ lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` })} />
            <button onClick={() => setShowLocModal(false)} className="rw-btn-primary w-full py-2.5 text-sm">Confirm Location</button>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <form onSubmit={login} className="bg-white dark:bg-[#1E293B] w-full max-w-sm rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center"><img src="/brand/rocketwheel-logo-light.jpg" alt="RocketWheel" className="h-9 object-contain" /><button type="button" onClick={() => setShowAuthModal(false)}><X className="w-5 h-5" /></button></div>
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
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <form onSubmit={submitReview} className="bg-white dark:bg-[#1E293B] w-full max-w-sm rounded-3xl p-5 space-y-3">
            <div className="flex justify-between"><h3 className="font-display font-extrabold">Rate {reviewOrder.vendor?.shopName}</h3><button type="button" onClick={() => setReviewOrder(null)}><X className="w-5 h-5" /></button></div>
            <div className="flex justify-center gap-2">{[1, 2, 3, 4, 5].map((s) => <button key={s} type="button" onClick={() => setReviewRating(s)}><Star className={`w-7 h-7 ${s <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} /></button>)}</div>
            <textarea className="rw-input text-xs" placeholder="Write a quick review..." value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} />
            <button type="submit" className="rw-btn-primary w-full py-2.5 text-sm">Submit Review</button>
          </form>
        </div>
      )}

      {/* Clean White Native-Style Bottom Navigation */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 flex justify-around py-1.5 z-30 rw-safe-bottom">
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'saved', label: 'Saved', icon: Heart, badge: favs.length },
          { id: 'cart', label: 'Cart', icon: ShoppingCart, badge: cart.itemCount },
          { id: 'orders', label: 'Orders', icon: Package, badge: pendingModCount },
          { id: 'profile', label: 'Account', icon: User },
        ].map((n) => {
          const Icon = n.icon;
          const active = tab === n.id;
          return (
            <button key={n.id} onClick={() => setTab(n.id as any)} className={`relative flex flex-col items-center gap-0.5 text-[10px] font-bold px-3 py-1 transition ${active ? (mode === 'food' ? 'text-rwPink' : 'text-rwBlue') : 'text-slate-500'}`}>
              <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : ''}`} />
              {n.label}
              {n.badge ? <span className="absolute top-0 right-1 bg-rwPink text-white text-[9px] font-extrabold rounded-full px-1 leading-tight">{n.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

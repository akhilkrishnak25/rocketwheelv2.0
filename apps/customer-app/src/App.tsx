import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Home, Store, ShoppingCart, Package, User, MapPin, Search, Star, Clock,
  Plus, Minus, Trash2, Tag, CheckCircle2, AlertTriangle, Navigation, X, LogOut,
} from 'lucide-react';
import { createApi } from './lib/api';
import { LeafletMap } from '../../admin-web/src/components/LeafletMap';

const { API_URL, getToken, setTokens, clearTokens, api, resolveAsset, formatINR } = createApi('customer');

function Logo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <div className="inline-flex items-center rounded-xl bg-white px-2 py-1 border border-slate-100 shadow-sm">
      <img src="/brand/rocketwheel-logo.jpg" alt="RocketWheel" className={size === 'lg' ? 'h-14 w-auto object-contain' : 'h-8 w-auto object-contain'} />
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState<'home' | 'shops' | 'cart' | 'orders' | 'profile'>('home');
  const [user, setUser] = useState<any>(null);
  const [coords, setCoords] = useState({ lat: 9.9612, lng: 76.2905, label: 'Ravipuram, Kochi' });
  const [showLocModal, setShowLocModal] = useState(false);
  const [home, setHome] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('');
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
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3500);
  };

  async function loadHome() {
    const data = await api(`/customer/home?lat=${coords.lat}&lng=${coords.lng}`);
    setHome(data);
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

  const allProducts = [
    ...(home?.popularProducts || []),
    ...(home?.trendingProducts || []),
    ...(home?.recommendedProducts || []),
  ].filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i)
   .filter((p) => (!selectedCat || p.categoryId === selectedCat) && (!search || p.name.toLowerCase().includes(search.toLowerCase())));

  return (
    <div className="min-h-screen bg-[#F5F7FB] pb-24 max-w-lg mx-auto shadow-xl relative">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-100 px-4 py-3 flex items-center justify-between gap-2">
        <Logo />
        <button onClick={() => setShowLocModal(true)} className="flex items-center gap-1.5 text-xs bg-indigo-50 text-rwBlue px-3 py-2 rounded-xl font-semibold max-w-[180px] truncate">
          <MapPin className="w-3.5 h-3.5 shrink-0 text-rwPink" />
          <span className="truncate">{coords.label}</span>
        </button>
      </header>

      {toast && (
        <div className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold text-white shadow-lg max-w-xs text-center ${toast.err ? 'bg-rwPink' : 'bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {/* HOME TAB */}
      {tab === 'home' && home && (
        <main className="p-4 space-y-5">
          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input className="rw-input !pl-10" placeholder="Search groceries, biryani, milk, shops..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          {/* Hero Banner */}
          <div className="rounded-2xl bg-gradient-to-r from-rwBlue via-indigo-700 to-rwPink p-5 text-white flex items-center justify-between gap-3 shadow-md">
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider bg-rwOrange text-slate-950 font-bold px-2 py-0.5 rounded-full">Express 25 Mins</span>
              <h2 className="font-bold text-lg leading-tight">Everything Local, Delivered Fast</h2>
              <p className="text-xs text-white/85">Order from multiple shops in one checkout. Code <b>ROCKET20</b></p>
            </div>
            <Logo />
          </div>

          {/* Categories */}
          <div>
            <div className="flex justify-between items-center mb-2.5">
              <h3 className="font-bold text-sm">Categories</h3>
              {selectedCat && <button onClick={() => setSelectedCat('')} className="text-xs text-rwPink font-semibold">Clear</button>}
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-2">
              {home.categories.map((c: any) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCat(c.id === selectedCat ? '' : c.id)}
                  className={`shrink-0 w-20 flex flex-col items-center gap-1.5 p-2 rounded-2xl border transition ${selectedCat === c.id ? 'bg-rwBlue text-white border-rwBlue' : 'bg-white border-slate-100'}`}
                >
                  <img src={resolveAsset(c.imageUrl)} alt={c.name} className="w-11 h-11 rounded-xl object-cover" />
                  <span className="text-[10px] font-semibold text-center leading-tight line-clamp-2">{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Nearby Shops */}
          <div>
            <h3 className="font-bold text-sm mb-2.5">Nearby Approved Shops ({home.nearbyShops.length})</h3>
            <div className="space-y-3">
              {home.nearbyShops.map((s: any) => (
                <button key={s.id} onClick={() => openShop(s.id)} className="w-full rw-card p-3 flex gap-3 text-left hover:border-rwBlue/30 transition">
                  <img src={resolveAsset(s.shopImageUrl)} alt={s.shopName} className="w-20 h-20 rounded-xl object-cover bg-slate-100 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-bold text-sm truncate">{s.shopName}</h4>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${s.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}>{s.isOpen ? 'OPEN' : 'CLOSED'}</span>
                    </div>
                    <p className="text-xs text-slate-500">{s.shopCategory?.name} · {s.distanceKm} km</p>
                    <div className="flex items-center gap-3 mt-2 text-[11px] font-medium text-slate-600">
                      <span className="flex items-center gap-0.5 text-amber-500 font-bold"><Star className="w-3.5 h-3.5 fill-current" /> {s.rating}</span>
                      <span className="flex items-center gap-0.5"><Clock className="w-3.5 h-3.5" /> {s.deliveryEstimateMin}m</span>
                      <span>Delivery {formatINR(s.deliveryCharge)}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Products Grid */}
          <div>
            <h3 className="font-bold text-sm mb-2.5">Popular & Trending Products</h3>
            <div className="grid grid-cols-2 gap-3">
              {allProducts.map((p: any) => (
                <div key={p.id} className="rw-card overflow-hidden flex flex-col">
                  <button onClick={() => { setProductModal(p); setSelectedVariant(p.variants?.[0] || null); setQty(1); }} className="text-left">
                    <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-28 object-cover bg-slate-100" />
                    <div className="p-2.5">
                      <p className="text-[10px] text-rwBlue font-semibold truncate">{p.vendor?.shopName}</p>
                      <h4 className="font-bold text-xs line-clamp-1">{p.name}</h4>
                      {p.variants?.length > 0 && <p className="text-[10px] text-slate-500">{p.variants.length} pack sizes</p>}
                      <div className="flex items-baseline gap-1.5 mt-1">
                        <span className="font-bold text-sm">{formatINR(p.variants?.[0]?.sellingPrice ?? p.sellingPrice)}</span>
                        {p.discountPercent > 0 && <span className="text-[10px] line-through text-slate-400">{formatINR(p.regularPrice)}</span>}
                      </div>
                    </div>
                  </button>
                  <div className="px-2.5 pb-2.5 mt-auto">
                    <button
                      onClick={() => p.variants?.length > 0 ? (setProductModal(p), setSelectedVariant(p.variants[0]), setQty(1)) : addToCart(p.id, null, 1)}
                      className="w-full py-1.5 rounded-lg bg-indigo-50 text-rwBlue text-xs font-bold hover:bg-rwBlue hover:text-white transition"
                    >
                      {p.variants?.length > 0 ? 'Select Variant' : '+ Add'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* SHOPS TAB */}
      {tab === 'shops' && home && (
        <main className="p-4 space-y-3">
          <h2 className="font-bold text-lg">All Nearby Shops</h2>
          {home.nearbyShops.map((s: any) => (
            <button key={s.id} onClick={() => openShop(s.id)} className="w-full rw-card p-3 flex gap-3 text-left">
              <img src={resolveAsset(s.shopImageUrl)} alt="" className="w-16 h-16 rounded-xl object-cover" />
              <div className="flex-1">
                <h4 className="font-bold text-sm">{s.shopName}</h4>
                <p className="text-xs text-slate-500">{s.city} · {s.distanceKm} km · Min {formatINR(s.minOrderAmount)}</p>
                <p className="text-xs font-semibold text-rwBlue mt-1">Est. {s.deliveryEstimateMin} mins · Fee {formatINR(s.deliveryCharge)}</p>
              </div>
            </button>
          ))}
        </main>
      )}

      {/* CART TAB (Multi-Shop Grouped!) */}
      {tab === 'cart' && (
        <main className="p-4 space-y-4">
          <h2 className="font-bold text-lg">Multi-Shop Cart</h2>
          {cart.groups.length === 0 ? (
            <div className="rw-card p-10 text-center space-y-2">
              <ShoppingCart className="w-10 h-10 mx-auto text-slate-300" />
              <p className="font-semibold text-slate-700">Your cart is empty</p>
              <button onClick={() => setTab('home')} className="rw-btn-primary text-xs">Explore Nearby Shops</button>
            </div>
          ) : (
            <>
              {cart.groups.length > 1 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
                  <b>Separate Deliveries:</b> Items from {cart.groups.length} shops will create independent vendor suborders with separate delivery charges and tracking.
                </div>
              )}
              {cart.groups.map((g: any) => (
                <div key={g.vendorId} className="rw-card p-4 space-y-3">
                  <div className="flex justify-between items-center border-b pb-2">
                    <div>
                      <h3 className="font-bold text-sm">{g.shopName}</h3>
                      <p className="text-[11px] text-slate-500">{g.distanceKm} km · {g.deliveryEstimateMin} mins · Delivery {formatINR(g.deliveryCharge)}</p>
                    </div>
                    <span className="font-bold text-sm text-rwBlue">{formatINR(g.subtotal)}</span>
                  </div>
                  {g.items.map((it: any) => (
                    <div key={it.id} className="flex items-center gap-3">
                      <img src={resolveAsset(it.imageUrl)} alt="" className="w-12 h-12 rounded-lg object-cover bg-slate-100" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-xs truncate">{it.name}</p>
                        {it.variantName && <p className="text-[10px] text-slate-500">{it.variantName}</p>}
                        <p className="text-xs font-bold text-slate-800">{formatINR(it.unitPrice)}</p>
                      </div>
                      <div className="flex items-center gap-1.5 bg-slate-100 rounded-lg p-1">
                        <button onClick={() => updateQty(it.id, it.quantity - 1)} className="p-1"><Minus className="w-3 h-3" /></button>
                        <span className="text-xs font-bold w-5 text-center">{it.quantity}</span>
                        <button onClick={() => updateQty(it.id, it.quantity + 1)} className="p-1"><Plus className="w-3 h-3" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              ))}

              {/* Coupon */}
              <div className="rw-card p-4 flex gap-2">
                <Tag className="w-4 h-4 text-rwPink mt-2.5 shrink-0" />
                <input className="rw-input py-2 text-xs" placeholder="Coupon (e.g. ROCKET20)" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} />
                <button onClick={applyCoupon} className="rw-btn-pink py-2 px-3 text-xs shrink-0">Apply</button>
              </div>

              {/* Payment Method */}
              <div className="rw-card p-4 space-y-2">
                <p className="text-xs font-bold uppercase text-slate-500">Payment Method</p>
                <div className="grid grid-cols-3 gap-2">
                  {(['UPI', 'ONLINE', 'COD'] as const).map((m) => (
                    <button key={m} onClick={() => setPaymentMethod(m)} className={`py-2 rounded-xl text-xs font-bold border ${paymentMethod === m ? 'bg-rwBlue text-white border-rwBlue' : 'bg-white border-slate-200'}`}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bill Summary */}
              <div className="rw-card p-4 space-y-1.5 text-xs">
                <div className="flex justify-between"><span>Items Subtotal</span><span>{formatINR(cart.subtotal)}</span></div>
                <div className="flex justify-between"><span>Delivery Charges ({cart.groups.length} shop)</span><span>{formatINR(cart.deliveryCharge)}</span></div>
                <div className="flex justify-between"><span>Platform Fee</span><span>{formatINR(cart.platformFee)}</span></div>
                <div className="flex justify-between"><span>Taxes</span><span>{formatINR(cart.taxAmount)}</span></div>
                {appliedCoupon && <div className="flex justify-between text-emerald-600 font-semibold"><span>Discount ({appliedCoupon.code})</span><span>-{formatINR(appliedCoupon.discount)}</span></div>}
                <div className="flex justify-between font-bold text-base border-t pt-2 mt-2">
                  <span>Payable Total</span><span>{formatINR(cart.totalAmount - (appliedCoupon?.discount || 0))}</span>
                </div>
                <button onClick={checkout} className="rw-btn-primary w-full mt-3 py-3">Place RocketWheel Order</button>
              </div>
            </>
          )}
        </main>
      )}

      {/* ORDERS TAB (Includes Real-Time Modification Approval + Tracking!) */}
      {tab === 'orders' && (
        <main className="p-4 space-y-4">
          <h2 className="font-bold text-lg">My Orders</h2>
          {!user ? (
            <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary w-full">Sign in to view orders</button>
          ) : orders.length === 0 ? (
            <div className="rw-card p-8 text-center text-sm text-slate-500">No orders yet.</div>
          ) : orders.map((order) => (
            <div key={order.id} className="rw-card p-4 space-y-3">
              <div className="flex justify-between items-center border-b pb-2">
                <div>
                  <p className="font-mono text-xs font-bold text-rwBlue">{order.orderNumber}</p>
                  <p className="text-[10px] text-slate-500">{new Date(order.createdAt).toLocaleString()} · {order.paymentMethod}</p>
                </div>
                <span className="font-bold text-sm">{formatINR(order.totalAmount)}</span>
              </div>
              {order.vendorOrders.map((vo: any) => {
                const pendingMod = vo.modifications?.find((m: any) => m.status === 'PENDING_CUSTOMER_APPROVAL');
                const activeAssignment = vo.deliveryAssignments?.[0];
                return (
                  <div key={vo.id} className="rounded-xl bg-slate-50 p-3 space-y-2 border border-slate-100">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="font-bold text-xs">{vo.vendor?.shopName}</p>
                        <p className="text-[10px] font-mono text-slate-500">{vo.subOrderNumber}</p>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-rwBlue">{vo.status.replace(/_/g, ' ')}</span>
                    </div>

                    {/* Items */}
                    <div className="text-[11px] space-y-1">
                      {vo.items.map((it: any) => (
                        <div key={it.id} className={`flex justify-between ${it.isRemoved ? 'line-through text-rose-500' : ''}`}>
                          <span>{it.quantity}× {it.productName} {it.variantName ? `(${it.variantName})` : ''}</span>
                          <span className="font-semibold">{formatINR(it.lineTotal)}</span>
                        </div>
                      ))}
                    </div>

                    {/* Delivery OTP */}
                    {vo.deliveryOtp && ['READY_FOR_PICKUP', 'DELIVERY_PARTNER_ASSIGNED', 'PICKED_UP', 'ON_THE_WAY'].includes(vo.status) && (
                      <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 flex justify-between items-center text-xs">
                        <span className="text-emerald-800 font-medium">Share Delivery OTP with Rider</span>
                        <span className="font-mono font-bold text-emerald-700 text-sm tracking-widest">{vo.deliveryOtp}</span>
                      </div>
                    )}

                    {/* CRITICAL: Vendor Order Modification Approval Card */}
                    {pendingMod && (
                      <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-3 space-y-2">
                        <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600" /> Vendor Proposed Order Changes
                        </p>
                        <p className="text-[11px] text-amber-800">{pendingMod.vendorNote || 'Some items are unavailable. Please approve or reject changes.'}</p>
                        <div className="space-y-2">
                          {pendingMod.items.map((mi: any) => (
                            <div key={mi.id} className="bg-white rounded-lg p-2 border border-amber-200 text-[11px] space-y-1">
                              <p className="font-semibold text-rose-600 line-through">Original: {mi.originalQuantity}× {mi.originalProductName} ({formatINR(mi.originalPrice)})</p>
                              <p className="font-semibold text-emerald-700">
                                {mi.type === 'REMOVE_ITEM' || mi.type === 'MARK_UNAVAILABLE'
                                  ? 'Proposed: Remove unavailable item'
                                  : `Suggested: ${mi.replacementQuantity}× ${mi.replacementProductName} ${mi.replacementVariantName || ''} (${formatINR(mi.replacementPrice)})`}
                              </p>
                              <div className="flex gap-1.5 pt-1">
                                <button onClick={() => respondModItem(pendingMod.id, mi.id, mi.type === 'REMOVE_ITEM' ? 'REMOVAL_APPROVED' : 'APPROVED')} className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold">Approve Item</button>
                                <button onClick={() => respondModItem(pendingMod.id, mi.id, 'REJECTED')} className="px-2 py-1 rounded bg-rose-600 text-white font-semibold">Reject</button>
                              </div>
                            </div>
                          ))}
                        </div>
                        <p className="text-xs font-bold text-amber-900">Updated Total: {formatINR(pendingMod.previousTotal)} → {formatINR(pendingMod.proposedTotal)}</p>
                        <div className="flex gap-2">
                          <button onClick={() => respondModification(pendingMod.id, 'ACCEPT_ALL')} className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold">Accept All Changes</button>
                          <button onClick={() => respondModification(pendingMod.id, 'REJECT_ALL')} className="flex-1 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold">Reject All</button>
                        </div>
                      </div>
                    )}

                    {/* Live Tracking Map */}
                    {activeAssignment?.deliveryPartner?.currentLatitude && vo.status !== 'DELIVERED' && (
                      <div className="pt-1">
                        <p className="text-[11px] font-semibold text-rwBlue mb-1 flex items-center gap-1"><Navigation className="w-3 h-3" /> Live Rider: {activeAssignment.deliveryPartner.fullName}</p>
                        <LeafletMap
                          latitude={activeAssignment.deliveryPartner.currentLatitude}
                          longitude={activeAssignment.deliveryPartner.currentLongitude}
                          height="160px"
                          markers={[
                            { lat: activeAssignment.deliveryPartner.currentLatitude, lng: activeAssignment.deliveryPartner.currentLongitude, label: `Rider: ${activeAssignment.deliveryPartner.fullName}` },
                          ]}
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
        <main className="p-4 space-y-4">
          {!user ? (
            <div className="rw-card p-6 text-center space-y-3">
              <Logo size="lg" />
              <p className="text-sm text-slate-600">Sign in to manage addresses, orders, and fast checkout.</p>
              <button onClick={() => setShowAuthModal(true)} className="rw-btn-primary w-full">Sign In / Register</button>
            </div>
          ) : (
            <>
              <div className="rw-card p-4 flex justify-between items-center">
                <div><h3 className="font-bold">{user.fullName}</h3><p className="text-xs text-slate-500">{user.email} · {user.phone}</p></div>
                <button onClick={() => { clearTokens(); setUser(null); setOrders([]); }} className="text-rose-600"><LogOut className="w-5 h-5" /></button>
              </div>
              <div className="rw-card p-4 space-y-3">
                <h3 className="font-bold text-sm">Saved Delivery Addresses</h3>
                {addresses.map((a) => (
                  <div key={a.id} onClick={() => setSelectedAddrId(a.id)} className={`p-3 rounded-xl border text-xs cursor-pointer flex justify-between ${selectedAddrId === a.id ? 'border-rwBlue bg-indigo-50/40' : 'border-slate-200'}`}>
                    <div><p className="font-bold">{a.label}</p><p className="text-slate-600">{a.addressLine1}, {a.city}</p></div>
                    {selectedAddrId === a.id && <CheckCircle2 className="w-4 h-4 text-rwBlue" />}
                  </div>
                ))}
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  const added = await api('/customer/addresses', { method: 'POST', body: JSON.stringify({ ...newAddr, latitude: coords.lat, longitude: coords.lng }) });
                  setAddresses([added, ...addresses]); setSelectedAddrId(added.id); setNewAddr({ ...newAddr, addressLine1: '' });
                  notify('Address saved!');
                }} className="space-y-2 border-t pt-3">
                  <input className="rw-input text-xs py-2" required placeholder="Flat / Street Address *" value={newAddr.addressLine1} onChange={(e) => setNewAddr({ ...newAddr, addressLine1: e.target.value })} />
                  <div className="grid grid-cols-2 gap-2">
                    <input className="rw-input text-xs py-2" placeholder="City" value={newAddr.city} onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })} />
                    <input className="rw-input text-xs py-2" placeholder="Postal Code" value={newAddr.postalCode} onChange={(e) => setNewAddr({ ...newAddr, postalCode: e.target.value })} />
                  </div>
                  <button type="submit" className="rw-btn-primary w-full py-2 text-xs">Save Current Map Pin Address</button>
                </form>
              </div>
            </>
          )}
        </main>
      )}

      {/* SHOP DETAIL DRAWER */}
      {shopDetail && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-2">
          <div className="bg-white w-full max-w-lg max-h-[90vh] rounded-3xl overflow-hidden flex flex-col">
            <div className="p-4 border-b flex justify-between items-center">
              <div><h3 className="font-bold">{shopDetail.shopName}</h3><p className="text-xs text-slate-500">{shopDetail.distanceKm} km · Est. {shopDetail.deliveryEstimateMin} mins</p></div>
              <button onClick={() => setShopDetail(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-2 gap-3">
              {shopDetail.products?.map((p: any) => (
                <div key={p.id} className="rw-card overflow-hidden">
                  <img src={resolveAsset(p.images?.[0]?.url)} alt="" className="w-full h-24 object-cover" />
                  <div className="p-2">
                    <p className="font-bold text-xs truncate">{p.name}</p>
                    <p className="text-xs font-bold text-rwBlue">{formatINR(p.variants?.[0]?.sellingPrice ?? p.sellingPrice)}</p>
                    <button onClick={() => { setProductModal(p); setSelectedVariant(p.variants?.[0] || null); setQty(1); }} className="mt-1.5 w-full py-1 rounded-lg bg-rwBlue text-white text-[11px] font-bold">
                      {p.variants?.length > 0 ? 'Choose Pack' : '+ Add'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PRODUCT VARIANT MODAL */}
      {productModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-2">
          <div className="bg-white w-full max-w-md rounded-3xl p-5 space-y-4">
            <div className="flex justify-between items-start">
              <div className="flex gap-3">
                <img src={resolveAsset(productModal.images?.[0]?.url)} alt="" className="w-16 h-16 rounded-xl object-cover" />
                <div>
                  <h3 className="font-bold text-base">{productModal.name}</h3>
                  <p className="text-xs text-slate-500">{productModal.brand} · {productModal.description?.slice(0, 70)}</p>
                </div>
              </div>
              <button onClick={() => setProductModal(null)}><X className="w-5 h-5" /></button>
            </div>
            {productModal.variants?.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase text-slate-500">Select Variant / Pack Size</p>
                <div className="grid grid-cols-2 gap-2">
                  {productModal.variants.map((v: any) => (
                    <button
                      key={v.id}
                      onClick={() => setSelectedVariant(v)}
                      className={`p-2.5 rounded-xl border text-left text-xs ${selectedVariant?.id === v.id ? 'border-rwBlue bg-indigo-50 font-bold' : 'border-slate-200'}`}
                    >
                      <p>{v.name}</p>
                      <p className="text-rwBlue font-bold">{formatINR(v.sellingPrice)} <span className="text-[10px] text-slate-400 font-normal">({v.stockQuantity} left)</span></p>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-3 bg-slate-100 rounded-xl px-2 py-1">
                <button onClick={() => setQty(Math.max(1, qty - 1))}><Minus className="w-4 h-4" /></button>
                <span className="font-bold">{qty}</span>
                <button onClick={() => setQty(qty + 1)}><Plus className="w-4 h-4" /></button>
              </div>
              <button onClick={() => addToCart(productModal.id, selectedVariant?.id, qty)} className="rw-btn-pink px-5">
                Add · {formatINR((selectedVariant?.sellingPrice ?? productModal.sellingPrice) * qty)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LOCATION PICKER MODAL */}
      {showLocModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-md rounded-3xl p-5 space-y-3">
            <div className="flex justify-between"><h3 className="font-bold">Select Delivery Location</h3><button onClick={() => setShowLocModal(false)}><X className="w-5 h-5" /></button></div>
            <button onClick={detectGps} className="rw-btn-ghost w-full py-2 text-xs"><Navigation className="w-4 h-4 text-rwBlue" /> Detect My Current GPS</button>
            <LeafletMap latitude={coords.lat} longitude={coords.lng} height="240px" onSelect={(lat, lng) => setCoords({ lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` })} />
            <p className="text-[11px] font-mono text-center text-slate-500">Pin: {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}</p>
            <button onClick={() => setShowLocModal(false)} className="rw-btn-primary w-full py-2.5 text-sm">Confirm Delivery Pin</button>
          </div>
        </div>
      )}

      {/* AUTH MODAL */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <form onSubmit={login} className="bg-white w-full max-w-sm rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center"><Logo /><button type="button" onClick={() => setShowAuthModal(false)}><X className="w-5 h-5" /></button></div>
            <h3 className="font-bold text-lg">Sign In to RocketWheel</h3>
            <input className="rw-input" required placeholder="Email or Phone" value={authForm.identifier} onChange={(e) => setAuthForm({ ...authForm, identifier: e.target.value })} />
            <input className="rw-input" required type="password" placeholder="Password" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
            <button className="rw-btn-primary w-full py-2.5" type="submit">Sign In</button>
            <p className="text-[11px] bg-slate-50 p-2 rounded-lg text-slate-600">Demo: <code>customer@rocketwheel.in</code> / <code>Customer@123</code></p>
          </form>
        </div>
      )}

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg bg-white border-t border-slate-200 flex justify-around py-2 z-30">
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'shops', label: 'Shops', icon: Store },
          { id: 'cart', label: 'Cart', icon: ShoppingCart, badge: cart.itemCount },
          { id: 'orders', label: 'Orders', icon: Package },
          { id: 'profile', label: 'Profile', icon: User },
        ].map((n) => {
          const Icon = n.icon;
          const active = tab === n.id;
          return (
            <button key={n.id} onClick={() => setTab(n.id as any)} className={`relative flex flex-col items-center gap-0.5 text-[10px] font-semibold px-3 py-1 ${active ? 'text-rwBlue' : 'text-slate-500'}`}>
              <Icon className="w-5 h-5" />
              {n.label}
              {n.badge ? <span className="absolute -top-0.5 right-1 bg-rwPink text-white text-[9px] font-bold rounded-full px-1.5">{n.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

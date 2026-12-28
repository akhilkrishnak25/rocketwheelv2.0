import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  LayoutDashboard, ShoppingBag, Package, Settings, Bell, Volume2, Plus,
  Check, X, AlertTriangle, LogOut, MapPin, Navigation, Edit3,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';
import { API_URL, clearTokens, formatINR, getToken, setTokens, api, resolveAsset } from './lib/api';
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
  const [tab, setTab] = useState<'dashboard' | 'orders' | 'products' | 'settings'>('orders');
  const [dash, setDash] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [vendor, setVendor] = useState<any>(null);
  const [incomingOrder, setIncomingOrder] = useState<any>(null);
  const [modModalOrder, setModModalOrder] = useState<any>(null);
  const [modNote, setModNote] = useState('');
  const [modDraft, setModDraft] = useState<Record<string, { type: string; replacementProductName: string; replacementVariantName: string; replacementPrice: string; replacementQuantity: string }>>({});
  const [loginForm, setLoginForm] = useState({ identifier: 'freshmart@rocketwheel.in', password: '' });
  const [loginErr, setLoginErr] = useState('');
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [showAddProd, setShowAddProd] = useState(false);
  const [prodForm, setProdForm] = useState({ name: '', sku: '', categoryId: '', regularPrice: '', sellingPrice: '', stockQuantity: '25', unit: 'pcs', imageUrl: '' });
  const alertTimer = useRef<any>(null);

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3500);
  };

  async function loadAll() {
    try {
      const [me, v, d, o, p, c] = await Promise.all([
        api('/auth/me'),
        api('/vendors/me'),
        api('/vendors/me/dashboard'),
        api('/orders/vendor'),
        api('/products'),
        api('/categories'),
      ]);
      setUser(me);
      setVendor(v);
      setDash(d);
      setOrders(o);
      setProducts(p);
      setCategories(c);

      // Check for unacknowledged incoming order on reload
      const unack = o.find((x: any) => x.status === 'VENDOR_NOTIFIED' && !x.vendorAckAt);
      if (unack && !incomingOrder) {
        setIncomingOrder({
          vendorOrderId: unack.id,
          subOrderNumber: unack.subOrderNumber,
          customerName: unack.order?.customer?.user?.fullName,
          customerPhone: unack.order?.customer?.user?.phone,
          totalAmount: unack.totalAmount,
          itemCount: unack.items?.length,
          items: unack.items,
          deliveryAddressSummary: `${unack.order?.deliveryAddress?.addressLine1 || ''}, ${unack.order?.deliveryAddress?.city || ''}`,
        });
      }
    } catch {
      clearTokens();
      setUser(null);
    }
  }

  useEffect(() => { if (getToken()) loadAll(); }, []);

  // Repeat custom RocketWheel order alert sound continuously until acknowledged!
  useEffect(() => {
    if (incomingOrder) {
      playRocketWheelOrderChime(true);
      alertTimer.current = setInterval(() => {
        playRocketWheelOrderChime(true);
      }, 4000);
    } else if (alertTimer.current) {
      clearInterval(alertTimer.current);
      alertTimer.current = null;
    }
    return () => {
      if (alertTimer.current) clearInterval(alertTimer.current);
    };
  }, [incomingOrder?.vendorOrderId]);

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, { auth: { token: getToken() } });
    socket.on('vendor:incoming_order', (data: any) => {
      setIncomingOrder(data);
      loadAll();
    });
    socket.on('vendor:order_acknowledged', () => {
      setIncomingOrder(null);
      loadAll();
    });
    socket.on('order:modification_responded', () => {
      notify('Customer responded to your order modification!');
      loadAll();
    });
    socket.on('order:status_updated', () => loadAll());
    return () => { socket.disconnect(); };
  }, [user?.id]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    try {
      const res = await api('/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
      if (res.user.role !== 'VENDOR') { setLoginErr('Please sign in with a Vendor Partner account.'); return; }
      setTokens(res.accessToken, res.refreshToken);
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

  async function updateOrderStatus(id: string, status: string) {
    try {
      await api(`/orders/vendor-orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Order updated to ${status.replace(/_/g, ' ')}`);
      loadAll();
    } catch (e: any) { notify(e.message, true); }
  }

  function openModModal(order: any) {
    setModModalOrder(order);
    setModNote('Some items are unavailable — please review our suggested replacements.');
    setModDraft({});
  }

  async function submitModification() {
    if (!modModalOrder) return;
    const items = Object.entries(modDraft).map(([orderItemId, d]) => ({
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
      await api(`/orders/vendor-orders/${modModalOrder.id}/modifications`, {
        method: 'POST',
        body: JSON.stringify({ vendorNote: modNote, items }),
      });
      setModModalOrder(null);
      notify('Modification sent to customer for approval!');
      loadAll();
    } catch (e: any) { notify(e.message, true); }
  }

  async function addProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/products', {
        method: 'POST',
        body: JSON.stringify({
          ...prodForm,
          regularPrice: Number(prodForm.regularPrice),
          sellingPrice: Number(prodForm.sellingPrice),
          stockQuantity: Number(prodForm.stockQuantity),
          images: prodForm.imageUrl ? [prodForm.imageUrl] : [],
        }),
      });
      setShowAddProd(false);
      setProdForm({ name: '', sku: '', categoryId: '', regularPrice: '', sellingPrice: '', stockQuantity: '25', unit: 'pcs', imageUrl: '' });
      notify('Product added!');
      loadAll();
    } catch (e: any) { notify(e.message, true); }
  }

  async function toggleOpen() {
    const res = await api('/vendors/me/settings', { method: 'PATCH', body: JSON.stringify({ isOpen: !vendor.isOpen }) });
    setVendor(res.vendor);
    notify(`Shop is now ${res.vendor.isOpen ? 'OPEN' : 'CLOSED'}`);
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-pink-50 p-4">
        <form onSubmit={login} className="w-full max-w-md rw-card p-8 space-y-5 shadow-xl">
          <div className="text-center space-y-2">
            <div className="flex justify-center"><Logo /></div>
            <h1 className="text-2xl font-bold">Vendor Partner App</h1>
            <p className="text-sm text-slate-500">Manage orders, custom alerts, modifications & inventory</p>
          </div>
          {loginErr && <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">{loginErr}</div>}
          <input className="rw-input" required placeholder="Email" value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
          <input className="rw-input" required type="password" placeholder="Password" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
          <button type="submit" className="rw-btn-primary w-full py-3">Sign In as Vendor</button>
          <div className="bg-slate-50 p-3 rounded-xl text-xs text-slate-600 space-y-1">
            <p><b>FreshMart:</b> <code>freshmart@rocketwheel.in</code> / <code>Vendor@123</code></p>
            <p><b>SpiceHub:</b> <code>spicehub@rocketwheel.in</code> / <code>Vendor@123</code></p>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB] pb-20 max-w-2xl mx-auto shadow-lg relative">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white border-b px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div className="hidden sm:block">
            <p className="font-bold text-sm leading-tight">{vendor?.shopName}</p>
            <p className="text-[11px] text-slate-500">{vendor?.status}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => playRocketWheelOrderChime(true)} className="p-2 rounded-xl bg-amber-50 text-amber-700" title="Test RocketWheel Order Alert Sound">
            <Volume2 className="w-4 h-4" />
          </button>
          <button onClick={toggleOpen} className={`px-3 py-1.5 rounded-full text-xs font-bold ${vendor?.isOpen ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
            {vendor?.isOpen ? '● OPEN' : 'CLOSED'}
          </button>
          <button onClick={() => { clearTokens(); setUser(null); }} className="p-2 text-rose-600"><LogOut className="w-4 h-4" /></button>
        </div>
      </header>

      {toast && (
        <div className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold text-white shadow-lg ${toast.err ? 'bg-rwPink' : 'bg-emerald-600'}`}>
          {toast.msg}
        </div>
      )}

      {/* CRITICAL: FULL-SCREEN INCOMING ORDER ALERT WITH REPEATING SOUND */}
      {incomingOrder && (
        <div className="fixed inset-0 z-50 bg-rwBlue/95 flex items-center justify-center p-4 animate-pulse">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 space-y-4 shadow-2xl border-4 border-rwOrange animate-none">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 bg-rwPink text-white px-3 py-1 rounded-full text-xs font-bold">
                <Bell className="w-4 h-4" /> NEW ROCKETWHEEL ORDER!
              </span>
              <span className="text-xs font-mono font-bold text-rwBlue">{incomingOrder.subOrderNumber}</span>
            </div>
            <div className="text-sm">
              <p className="font-bold text-lg">{incomingOrder.customerName || 'Customer'}</p>
              <p className="text-xs text-slate-500">{incomingOrder.deliveryAddressSummary}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 space-y-1 text-xs max-h-40 overflow-y-auto">
              {(incomingOrder.items || []).map((it: any, idx: number) => (
                <div key={idx} className="flex justify-between">
                  <span>{it.quantity}× {it.productName} {it.variantName || ''}</span>
                  <span className="font-bold">{formatINR(it.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-between items-center text-base font-bold border-t pt-3">
              <span>Order Total</span><span className="text-rwBlue text-xl">{formatINR(incomingOrder.totalAmount)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => respondIncoming('REJECT')} className="rw-btn-pink py-3"><X className="w-4 h-4" /> Reject Order</button>
              <button onClick={() => respondIncoming('ACCEPT')} className="rw-btn-primary py-3 bg-emerald-600 hover:bg-emerald-700"><Check className="w-4 h-4" /> Accept Order</button>
            </div>
            <p className="text-[11px] text-center text-slate-400">🔊 Custom alert sound repeats until you Accept or Reject.</p>
          </div>
        </div>
      )}

      {/* ORDERS TAB */}
      {tab === 'orders' && (
        <main className="p-4 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-lg">Live Orders ({orders.length})</h2>
            <button onClick={loadAll} className="rw-btn-ghost py-1.5 px-3 text-xs">Refresh</button>
          </div>
          {orders.length === 0 ? (
            <div className="rw-card p-10 text-center text-sm text-slate-500">No orders yet. Keep this screen open to receive instant sound alerts!</div>
          ) : orders.map((o) => (
            <div key={o.id} className="rw-card p-4 space-y-3">
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-mono text-xs font-bold text-rwBlue">{o.subOrderNumber}</p>
                  <p className="font-bold text-sm">{o.order?.customer?.user?.fullName}</p>
                  <p className="text-[11px] text-slate-500">{o.order?.deliveryAddress?.addressLine1}, {o.order?.deliveryAddress?.city}</p>
                </div>
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-rwBlue">{o.status.replace(/_/g, ' ')}</span>
              </div>

              <div className="bg-slate-50 rounded-xl p-3 text-xs space-y-1">
                {o.items.map((it: any) => (
                  <div key={it.id} className={`flex justify-between ${it.isRemoved ? 'line-through text-rose-500' : ''}`}>
                    <span>{it.quantity}× {it.productName} {it.variantName ? `(${it.variantName})` : ''}</span>
                    <span className="font-semibold">{formatINR(it.lineTotal)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-bold border-t pt-1.5 mt-1">
                  <span>Payable Total</span><span>{formatINR(o.totalAmount)}</span>
                </div>
              </div>

              {o.hasPendingMod && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Waiting for customer approval on proposed changes. Packing is locked until resolved.
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {o.status === 'VENDOR_NOTIFIED' && (
                  <>
                    <button onClick={() => api(`/orders/vendor-orders/${o.id}/respond`, { method: 'POST', body: JSON.stringify({ action: 'ACCEPT' }) }).then(loadAll)} className="rw-btn-primary py-2 px-3 text-xs bg-emerald-600">Accept</button>
                    <button onClick={() => api(`/orders/vendor-orders/${o.id}/respond`, { method: 'POST', body: JSON.stringify({ action: 'REJECT', reason: 'Out of stock' }) }).then(loadAll)} className="rw-btn-pink py-2 px-3 text-xs">Reject</button>
                  </>
                )}
                {['ACCEPTED_BY_VENDOR', 'CONFIRMED'].includes(o.status) && !o.hasPendingMod && (
                  <>
                    <button onClick={() => openModModal(o)} className="rw-btn-ghost py-2 px-3 text-xs"><Edit3 className="w-3.5 h-3.5" /> Modify / Suggest Replace</button>
                    <button onClick={() => updateOrderStatus(o.id, 'PREPARING')} className="rw-btn-primary py-2 px-3 text-xs">Start Preparing</button>
                  </>
                )}
                {o.status === 'PREPARING' && (
                  <button onClick={() => updateOrderStatus(o.id, 'READY_FOR_PICKUP')} className="rw-btn-pink py-2 px-3 text-xs">Ready for Pickup (Assign Rider)</button>
                )}
              </div>
            </div>
          ))}
        </main>
      )}

      {/* DASHBOARD TAB */}
      {tab === 'dashboard' && dash && (
        <main className="p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              ['Total Orders', dash.totalOrders],
              ['New Orders', dash.newOrders],
              ['Preparing', dash.preparingOrders],
              ['Completed', dash.completedOrders],
              ['Total Sales', formatINR(dash.totalSales)],
              ['Pending Payout', formatINR(dash.pendingSettlement)],
            ].map(([label, val]) => (
              <div key={String(label)} className="rw-card p-4">
                <p className="text-[10px] uppercase font-semibold text-slate-500">{label}</p>
                <p className="text-xl font-bold mt-1 text-slate-900">{val}</p>
              </div>
            ))}
          </div>
          <div className="rw-card p-4">
            <h3 className="font-bold text-sm mb-3">7-Day Sales Trend</h3>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dash.salesChart}>
                  <XAxis dataKey="date" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Area type="monotone" dataKey="sales" stroke="#2525D9" fill="#2525D9" fillOpacity={0.15} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </main>
      )}

      {/* PRODUCTS TAB */}
      {tab === 'products' && (
        <main className="p-4 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-lg">My Inventory ({products.length})</h2>
            <button onClick={() => setShowAddProd(!showAddProd)} className="rw-btn-primary py-2 text-xs"><Plus className="w-4 h-4" /> Add Product</button>
          </div>
          {showAddProd && (
            <form onSubmit={addProduct} className="rw-card p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <input className="rw-input text-xs" required placeholder="Product Name" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} />
                <input className="rw-input text-xs" required placeholder="SKU" value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} />
                <select className="rw-input text-xs" required value={prodForm.categoryId} onChange={(e) => setProdForm({ ...prodForm, categoryId: e.target.value })}>
                  <option value="">Category *</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input className="rw-input text-xs" placeholder="Unit (kg/pcs/L)" value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })} />
                <input className="rw-input text-xs" required type="number" placeholder="MRP" value={prodForm.regularPrice} onChange={(e) => setProdForm({ ...prodForm, regularPrice: e.target.value })} />
                <input className="rw-input text-xs" required type="number" placeholder="Selling Price" value={prodForm.sellingPrice} onChange={(e) => setProdForm({ ...prodForm, sellingPrice: e.target.value })} />
                <input className="rw-input text-xs" required type="number" placeholder="Stock" value={prodForm.stockQuantity} onChange={(e) => setProdForm({ ...prodForm, stockQuantity: e.target.value })} />
                <input className="rw-input text-xs" placeholder="Image URL" value={prodForm.imageUrl} onChange={(e) => setProdForm({ ...prodForm, imageUrl: e.target.value })} />
              </div>
              <button type="submit" className="rw-btn-primary w-full py-2 text-xs">Save Product</button>
            </form>
          )}
          <div className="space-y-2.5">
            {products.map((p) => (
              <div key={p.id} className="rw-card p-3 flex items-center gap-3">
                <img src={resolveAsset(p.images?.[0]?.url)} alt="" className="w-14 h-14 rounded-xl object-cover bg-slate-100" />
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm truncate">{p.name}</p>
                  <p className="text-xs text-slate-500">SKU: {p.sku} · Stock: {p.stockQuantity} {p.unit}</p>
                  {p.variants?.length > 0 && <p className="text-[11px] text-rwBlue font-semibold">{p.variants.map((v: any) => `${v.name} (₹${v.sellingPrice})`).join(' · ')}</p>}
                </div>
                <span className="font-bold text-sm">{formatINR(p.sellingPrice)}</span>
              </div>
            ))}
          </div>
        </main>
      )}

      {/* SETTINGS TAB (GPS Location Pin) */}
      {tab === 'settings' && vendor && (
        <main className="p-4 space-y-4">
          <h2 className="font-bold text-lg">Shop Settings & GPS Pin</h2>
          <div className="rw-card p-4 space-y-3 text-xs">
            <p><b>Shop:</b> {vendor.shopName}</p>
            <p><b>Address:</b> {vendor.location?.address}, {vendor.location?.city}</p>
            <p><b>Hours:</b> {vendor.openingTime} – {vendor.closingTime} · <b>Radius:</b> {vendor.deliveryRadiusKm} km</p>
            <p className="font-mono text-rwBlue">Lat: {vendor.location?.latitude?.toFixed(6)} · Lng: {vendor.location?.longitude?.toFixed(6)}</p>
            {vendor.location && (
              <LeafletMap
                latitude={vendor.location.latitude}
                longitude={vendor.location.longitude}
                height="220px"
                onSelect={async (lat, lng) => {
                  const res = await api('/vendors/me/settings', { method: 'PATCH', body: JSON.stringify({ location: { latitude: lat, longitude: lng } }) });
                  setVendor(res.vendor);
                  if (res.reverificationTriggered) notify('Location changed — shop sent for admin re-verification!', true);
                }}
              />
            )}
            <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg">
              <MapPin className="w-3.5 h-3.5 inline mr-1" />Moving your approved shop pin requires Admin re-verification before receiving new orders.
            </p>
            <button onClick={() => navigator.geolocation?.getCurrentPosition((p) => notify(`GPS: ${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`))} className="rw-btn-ghost w-full py-2 text-xs">
              <Navigation className="w-4 h-4" /> Detect Current GPS
            </button>
          </div>
        </main>
      )}

      {/* CRITICAL: ORDER MODIFICATION MODAL */}
      {modModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl p-5 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">Modify Order {modModalOrder.subOrderNumber}</h3>
              <button onClick={() => setModModalOrder(null)}><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-600">Changes require explicit <b>customer approval</b>. Packing stays locked until resolved.</p>
            <div className="space-y-3">
              {modModalOrder.items.filter((x: any) => !x.isRemoved).map((it: any) => {
                const d = modDraft[it.id];
                return (
                  <div key={it.id} className="border rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex justify-between font-bold">
                      <span>{it.quantity}× {it.productName} {it.variantName || ''}</span>
                      <span>{formatINR(it.unitPrice)}</span>
                    </div>
                    <select
                      className="rw-input py-1.5 text-xs"
                      value={d?.type || ''}
                      onChange={(e) => {
                        if (!e.target.value) {
                          const c = { ...modDraft }; delete c[it.id]; setModDraft(c);
                        } else {
                          setModDraft({
                            ...modDraft,
                            [it.id]: {
                              type: e.target.value,
                              replacementProductName: it.productName,
                              replacementVariantName: it.variantName || '',
                              replacementPrice: String(it.unitPrice),
                              replacementQuantity: String(it.quantity),
                            },
                          });
                        }
                      }}
                    >
                      <option value="">Keep item as ordered</option>
                      <option value="REPLACE_PRODUCT">Suggest Replacement Product</option>
                      <option value="CHANGE_VARIANT">Change Variant / Pack Size</option>
                      <option value="CHANGE_QUANTITY">Change Quantity</option>
                      <option value="REMOVE_ITEM">Mark Unavailable / Request Removal</option>
                    </select>
                    {d && d.type !== 'REMOVE_ITEM' && (
                      <div className="grid grid-cols-2 gap-2">
                        <input className="rw-input py-1.5 text-xs" placeholder="Suggested Name" value={d.replacementProductName} onChange={(e) => setModDraft({ ...modDraft, [it.id]: { ...d, replacementProductName: e.target.value } })} />
                        <input className="rw-input py-1.5 text-xs" placeholder="Variant (e.g. 500 ml)" value={d.replacementVariantName} onChange={(e) => setModDraft({ ...modDraft, [it.id]: { ...d, replacementVariantName: e.target.value } })} />
                        <input className="rw-input py-1.5 text-xs" type="number" placeholder="New Unit Price" value={d.replacementPrice} onChange={(e) => setModDraft({ ...modDraft, [it.id]: { ...d, replacementPrice: e.target.value } })} />
                        <input className="rw-input py-1.5 text-xs" type="number" placeholder="New Qty" value={d.replacementQuantity} onChange={(e) => setModDraft({ ...modDraft, [it.id]: { ...d, replacementQuantity: e.target.value } })} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <input className="rw-input text-xs" placeholder="Note to customer..." value={modNote} onChange={(e) => setModNote(e.target.value)} />
            <button onClick={submitModification} className="rw-btn-pink w-full py-2.5 text-sm">Send Proposal to Customer</button>
          </div>
        </div>
      )}

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-2xl bg-white border-t flex justify-around py-2 z-30">
        {[
          { id: 'orders', label: 'Orders', icon: ShoppingBag },
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'products', label: 'Products', icon: Package },
          { id: 'settings', label: 'Shop', icon: Settings },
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

import { useState } from 'react';
import {
  ChevronLeft, ChevronDown, ChevronUp, Search, Home, PhoneOff, BellOff, Dog,
  Edit3, ShoppingBag, Tag, CreditCard, Smartphone, Banknote, Sparkles, Check,
} from 'lucide-react';

interface CheckoutViewProps {
  cart: any;
  products: any[];
  address: any;
  appliedCoupon: { code: string; discount: number } | null;
  onBack: () => void;
  onOpenSearch: () => void;
  onChangeAddress: () => void;
  onUpdateQty: (itemId: string, qty: number) => void;
  onQuickAddProduct: (p: any) => void;
  onProceedCash: (notes: string) => void;
  onProceedOnline: (notes: string) => void;
  resolveAsset: (u?: string | null) => string;
  formatINR: (n: number) => string;
}

export function CheckoutView({
  cart,
  products,
  address,
  appliedCoupon,
  onBack,
  onOpenSearch,
  onChangeAddress,
  onUpdateQty,
  onQuickAddProduct,
  onProceedCash,
  onProceedOnline,
  resolveAsset,
  formatINR,
}: CheckoutViewProps) {
  const [instr, setInstr] = useState<string[]>([]);
  const [customNote, setCustomNote] = useState('');
  const [showNote, setShowNote] = useState(false);

  const toggleInstr = (label: string) => {
    setInstr((prev) => (prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]));
  };

  const buildNotes = () => {
    const parts = [...instr];
    if (customNote.trim()) parts.push(customNote.trim());
    return parts.join(' | ');
  };

  const payable = Math.max(0, cart.totalAmount - (appliedCoupon?.discount || 0));
  const targetForOffer = 299;
  const remaining = Math.max(0, targetForOffer - cart.subtotal);
  const pct = Math.min(100, (cart.subtotal / targetForOffer) * 100);

  const notInCart = products.filter((p) => !(cart.groups || []).some((g: any) => g.items.some((i: any) => i.productId === p.id)));
  const recommended = (notInCart.length > 0 ? notInCart : products).slice(0, 6);

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0F172A] pb-44">
      {/* Page 4 Clean Top Header */}
      <header className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-white dark:bg-[#0F172A] border-b border-slate-100 dark:border-slate-800 rw-safe-top">
        <button onClick={onBack} className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="font-display text-base font-extrabold flex-1">Checkout</h1>
        <button onClick={onOpenSearch} className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center">
          <Search className="w-4 h-4" />
        </button>
      </header>

      <div className="p-3.5 space-y-3.5">
        {/* Shipment Card */}
        {(cart.groups || []).map((g: any) => (
          <div key={g.vendorId} className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-3.5 shadow-sm">
            <div className="flex justify-between items-start pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="font-display text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                  Delivery in {g.deliveryEstimateMin || 16} mins
                </p>
                <p className="text-xs text-slate-500">Shipment of {g.items.length} item{g.items.length > 1 ? 's' : ''} • {g.shopName}</p>
              </div>
              <span className="font-display text-sm font-extrabold tabular-nums">{formatINR(g.subtotal)}</span>
            </div>

            <div className="space-y-3.5">
              {g.items.map((it: any) => {
                const orig = products.find((p) => p.id === it.productId);
                const mrp = orig?.variants?.find((v: any) => v.id === it.variantId)?.regularPrice ?? orig?.regularPrice ?? it.unitPrice;
                return (
                  <div key={it.id} className="flex items-center gap-3">
                    <img src={resolveAsset(it.imageUrl)} alt="" className="w-12 h-12 rounded-xl object-cover bg-slate-50 border border-slate-100 dark:border-slate-700 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-[#0F172A] dark:text-white leading-snug line-clamp-2">{it.name}</p>
                      <p className="text-[11px] text-slate-500">{it.variantName || 'Standard'}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <div className="flex items-center bg-[#2525D9] text-white rounded-full h-7 px-2 gap-2.5">
                        <button onClick={() => onUpdateQty(it.id, it.quantity - 1)} className="font-extrabold text-sm leading-none">−</button>
                        <span className="text-xs font-extrabold tabular-nums">{it.quantity}</span>
                        <button onClick={() => onUpdateQty(it.id, it.quantity + 1)} className="font-extrabold text-sm leading-none">+</button>
                      </div>
                      <div className="flex items-baseline gap-1 text-[11px] tabular-nums">
                        {mrp > it.unitPrice && <span className="line-through text-slate-400">{formatINR(mrp * it.quantity)}</span>}
                        <span className="font-extrabold text-[#0F172A] dark:text-white">{formatINR(it.unitPrice * it.quantity)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {/* Savings / Coupon Unlock Progress Card */}
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-100 dark:border-slate-800 p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
              {remaining > 0 ? (
                <>Add <b>{formatINR(remaining)}</b> more to unlock <b>20% off</b> with <span className="font-mono text-[#2525D9]">ROCKET20</span></>
              ) : (
                <>Unlocked! Apply <span className="font-mono text-emerald-700 font-extrabold">ROCKET20</span> on the Payment screen</>
              )}
            </p>
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
              <div className="h-full bg-[#2525D9] rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>

        {/* Delivery Instructions 4-Tile Grid */}
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-3 shadow-sm">
          <h2 className="font-display text-sm font-extrabold">Delivery instructions</h2>
          <div className="grid grid-cols-4 gap-2">
            <button
              onClick={() => setShowNote(!showNote)}
              className={`rounded-xl border p-2.5 flex flex-col items-start gap-2 text-left transition ${showNote || customNote ? 'border-[#2525D9] bg-indigo-50/60' : 'border-slate-200 dark:border-slate-700'}`}
            >
              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#2525D9]"><Edit3 className="w-3 h-3" /> Type</span>
              <span className="text-[11px] font-semibold leading-tight text-slate-700 dark:text-slate-300">Leave a note</span>
            </button>
            {[
              { id: 'Avoid Calling', icon: PhoneOff },
              { id: 'Avoid Ringing Bell', icon: BellOff },
              { id: 'Pet at Home', icon: Dog },
            ].map(({ id, icon: Icon }) => {
              const active = instr.includes(id);
              return (
                <button
                  key={id}
                  onClick={() => toggleInstr(id)}
                  className={`rounded-xl border p-2.5 flex flex-col items-start justify-between gap-2 text-left transition ${
                    active ? 'border-[#2525D9] bg-indigo-50/60 dark:bg-indigo-950/40' : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="w-full flex items-center justify-between">
                    <Icon className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                    <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${active ? 'bg-[#2525D9] border-[#2525D9] text-white' : 'border-[#2525D9]/60'}`}>
                      {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold leading-tight text-slate-700 dark:text-slate-300">{id}</span>
                </button>
              );
            })}
          </div>
          {showNote && (
            <input
              className="rw-input text-xs py-2"
              placeholder="e.g. Leave at security gate..."
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
            />
          )}
        </div>

        {/* Recommended for you */}
        {recommended.length > 0 && (
          <div className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-3 shadow-sm">
            <h2 className="font-display text-sm font-extrabold">Recommended for you</h2>
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar">
              {recommended.map((p) => {
                const sell = p.variants?.[0]?.sellingPrice ?? p.sellingPrice;
                return (
                  <div key={p.id} className="shrink-0 w-28 rounded-xl border border-slate-100 dark:border-slate-700 p-2 flex flex-col gap-1">
                    <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-20 rounded-lg object-cover bg-slate-50" />
                    <p className="text-[11px] font-bold line-clamp-2 leading-tight min-h-[26px]">{p.name}</p>
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-xs font-extrabold">{formatINR(sell)}</span>
                      <button
                        onClick={() => onQuickAddProduct(p)}
                        className="px-2 py-0.5 rounded-full border border-[#2525D9] text-[#2525D9] text-[10px] font-extrabold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Page 4 Signature Sticky Footer: Address + Savings Strip + Dual Pay Cash / Pay Online */}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 pt-3 pb-4 space-y-2.5 shadow-[0_-6px_24px_rgba(15,23,42,0.08)] rw-safe-bottom">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-[#2525D9] flex items-center justify-center shrink-0">
              <Home className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#0F172A] dark:text-white">
                Delivering to {address?.label || 'Location'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {address ? `${address.addressLine1}, ${address.city} ${address.postalCode || ''}` : 'Tap Change to select delivery address'}
              </p>
            </div>
          </div>
          <button onClick={onChangeAddress} className="text-xs font-extrabold text-[#2525D9] dark:text-indigo-400 shrink-0">Change</button>
        </div>

        {appliedCoupon && (
          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold px-3 py-1.5">
            Saving {formatINR(appliedCoupon.discount)} with coupon {appliedCoupon.code}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <div className="shrink-0 pr-1">
            <p className="text-[10px] text-slate-500 font-semibold">Total</p>
            <p className="font-display text-base font-extrabold tabular-nums">{formatINR(payable)}</p>
          </div>
          <button
            onClick={() => onProceedCash(buildNotes())}
            className="flex-1 py-2.5 rounded-xl border border-[#2525D9] text-[#2525D9] dark:text-indigo-300 dark:border-indigo-400 font-display text-xs font-extrabold leading-tight active:scale-[0.98] transition"
          >
            Pay cash<br /><span className="text-[10px] font-medium">(on delivery)</span>
          </button>
          <button
            onClick={() => onProceedOnline(buildNotes())}
            className="flex-1 py-3.5 rounded-xl bg-[#2525D9] text-white font-display text-xs font-extrabold shadow-sm active:scale-[0.98] transition"
          >
            Pay online
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================
// PAGE 5: CLEAN PAYMENT SCREEN (Solid Blue Header + Radio List)
// =========================================================
interface PaymentViewProps {
  cart: any;
  couponCode: string;
  setCouponCode: (v: string) => void;
  appliedCoupon: { code: string; discount: number } | null;
  onApplyCoupon: () => void;
  onQuickApplyCode: (code: string) => void;
  paymentMethod: 'UPI' | 'ONLINE' | 'COD';
  setPaymentMethod: (m: 'UPI' | 'ONLINE' | 'COD') => void;
  onBack: () => void;
  onPlaceOrder: () => void;
  formatINR: (n: number) => string;
}

export function PaymentView({
  cart,
  couponCode,
  setCouponCode,
  appliedCoupon,
  onApplyCoupon,
  onQuickApplyCode,
  paymentMethod,
  setPaymentMethod,
  onBack,
  onPlaceOrder,
  formatINR,
}: PaymentViewProps) {
  const [showBreakup, setShowBreakup] = useState(false);
  const payable = Math.max(0, cart.totalAmount - (appliedCoupon?.discount || 0));

  return (
    <div className="fixed inset-0 z-50 bg-[#F4F6F9] dark:bg-[#0F172A] overflow-y-auto max-w-lg mx-auto flex flex-col">
      {/* Page 5 Bold Royal Blue Payment Header */}
      <div className="bg-[#2525D9] text-white px-4 pt-3 pb-7 rw-safe-top">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={onBack} className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-base font-extrabold">Payment</h1>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="font-display text-3xl font-extrabold tabular-nums">{formatINR(payable)}</p>
            <button onClick={() => setShowBreakup(!showBreakup)} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold underline text-white/90">
              View breakup {showBreakup ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="w-12 h-12 rounded-full bg-[#F00062] flex items-center justify-center shadow-lg">
            <ShoppingBag className="w-6 h-6 text-white" />
          </div>
        </div>

        {showBreakup && (
          <div className="mt-4 rounded-xl bg-white/12 border border-white/20 p-3 text-xs space-y-1 tabular-nums">
            <div className="flex justify-between"><span>Item Total</span><span>{formatINR(cart.subtotal)}</span></div>
            <div className="flex justify-between"><span>Delivery Fees</span><span>{formatINR(cart.deliveryCharge)}</span></div>
            <div className="flex justify-between"><span>Platform Fee</span><span>{formatINR(cart.platformFee)}</span></div>
            <div className="flex justify-between"><span>Taxes &amp; Charges</span><span>{formatINR(cart.taxAmount)}</span></div>
            {appliedCoupon && <div className="flex justify-between text-emerald-300 font-bold"><span>Coupon ({appliedCoupon.code})</span><span>−{formatINR(appliedCoupon.discount)}</span></div>}
          </div>
        )}
      </div>

      <div className="flex-1 p-4 -mt-4 relative z-10 space-y-4">
        {/* Highlight Offer Strip */}
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-100 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-[#0F172A] text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#FFA52B]" />
            </span>
            <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
              Save up to 20% with <b>ROCKET20</b>
            </p>
          </div>
          <button onClick={() => onQuickApplyCode('ROCKET20')} className="text-xs font-extrabold text-[#2525D9] dark:text-indigo-400 shrink-0">
            Apply
          </button>
        </div>

        {/* Coupon Redemption Card */}
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-3 shadow-sm">
          <h2 className="font-display text-xs font-extrabold text-slate-500 uppercase tracking-wider">Coupon / Offer Code</h2>
          <div className="flex gap-2">
            <input
              className="rw-input py-2 text-xs font-mono uppercase placeholder:normal-case"
              placeholder="Code e.g. ROCKET20"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
            />
            <button onClick={onApplyCoupon} className="px-4 rounded-xl bg-[#F00062] text-white text-xs font-extrabold shrink-0">
              Apply
            </button>
          </div>
          {appliedCoupon && (
            <p className="text-xs font-bold text-emerald-600">
              ✓ {appliedCoupon.code} applied — you save {formatINR(appliedCoupon.discount)}
            </p>
          )}
        </div>

        {/* Payment Method Radio Card */}
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-100 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="font-display text-sm font-extrabold">Select Payment Method</span>
            <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full">100% Secure</span>
          </div>

          {[
            { id: 'UPI' as const, title: 'UPI (GPay, PhonePe, Paytm)', sub: 'Instant zero-fee payment via any UPI app', icon: Smartphone },
            { id: 'ONLINE' as const, title: 'Card / NetBanking', sub: 'Visa, Mastercard, RuPay & all Indian banks', icon: CreditCard },
            { id: 'COD' as const, title: 'Cash on Delivery', sub: 'Pay with cash when your order arrives', icon: Banknote },
          ].map(({ id, title, sub, icon: Icon }) => {
            const active = paymentMethod === id;
            return (
              <button
                key={id}
                onClick={() => setPaymentMethod(id)}
                className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
              >
                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${active ? 'bg-indigo-50 text-[#2525D9]' : 'bg-slate-100 dark:bg-slate-800 text-slate-600'}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-display text-sm font-bold text-[#0F172A] dark:text-white">{title}</p>
                  <p className="text-[11px] text-slate-500">{sub}</p>
                </div>
                <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${active ? 'border-[#2525D9]' : 'border-slate-300'}`}>
                  {active && <span className="w-2.5 h-2.5 rounded-full bg-[#2525D9]" />}
                </span>
              </button>
            );
          })}
        </div>

        <button
          onClick={onPlaceOrder}
          className="w-full py-3.5 rounded-xl bg-[#2525D9] hover:brightness-110 text-white font-display text-sm font-extrabold shadow-md active:scale-[0.98] transition"
        >
          {paymentMethod === 'COD' ? `Confirm COD Order • ${formatINR(payable)}` : `Pay ${formatINR(payable)} & Place Order`}
        </button>

        <p className="text-center text-[11px] text-slate-400 pb-4">
          Powered by <span className="font-display font-extrabold text-[#2525D9]">RocketWheel</span> <span className="font-bold text-[#F00062]">Pay</span>
        </p>
      </div>
    </div>
  );
}

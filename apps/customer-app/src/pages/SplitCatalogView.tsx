import { useState } from 'react';
import {
  ChevronLeft, ChevronDown, Search, Heart, SlidersHorizontal, ArrowUpDown, Zap,
} from 'lucide-react';

interface SplitCatalogViewProps {
  title: string;
  addressLabel: string;
  categories: any[];
  products: any[];
  selectedCategoryId: string;
  onSelectCategory: (id: string, title: string) => void;
  onBack: () => void;
  onOpenLocation: () => void;
  onOpenSearch: () => void;
  onSelectProduct: (p: any) => void;
  onQuickAdd: (p: any) => void;
  onUpdateCartQty: (cartItemId: string, qty: number) => void;
  cart: any;
  cartQtyMap: Record<string, number>;
  cartItemMap: Record<string, any>;
  favs: string[];
  toggleFav: (id: string) => void;
  onViewCart: () => void;
  resolveAsset: (u?: string | null) => string;
  formatINR: (n: number) => string;
}

export function SplitCatalogView({
  title,
  addressLabel,
  categories,
  products,
  selectedCategoryId,
  onSelectCategory,
  onBack,
  onOpenLocation,
  onOpenSearch,
  onSelectProduct,
  onQuickAdd,
  onUpdateCartQty,
  cart,
  cartQtyMap,
  cartItemMap,
  favs,
  toggleFav,
  onViewCart,
  resolveAsset,
  formatINR,
}: SplitCatalogViewProps) {
  const [selectedBrand, setSelectedBrand] = useState('');
  const [showBrands, setShowBrands] = useState(false);
  const [onlyDiscount, setOnlyDiscount] = useState(false);
  const [sortBy, setSortBy] = useState<'featured' | 'discount' | 'price_asc' | 'price_desc'>('featured');

  const brands = Array.from(new Set(products.map((p) => p.brand).filter(Boolean))) as string[];

  const filtered = [...products]
    .filter((p) => {
      if (selectedCategoryId && p.categoryId !== selectedCategoryId) return false;
      if (selectedBrand && p.brand !== selectedBrand) return false;
      if (onlyDiscount) {
        const sell = p.variants?.[0]?.sellingPrice ?? p.sellingPrice;
        const mrp = p.variants?.[0]?.regularPrice ?? p.regularPrice;
        if (!(mrp > sell)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const pa = a.variants?.[0]?.sellingPrice ?? a.sellingPrice;
      const pb = b.variants?.[0]?.sellingPrice ?? b.sellingPrice;
      if (sortBy === 'price_asc') return pa - pb;
      if (sortBy === 'price_desc') return pb - pa;
      if (sortBy === 'discount') {
        const da = ((a.regularPrice - a.sellingPrice) / (a.regularPrice || 1));
        const db = ((b.regularPrice - b.sellingPrice) / (b.regularPrice || 1));
        return db - da;
      }
      return 0;
    });

  // Compute total cart savings vs MRP for Page 3 floating bar
  const cartSavings = (cart.groups || []).reduce((sum: number, g: any) => {
    return sum + g.items.reduce((s2: number, it: any) => {
      const orig = products.find((p) => p.id === it.productId);
      const mrp = orig?.variants?.find((v: any) => v.id === it.variantId)?.regularPrice ?? orig?.regularPrice ?? it.unitPrice;
      return s2 + Math.max(0, (mrp - it.unitPrice) * it.quantity);
    }, 0);
  }, 0);

  const cartThumbs: string[] = [];
  (cart.groups || []).forEach((g: any) =>
    g.items.forEach((it: any) => { if (cartThumbs.length < 3) cartThumbs.push(resolveAsset(it.imageUrl)); })
  );

  const cycleSort = () => {
    setSortBy((s) => (s === 'featured' ? 'discount' : s === 'discount' ? 'price_asc' : s === 'price_asc' ? 'price_desc' : 'featured'));
  };

  return (
    <div className="fixed inset-0 z-40 bg-white dark:bg-[#0F172A] flex flex-col max-w-lg mx-auto shadow-2xl">
      {/* Page 2 Signature Header: Circular Back · Title + Blue Delivery Address · Circular Search */}
      <header className="flex items-center gap-2.5 px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-[#0F172A] rw-safe-top shrink-0">
        <button
          onClick={onBack}
          aria-label="Back"
          className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center shrink-0 active:scale-95 transition"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="font-display text-[15px] font-extrabold text-[#0F172A] dark:text-white truncate">{title || 'All Products'}</h1>
          <button onClick={onOpenLocation} className="flex items-center gap-1 text-[11px] max-w-full">
            <span className="font-bold text-[#2525D9] dark:text-indigo-400 shrink-0">Delivering to:</span>
            <span className="text-slate-600 dark:text-slate-300 truncate">{addressLabel}</span>
            <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
          </button>
        </div>
        <button
          onClick={onOpenSearch}
          aria-label="Search"
          className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center shrink-0"
        >
          <Search className="w-4 h-4" />
        </button>
      </header>

      {/* Split-Pane Body: Left Vertical Category Sidebar + Right 2-Col Product Grid */}
      <div className="flex-1 flex min-h-0">
        {/* Left Vertical Sidebar */}
        <aside className="w-[78px] shrink-0 bg-[#F8FAFC] dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 overflow-y-auto py-2 pb-36 no-scrollbar">
          <button
            onClick={() => onSelectCategory('', 'All Products')}
            className="w-full py-2 px-1.5 flex flex-col items-center gap-1 relative"
          >
            {!selectedCategoryId && <span className="absolute right-0 top-2 bottom-2 w-[3px] rounded-l-full bg-[#2525D9]" />}
            <div className={`w-12 h-12 rounded-2xl overflow-hidden flex items-center justify-center text-xs font-extrabold border-2 transition ${
              !selectedCategoryId
                ? 'border-[#2525D9] bg-indigo-50 text-[#2525D9]'
                : 'border-transparent bg-white dark:bg-slate-800 text-slate-600'
            }`}>
              All
            </div>
            <span className={`text-[10px] leading-tight text-center ${!selectedCategoryId ? 'font-extrabold text-[#2525D9]' : 'font-medium text-slate-600 dark:text-slate-400'}`}>
              All
            </span>
          </button>

          {categories.map((c) => {
            const active = selectedCategoryId === c.id;
            return (
              <button
                key={c.id}
                onClick={() => onSelectCategory(c.id, c.name)}
                className="w-full py-2 px-1.5 flex flex-col items-center gap-1 relative"
              >
                {active && <span className="absolute right-0 top-2 bottom-2 w-[3px] rounded-l-full bg-[#2525D9]" />}
                <div className={`w-12 h-12 rounded-2xl overflow-hidden bg-white dark:bg-slate-800 p-1 border-2 transition ${
                  active ? 'border-[#2525D9] shadow-sm' : 'border-transparent'
                }`}>
                  <img src={resolveAsset(c.imageUrl)} alt={c.name} className="w-full h-full object-cover rounded-xl" />
                </div>
                <span className={`text-[10px] leading-tight text-center line-clamp-2 ${active ? 'font-extrabold text-[#2525D9]' : 'font-medium text-slate-600 dark:text-slate-400'}`}>
                  {c.name.replace(' & Supermarkets', '').replace(' & Hotels', '')}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Right Filter Strip + Dense 2-Col Product Grid */}
        <section className="flex-1 min-w-0 overflow-y-auto px-2.5 pt-2.5 pb-36 bg-white dark:bg-[#0F172A]">
          {/* Filter / Brands / Sort Pill Strip */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2.5">
            <button
              onClick={() => setOnlyDiscount(!onlyDiscount)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition ${
                onlyDiscount ? 'border-[#2525D9] bg-indigo-50 text-[#2525D9]' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
              }`}
            >
              Filter <SlidersHorizontal className="w-3.5 h-3.5" />
              {onlyDiscount && <span className="w-2 h-2 rounded-full bg-[#F00062]" />}
            </button>

            <button
              onClick={() => setShowBrands(!showBrands)}
              className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full border text-xs font-semibold transition ${
                selectedBrand ? 'border-[#2525D9] bg-indigo-50 text-[#2525D9]' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
              }`}
            >
              {selectedBrand || 'Brands'} <ChevronDown className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={cycleSort}
              title={`Sort: ${sortBy}`}
              className="shrink-0 w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {showBrands && brands.length > 0 && (
            <div className="flex gap-1.5 flex-wrap pb-2.5">
              <button
                onClick={() => { setSelectedBrand(''); setShowBrands(false); }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${!selectedBrand ? 'bg-[#2525D9] text-white border-[#2525D9]' : 'border-slate-200'}`}
              >
                All Brands
              </button>
              {brands.map((b) => (
                <button
                  key={b}
                  onClick={() => { setSelectedBrand(b); setShowBrands(false); }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${selectedBrand === b ? 'bg-[#2525D9] text-white border-[#2525D9]' : 'border-slate-200 dark:border-slate-700'}`}
                >
                  {b}
                </button>
              ))}
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400">No items in this category yet.</div>
          ) : (
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-5">
              {filtered.map((p) => {
                const firstVar = p.variants?.[0];
                const sell = firstVar?.sellingPrice ?? p.sellingPrice;
                const mrp = firstVar?.regularPrice ?? p.regularPrice;
                const pct = mrp > sell ? Math.round(((mrp - sell) / mrp) * 100) : 0;
                const isSaved = favs.includes(p.id);
                const qty = cartQtyMap[p.id] || 0;
                const ci = cartItemMap[p.id];

                return (
                  <div key={p.id} className="flex flex-col">
                    {/* Crisp Square Product Image Tile */}
                    <div className="relative rounded-2xl bg-[#F8FAFC] dark:bg-slate-800 border border-slate-100 dark:border-slate-700/70 p-2 mb-2">
                      <button
                        type="button"
                        onClick={() => toggleFav(p.id)}
                        className="absolute top-2 right-2 z-10 p-1 rounded-full bg-white/90 dark:bg-slate-900/90"
                      >
                        <Heart className={`w-3.5 h-3.5 ${isSaved ? 'fill-[#F00062] text-[#F00062]' : 'text-slate-300'}`} />
                      </button>
                      <button onClick={() => onSelectProduct(p)} className="w-full aspect-square block overflow-hidden rounded-xl">
                        <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-full object-cover" />
                      </button>

                      {/* Bottom Row: Weight/Unit Left + ADD / Solid Blue − qty + Right */}
                      <div className="mt-2 flex items-center justify-between gap-1">
                        <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 truncate min-w-0">
                          {firstVar ? firstVar.name : p.unit}
                        </span>
                        {qty > 0 && ci ? (
                          <div className="flex items-center bg-[#2525D9] text-white rounded-full h-7 px-1.5 gap-2 shadow-sm shrink-0">
                            <button onClick={() => onUpdateCartQty(ci.id, qty - 1)} className="font-extrabold text-sm leading-none">−</button>
                            <span className="text-xs font-extrabold tabular-nums">{qty}</span>
                            <button onClick={() => onUpdateCartQty(ci.id, qty + 1)} className="font-extrabold text-sm leading-none">+</button>
                          </div>
                        ) : (
                          <button
                            onClick={() => (p.variants?.length > 0 ? onSelectProduct(p) : onQuickAdd(p))}
                            className="h-7 px-3.5 rounded-full border border-[#2525D9] bg-white dark:bg-slate-900 text-[#2525D9] dark:text-indigo-300 text-[11px] font-extrabold hover:bg-[#2525D9] hover:text-white transition active:scale-95 shrink-0"
                          >
                            ADD
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Price, Struck MRP, % Off, Title & Lightning ETA */}
                    <button onClick={() => onSelectProduct(p)} className="text-left space-y-0.5 px-1">
                      <div className="flex items-baseline gap-1.5 tabular-nums">
                        <span className="font-display text-[14px] font-extrabold text-[#0F172A] dark:text-white">{formatINR(sell)}</span>
                        {mrp > sell && <span className="text-[11px] line-through text-slate-400">{formatINR(mrp)}</span>}
                      </div>
                      {pct > 0 && <p className="text-[10px] font-extrabold text-emerald-600">{pct}% off</p>}
                      <h3 className="text-[12px] font-semibold text-[#0F172A] dark:text-slate-100 line-clamp-2 leading-snug">{p.name}</h3>
                      <p className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500 pt-0.5">
                        <Zap className="w-3 h-3 text-slate-400 fill-slate-400" /> {p.vendor?.deliveryEstimateMin || 16} mins
                      </p>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Page 3 Signature Floating Cart Bar (Thumbnails + X items + You save ₹Y + Outlined View cart) */}
      {cart.itemCount > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[488px] z-50 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-[0_8px_30px_rgba(15,23,42,0.16)] px-3.5 py-2.5 flex items-center justify-between gap-3 rw-safe-bottom">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex -space-x-2 shrink-0">
              {cartThumbs.map((src, idx) => (
                <img key={idx} src={src} alt="" className="w-8 h-8 rounded-full object-cover border-2 border-white dark:border-slate-900 bg-slate-100" />
              ))}
            </div>
            <div className="min-w-0">
              <p className="font-display text-xs font-extrabold text-[#0F172A] dark:text-white leading-tight">{cart.itemCount} item{cart.itemCount > 1 ? 's' : ''}</p>
              {cartSavings > 0 ? (
                <p className="text-[11px] font-bold text-emerald-600 truncate">You save {formatINR(cartSavings)}</p>
              ) : (
                <p className="text-[11px] text-slate-500 truncate">{formatINR(cart.subtotal)}</p>
              )}
            </div>
          </div>
          <button
            onClick={onViewCart}
            className="shrink-0 px-5 py-2 rounded-full border border-[#2525D9] text-[#2525D9] dark:text-indigo-300 dark:border-indigo-400 font-display text-xs font-extrabold hover:bg-[#2525D9] hover:text-white transition"
          >
            View cart
          </button>
        </div>
      )}
    </div>
  );
}

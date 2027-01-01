import {
  Search, Mic, ShoppingBag, ShoppingBasket, Percent, UtensilsCrossed, Tag,
} from 'lucide-react';

interface QuickHomeGridProps {
  topTab: 'low_price' | 'groceries' | 'coupons' | 'food';
  setTopTab: (t: 'low_price' | 'groceries' | 'coupons' | 'food') => void;
  categories: any[];
  products: any[];
  onOpenCategory: (categoryId: string, title?: string) => void;
  onSelectProduct: (p: any) => void;
  onQuickAdd: (p: any) => void;
  onSearchFocus: () => void;
  onVoiceSearch: () => void;
  onApplyCouponCode: (code: string) => void;
  resolveAsset: (u?: string | null) => string;
  formatINR: (n: number) => string;
  cartQtyMap: Record<string, number>;
  cartItemMap: Record<string, any>;
  onUpdateCartQty: (cartItemId: string, qty: number) => void;
  foodSlot: React.ReactNode;
}

const FRESH_KEYS = ['vegetab', 'fruit', 'baker', 'cake', 'batter', 'bread', 'dairy', 'milk', 'cheese', 'paneer', 'ice', 'meat'];
const PACKAGED_KEYS = ['grocer', 'snack', 'chip', 'biscuit', 'chocol', 'sweet', 'beverag', 'drink', 'juice', 'cereal', 'noodle', 'household', 'personal', 'medic'];

export function QuickHomeGrid({
  topTab,
  setTopTab,
  categories,
  products,
  onOpenCategory,
  onSelectProduct,
  onQuickAdd,
  onSearchFocus,
  onVoiceSearch,
  onApplyCouponCode,
  resolveAsset,
  formatINR,
  cartQtyMap,
  cartItemMap,
  onUpdateCartQty,
  foodSlot,
}: QuickHomeGridProps) {
  const lower = (c: any) => `${c?.slug || ''} ${c?.name || ''}`.toLowerCase();
  const freshCats = categories.filter((c) => FRESH_KEYS.some((k) => lower(c).includes(k)));
  const packagedCats = categories.filter(
    (c) => PACKAGED_KEYS.some((k) => lower(c).includes(k)) && !freshCats.some((f) => f.id === c.id)
  );
  const otherCats = categories.filter(
    (c) => !freshCats.some((f) => f.id === c.id) && !packagedCats.some((p) => p.id === c.id)
  );

  const lowPriceProducts = [...products]
    .sort((a, b) => {
      const pa = a.variants?.[0]?.sellingPrice ?? a.sellingPrice;
      const pb = b.variants?.[0]?.sellingPrice ?? b.sellingPrice;
      return pa - pb;
    });

  const renderTileGrid = (items: any[]) => (
    <div className="grid grid-cols-4 gap-x-2.5 gap-y-4">
      {items.map((c) => (
        <button
          key={c.id}
          onClick={() => onOpenCategory(c.id, c.name)}
          className="flex flex-col items-center gap-1.5 group active:scale-95 transition"
        >
          <div className="w-full aspect-square rounded-2xl bg-[#FAF6EE] dark:bg-slate-800/90 border border-[#EFE8D8] dark:border-slate-700/70 p-2 flex items-center justify-center overflow-hidden">
            <img
              src={resolveAsset(c.imageUrl)}
              alt={c.name}
              className="w-full h-full object-cover rounded-xl group-hover:scale-105 transition duration-200"
            />
          </div>
          <span className="text-[11px] font-medium text-[#0F172A] dark:text-slate-200 text-center leading-tight line-clamp-2 min-h-[28px]">
            {c.name.replace(' & Supermarkets', '').replace(' & Hotels', '').replace(' & Sweets', '')}
          </span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="bg-white dark:bg-[#0F172A] min-h-screen pb-32">
      {/* Page 1 Signature Floating Pill Search Bar */}
      <div className="px-4 pt-3 pb-2 bg-white dark:bg-[#0F172A]">
        <div className="flex items-center gap-2.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-[0_2px_12px_rgba(15,23,42,0.06)] px-4 py-2.5">
          <button onClick={onSearchFocus} className="flex items-center gap-2.5 flex-1 min-w-0 text-left">
            <Search className="w-4 h-4 text-[#0F172A] dark:text-slate-300 shrink-0" />
            <span className="text-sm text-slate-500 dark:text-slate-400 truncate">Search for &ldquo;atta&rdquo;, &ldquo;milk&rdquo;, &ldquo;biryani&rdquo;</span>
          </button>
          <button
            type="button"
            onClick={onVoiceSearch}
            aria-label="Voice search"
            className="p-1 text-[#0F172A] dark:text-slate-200 hover:text-rwBlue transition shrink-0"
          >
            <Mic className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Page 1 Signature 4-Icon Horizontal Category Tab Strip */}
      <div className="grid grid-cols-4 border-b border-slate-100 dark:border-slate-800 px-2 bg-white dark:bg-[#0F172A] sticky top-[54px] z-20">
        {([
          { id: 'low_price', label: 'Low Price', icon: ShoppingBag },
          { id: 'groceries', label: 'Groceries', icon: ShoppingBasket },
          { id: 'food', label: 'Food', icon: UtensilsCrossed },
          { id: 'coupons', label: 'Coupons', icon: Percent },
        ] as const).map(({ id, label, icon: Icon }) => {
          const active = topTab === id;
          return (
            <button
              key={id}
              onClick={() => setTopTab(id)}
              className={`relative flex flex-col items-center gap-1 pt-2.5 pb-2 transition ${
                active ? 'text-[#0F172A] dark:text-white font-bold' : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'stroke-[2.2] text-[#2525D9] dark:text-indigo-400' : 'stroke-[1.6]'}`} />
              <span className="text-[11px]">{label}</span>
              {active && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-10 h-[3px] rounded-full bg-[#2525D9] dark:bg-indigo-400" />}
            </button>
          );
        })}
      </div>

      {/* TAB: GROCERIES (EXACT PAGE 1 4-COLUMN CATEGORY DISCOVERY GRID) */}
      {topTab === 'groceries' && (
        <div className="px-4 pt-5 space-y-7 rw-fade-up">
          {freshCats.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[17px] font-extrabold text-[#0F172A] dark:text-white tracking-tight">Fresh</h2>
                <button onClick={() => onOpenCategory('', 'All Groceries')} className="text-xs font-bold text-[#2525D9] dark:text-indigo-400">
                  See all
                </button>
              </div>
              {renderTileGrid(freshCats)}
            </section>
          )}

          {packagedCats.length > 0 && (
            <section className="space-y-3.5">
              <h2 className="font-display text-[17px] font-extrabold text-[#0F172A] dark:text-white tracking-tight">
                Biscuits, Drinks &amp; Packaged Foods
              </h2>
              {renderTileGrid(packagedCats)}
            </section>
          )}

          {otherCats.length > 0 && (
            <section className="space-y-3.5">
              <h2 className="font-display text-[17px] font-extrabold text-[#0F172A] dark:text-white tracking-tight">
                More Categories
              </h2>
              {renderTileGrid(otherCats)}
            </section>
          )}

          {/* Fallback if categories are uncategorized */}
          {freshCats.length === 0 && packagedCats.length === 0 && otherCats.length === 0 && categories.length > 0 && (
            <section className="space-y-3.5">
              <h2 className="font-display text-[17px] font-extrabold text-[#0F172A] dark:text-white tracking-tight">
                Shop by Category
              </h2>
              {renderTileGrid(categories)}
            </section>
          )}
        </div>
      )}

      {/* TAB: LOW PRICE (VALUE STEALS GRID) */}
      {topTab === 'low_price' && (
        <div className="px-4 pt-5 space-y-4 rw-fade-up">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-[17px] font-extrabold text-[#0F172A] dark:text-white">Lowest Prices Today</h2>
              <p className="text-xs text-slate-500">Top value picks delivered in minutes</p>
            </div>
            <button onClick={() => onOpenCategory('', 'All Deals')} className="text-xs font-bold text-[#2525D9]">View all</button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {lowPriceProducts.map((p) => {
              const firstVar = p.variants?.[0];
              const sell = firstVar?.sellingPrice ?? p.sellingPrice;
              const mrp = firstVar?.regularPrice ?? p.regularPrice;
              const pct = mrp > sell ? Math.round(((mrp - sell) / mrp) * 100) : 0;
              const qty = cartQtyMap[p.id] || 0;
              const ci = cartItemMap[p.id];
              return (
                <div key={p.id} className="bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-100 dark:border-slate-800 p-2.5 flex flex-col">
                  <div className="relative aspect-square rounded-xl bg-slate-50 dark:bg-slate-800 overflow-hidden mb-2">
                    <button onClick={() => onSelectProduct(p)} className="w-full h-full block">
                      <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-full object-cover" />
                    </button>
                    <div className="absolute bottom-1.5 inset-x-1.5 flex items-center justify-between gap-1">
                      <span className="bg-white/95 dark:bg-slate-900/95 text-[10px] font-bold px-2 py-0.5 rounded-full text-slate-600 dark:text-slate-300 truncate max-w-[60px]">
                        {firstVar ? firstVar.name : p.unit}
                      </span>
                      {qty > 0 && ci && !p.variants?.length ? (
                        <div className="flex items-center bg-[#2525D9] text-white rounded-full h-7 px-1 gap-1.5 shadow-sm">
                          <button onClick={() => onUpdateCartQty(ci.id, qty - 1)} className="w-5 h-5 flex items-center justify-center font-bold">−</button>
                          <span className="text-xs font-extrabold tabular-nums">{qty}</span>
                          <button onClick={() => onUpdateCartQty(ci.id, qty + 1)} className="w-5 h-5 flex items-center justify-center font-bold">+</button>
                        </div>
                      ) : (
                        <button
                          onClick={() => (p.variants?.length > 0 ? onSelectProduct(p) : onQuickAdd(p))}
                          className="h-7 px-3 rounded-full bg-white dark:bg-slate-900 border border-[#2525D9] text-[#2525D9] dark:text-indigo-300 text-[11px] font-extrabold shadow-sm"
                        >
                          ADD
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="font-display text-sm font-extrabold text-[#0F172A] dark:text-white">{formatINR(sell)}</span>
                    {mrp > sell && <span className="text-[10px] line-through text-slate-400">{formatINR(mrp)}</span>}
                  </div>
                  {pct > 0 && <span className="text-[10px] font-extrabold text-emerald-600">{pct}% off</span>}
                  <button onClick={() => onSelectProduct(p)} className="text-left text-xs font-bold text-[#0F172A] dark:text-white line-clamp-2 leading-snug mt-0.5">
                    {p.name}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: FOOD (SWIGGY-INSPIRED EXPERIENCE PRESERVED) */}
      {topTab === 'food' && <div className="pt-3">{foodSlot}</div>}

      {/* TAB: COUPONS */}
      {topTab === 'coupons' && (
        <div className="px-4 pt-5 space-y-3 rw-fade-up">
          <h2 className="font-display text-[17px] font-extrabold text-[#0F172A] dark:text-white">Available Coupons &amp; Offers</h2>
          {[
            { code: 'ROCKET20', title: '20% OFF on Orders above ₹299', desc: 'Maximum discount ₹100 on groceries & food', color: 'bg-indigo-50 border-indigo-200 dark:bg-indigo-950/40 dark:border-indigo-800' },
            { code: 'WELCOME50', title: 'Flat ₹50 OFF on First Order', desc: 'Valid on orders above ₹199 across all shops', color: 'bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:border-rose-800' },
          ].map((cp) => (
            <div key={cp.code} className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${cp.color}`}>
              <div className="space-y-1 min-w-0">
                <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[#2525D9] dark:text-indigo-300 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                  <Tag className="w-3 h-3 text-[#F00062]" /> {cp.code}
                </span>
                <p className="font-display font-extrabold text-sm text-[#0F172A] dark:text-white">{cp.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">{cp.desc}</p>
              </div>
              <button
                onClick={() => onApplyCouponCode(cp.code)}
                className="shrink-0 px-3.5 py-2 rounded-full bg-[#2525D9] text-white text-xs font-extrabold"
              >
                Use
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

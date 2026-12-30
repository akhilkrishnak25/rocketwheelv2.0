import { useState } from 'react';
import {
  Star, Clock, Search, Heart, Plus, Minus, ChevronLeft, BadgePercent,
  SlidersHorizontal, Flame, Utensils,
} from 'lucide-react';

interface FoodHomeProps {
  restaurants: any[];
  dishes: any[];
  categories: any[];
  favs: string[];
  toggleFav: (id: string) => void;
  onOpenRestaurant: (shop: any) => void;
  onAddDish: (product: any, variant?: any) => void;
  resolveAsset: (url?: string | null) => string;
  formatINR: (n: number) => string;
  cartQtyMap: Record<string, number>;
  onSearchFocus: () => void;
}

export function FoodHome({
  restaurants,
  dishes,
  categories,
  favs,
  toggleFav,
  onOpenRestaurant,
  onAddDish,
  resolveAsset,
  formatINR,
  cartQtyMap,
  onSearchFocus,
}: FoodHomeProps) {
  const [filterVeg, setFilterVeg] = useState(false);
  const [filterFast, setFilterFast] = useState(false);
  const [sortMode, setSortMode] = useState<'popular' | 'rating' | 'eta'>('popular');
  const [selectedFoodCat, setSelectedFoodCat] = useState('');

  const foodCats = categories.filter((c) =>
    ['food', 'bakery', 'meat', 'beverages', 'snacks', 'biryani'].some((k) =>
      (c.slug || c.name || '').toLowerCase().includes(k)
    )
  );

  const visibleRestaurants = [...restaurants]
    .filter((r) => !filterFast || (r.deliveryEstimateMin || 30) <= 30)
    .sort((a, b) => {
      if (sortMode === 'rating') return (b.rating || 0) - (a.rating || 0);
      if (sortMode === 'eta') return (a.deliveryEstimateMin || 30) - (b.deliveryEstimateMin || 30);
      return (b.ratingCount || 0) - (a.ratingCount || 0);
    });

  const isNonVeg = (d: any) => {
    const dt = (d?.categorySpecificMeta?.dietType || '').toUpperCase();
    if (dt === 'NON_VEG') return true;
    if (dt === 'VEG') return false;
    return /\b(chicken|mutton|fish|prawn|prawns|beef|meat|lamb|kebab|tandoori|biryani.*chicken|egg)\b/i.test(
      `${d?.name || ''} ${d?.description || ''}`
    );
  };

  const visibleDishes = dishes.filter((d) => {
    if (filterVeg && isNonVeg(d)) return false;
    if (selectedFoodCat && d.categoryId !== selectedFoodCat) return false;
    return true;
  });

  return (
    <div className="space-y-6 pb-8">
      {/* Swiggy-style clean search trigger */}
      <div className="px-4">
        <button
          onClick={onSearchFocus}
          className="w-full flex items-center gap-3 rounded-2xl bg-slate-100/90 dark:bg-slate-800/90 px-4 py-3 text-left text-sm text-slate-500 dark:text-slate-400 transition active:scale-[0.99]"
        >
          <Search className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="truncate flex-1">Search for biryani, cakes, restaurants…</span>
        </button>
      </div>

      {/* Editorial Promo Carousel */}
      <div className="flex gap-3 overflow-x-auto no-scrollbar px-4">
        <div className="shrink-0 w-[86%] rounded-2xl bg-[#0F172A] text-white p-5 flex items-center justify-between gap-3 relative overflow-hidden">
          <div className="space-y-1.5 z-10">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-rwOrange">
              <Flame className="w-3 h-3" /> Flat Deal
            </span>
            <h3 className="font-display text-lg font-extrabold leading-tight">20% OFF on Food Orders</h3>
            <p className="text-xs text-slate-300">Use <b className="text-white font-mono">ROCKET20</b> above ₹299</p>
          </div>
          <div className="w-16 h-16 rounded-2xl bg-rwPink/20 flex items-center justify-center shrink-0">
            <BadgePercent className="w-9 h-9 text-rwPink" />
          </div>
        </div>
        <div className="shrink-0 w-[82%] rounded-2xl bg-indigo-50 dark:bg-slate-800 border border-indigo-100 dark:border-slate-700 p-5 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-widest text-rwBlue dark:text-indigo-300">Welcome Offer</span>
            <h3 className="font-display text-lg font-extrabold text-[#0F172A] dark:text-white leading-tight">Flat ₹50 Off</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">Code <b className="font-mono text-rwBlue">WELCOME50</b> above ₹199</p>
          </div>
          <Utensils className="w-10 h-10 text-rwBlue/70 shrink-0" />
        </div>
      </div>

      {/* Swiggy-style "What's on your mind?" circular food categories */}
      {foodCats.length > 0 && (
        <section className="space-y-3">
          <div className="px-4 flex items-center justify-between">
            <h2 className="font-display text-[15px] font-extrabold tracking-tight text-[#0F172A] dark:text-white">What's on your mind?</h2>
            {selectedFoodCat && (
              <button onClick={() => setSelectedFoodCat('')} className="text-xs font-semibold text-rwPink">Clear</button>
            )}
          </div>
          <div className="flex gap-4 overflow-x-auto no-scrollbar px-4">
            {foodCats.map((c) => {
              const active = selectedFoodCat === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedFoodCat(active ? '' : c.id)}
                  className="shrink-0 flex flex-col items-center gap-1.5 w-16 group"
                >
                  <div className={`w-16 h-16 rounded-full overflow-hidden bg-slate-100 transition ${active ? 'ring-2 ring-rwPink ring-offset-2' : 'ring-1 ring-slate-200/70 dark:ring-slate-700'}`}>
                    <img src={resolveAsset(c.imageUrl)} alt={c.name} className="w-full h-full object-cover group-hover:scale-105 transition" />
                  </div>
                  <span className={`text-[11px] font-semibold text-center leading-tight line-clamp-2 ${active ? 'text-rwPink' : 'text-slate-700 dark:text-slate-300'}`}>
                    {c.name.replace('& Hotels', '').replace('& Sweets', '')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Horizontal Filter Chips */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar px-4">
        <button
          onClick={() => setSortMode(sortMode === 'popular' ? 'rating' : sortMode === 'rating' ? 'eta' : 'popular')}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Sort: {sortMode === 'popular' ? 'Relevance' : sortMode === 'rating' ? 'Rating' : 'Fastest'}
        </button>
        <button
          onClick={() => setFilterFast(!filterFast)}
          className={`shrink-0 px-3 py-1.5 rounded-full border text-xs font-semibold transition ${
            filterFast ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
          }`}
        >
          Under 30 mins
        </button>
        <button
          onClick={() => setFilterVeg(!filterVeg)}
          className={`shrink-0 px-3 py-1.5 rounded-full border text-xs font-semibold transition ${
            filterVeg ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
          }`}
        >
          Pure Veg
        </button>
      </div>

      {/* Popular Restaurants Horizontal Carousel */}
      {visibleRestaurants.length > 0 && (
        <section className="space-y-3">
          <div className="px-4">
            <h2 className="font-display text-[15px] font-extrabold text-[#0F172A] dark:text-white">Top restaurants near you</h2>
          </div>
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar px-4">
            {visibleRestaurants.map((r) => (
              <div
                key={r.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenRestaurant(r)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenRestaurant(r); } }}
                className="shrink-0 w-[240px] text-left group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rwBlue rounded-2xl"
              >
                <div className="relative h-36 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <img src={resolveAsset(r.shopImageUrl)} alt={r.shopName} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 to-transparent pointer-events-none" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between text-white pointer-events-none">
                    <span className="font-display font-extrabold text-sm drop-shadow">UP TO 20% OFF</span>
                    {!r.isOpen && <span className="text-[10px] font-bold bg-black/70 px-2 py-0.5 rounded-full">CLOSED</span>}
                  </div>
                  <button
                    type="button"
                    aria-label="Save restaurant"
                    onClick={(e) => { e.stopPropagation(); toggleFav(r.id); }}
                    className="absolute top-2.5 right-2.5 z-10 p-1.5 rounded-full bg-white/95 text-slate-700 shadow-sm hover:scale-105 transition"
                  >
                    <Heart className={`w-3.5 h-3.5 ${favs.includes(r.id) ? 'fill-rwPink text-rwPink' : ''}`} />
                  </button>
                </div>
                <div className="pt-2 space-y-0.5">
                  <h3 className="font-display font-bold text-[15px] text-[#0F172A] dark:text-white truncate">{r.shopName}</h3>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400">
                      <Star className="w-3.5 h-3.5 fill-current" /> {r.rating}
                    </span>
                    <span>•</span>
                    <span>{r.deliveryEstimateMin}–{(r.deliveryEstimateMin || 25) + 10} mins</span>
                  </div>
                  <p className="text-xs text-slate-500 truncate">{r.shopCategory?.name} • {r.distanceKm} km</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Trending Dishes — Swiggy-style Horizontal Split Row */}
      <section className="space-y-3 px-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[15px] font-extrabold text-[#0F172A] dark:text-white">Recommended dishes</h2>
          <span className="text-xs font-medium text-slate-500">{visibleDishes.length} items</span>
        </div>

        <div className="divide-y divide-slate-200/70 dark:divide-slate-800 bg-white dark:bg-[#1E293B] rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden">
          {visibleDishes.map((d) => {
            const qty = cartQtyMap[d.id] || 0;
            const nonVeg = isNonVeg(d);
            const price = d.variants?.[0]?.sellingPrice ?? d.sellingPrice;
            return (
              <div key={d.id} className="p-4 flex gap-4 items-center">
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${nonVeg ? 'border-rose-600' : 'border-emerald-600'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${nonVeg ? 'bg-rose-600' : 'bg-emerald-600'}`} />
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">{d.vendor?.shopName}</span>
                  </div>
                  <h3 className="font-display font-bold text-[15px] text-[#0F172A] dark:text-white leading-snug">{d.name}</h3>
                  <div className="flex items-baseline gap-2 tabular-nums">
                    <span className="font-display font-extrabold text-sm">{formatINR(price)}</span>
                    {d.regularPrice > price && <span className="text-xs line-through text-slate-400">{formatINR(d.regularPrice)}</span>}
                  </div>
                  {d.description && <p className="text-xs text-slate-500 line-clamp-2 pt-0.5">{d.description}</p>}
                </div>

                {/* Right-aligned square food photo + floating ADD button */}
                <div className="relative w-28 h-28 shrink-0">
                  <button onClick={() => onAddDish(d)} className="w-full h-full rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 block">
                    <img src={resolveAsset(d.images?.[0]?.url)} alt={d.name} className="w-full h-full object-cover" />
                  </button>
                  <button
                    onClick={() => onAddDish(d)}
                    className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 min-w-[78px] h-8 px-3 rounded-xl text-xs font-extrabold shadow-md border transition active:scale-95 ${
                      qty > 0
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {qty > 0 ? `${qty} IN BAG` : 'ADD'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// =========================================================
// FULL-SCREEN RESTAURANT MENU VIEW (Swiggy-inspired)
// =========================================================
export function RestaurantDetailView({
  shop,
  onBack,
  onAddItem,
  resolveAsset,
  formatINR,
}: {
  shop: any;
  onBack: () => void;
  onAddItem: (product: any) => void;
  resolveAsset: (u?: string | null) => string;
  formatINR: (n: number) => string;
}) {
  const [query, setQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);

  const items = (shop.products || []).filter((p: any) => {
    if (query && !p.name.toLowerCase().includes(query.toLowerCase())) return false;
    if (vegOnly && p.categorySpecificMeta?.dietType && p.categorySpecificMeta.dietType !== 'VEG') return false;
    return true;
  });

  return (
    <div className="fixed inset-0 z-40 bg-[#F7F8FC] dark:bg-[#0F172A] overflow-y-auto pb-28">
      <div className="max-w-lg mx-auto min-h-full bg-white dark:bg-[#0F172A]">
        {/* Cover Image Hero */}
        <div className="relative h-52 bg-slate-900">
          <img src={resolveAsset(shop.shopImageUrl)} alt={shop.shopName} className="w-full h-full object-cover opacity-90" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/30" />
          <button onClick={onBack} className="absolute top-4 left-4 w-9 h-9 rounded-full bg-white/95 text-[#0F172A] flex items-center justify-center shadow">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="absolute bottom-4 left-4 right-4 text-white">
            <h1 className="font-display text-2xl font-extrabold">{shop.shopName}</h1>
            <p className="text-xs text-white/85 flex items-center gap-2 mt-1">
              <span className="inline-flex items-center gap-1 bg-emerald-600 px-2 py-0.5 rounded-full font-bold">
                <Star className="w-3 h-3 fill-white" /> {shop.rating}
              </span>
              <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {shop.deliveryEstimateMin} mins</span>
              <span>• {shop.distanceKm} km</span>
            </p>
          </div>
        </div>

        {/* Sticky Menu Search & Veg Filter */}
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="rw-input !pl-9 !py-2 text-xs !rounded-xl" placeholder="Search menu..." value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <button
            onClick={() => setVegOnly(!vegOnly)}
            className={`px-3 rounded-xl text-xs font-bold border transition ${vegOnly ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-200 dark:border-slate-700'}`}
          >
            Veg
          </button>
        </div>

        <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
          {items.map((p: any) => {
            const nonVeg = /\b(chicken|mutton|fish|prawn|prawns|beef|meat|lamb|kebab|egg)\b/i.test(`${p?.name || ''} ${p?.description || ''}`) || p.categorySpecificMeta?.dietType === 'NON_VEG';
            const price = p.variants?.[0]?.sellingPrice ?? p.sellingPrice;
            return (
              <div key={p.id} className="p-4 flex gap-4 items-center">
                <div className="flex-1 min-w-0 space-y-1">
                  <span className={`inline-flex w-3.5 h-3.5 rounded-sm border items-center justify-center ${nonVeg ? 'border-rose-600' : 'border-emerald-600'}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${nonVeg ? 'bg-rose-600' : 'bg-emerald-600'}`} />
                  </span>
                  <h3 className="font-display font-bold text-[15px]">{p.name}</h3>
                  <p className="font-display font-extrabold text-sm tabular-nums">{formatINR(price)}</p>
                  {p.description && <p className="text-xs text-slate-500 line-clamp-2">{p.description}</p>}
                  {p.variants?.length > 0 && <p className="text-[10px] font-semibold text-rwBlue">{p.variants.length} customisable options</p>}
                </div>
                <div className="relative w-26 h-26 shrink-0">
                  <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-24 h-24 rounded-2xl object-cover bg-slate-100" />
                  <button
                    onClick={() => onAddItem(p)}
                    className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-4 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-emerald-700 text-xs font-extrabold shadow-md active:scale-95"
                  >
                    ADD
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

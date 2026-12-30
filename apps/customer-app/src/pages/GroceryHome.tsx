import { useState } from 'react';
import {
  Search, Heart, Plus, Tag, Sparkles, SlidersHorizontal,
} from 'lucide-react';

interface GroceryHomeProps {
  products: any[];
  categories: any[];
  recentlyViewed: any[];
  favs: string[];
  toggleFav: (id: string) => void;
  onSelectProduct: (p: any) => void;
  onQuickAdd: (p: any) => void;
  resolveAsset: (u?: string | null) => string;
  formatINR: (n: number) => string;
  onSearchFocus: () => void;
}

export function GroceryHome({
  products,
  categories,
  recentlyViewed,
  favs,
  toggleFav,
  onSelectProduct,
  onQuickAdd,
  resolveAsset,
  formatINR,
  onSearchFocus,
}: GroceryHomeProps) {
  const [selectedCat, setSelectedCat] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'discount' | 'price_asc' | 'price_desc'>('discount');

  const groceryCats = categories.filter(
    (c) => !['food', 'meat'].includes((c.slug || '').toLowerCase())
  );
  const brands = Array.from(new Set(products.map((p) => p.brand).filter(Boolean))) as string[];

  const filtered = [...products]
    .filter((p) => (!selectedCat || p.categoryId === selectedCat) && (!selectedBrand || p.brand === selectedBrand))
    .sort((a, b) => {
      const pa = a.variants?.[0]?.sellingPrice ?? a.sellingPrice;
      const pb = b.variants?.[0]?.sellingPrice ?? b.sellingPrice;
      if (sortBy === 'price_asc') return pa - pb;
      if (sortBy === 'price_desc') return pb - pa;
      if (sortBy === 'discount') return (b.discountPercent || 0) - (a.discountPercent || 0);
      return 0;
    });

  return (
    <div className="space-y-5 pb-8 bg-[#F4F6FB] dark:bg-[#0F172A]">
      {/* JioMart-style clean blue-accented search strip */}
      <div className="bg-white dark:bg-[#1E293B] px-4 pt-3 pb-4 border-b border-slate-200/70 dark:border-slate-800 space-y-3">
        <button
          onClick={onSearchFocus}
          className="w-full flex items-center gap-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-left text-sm text-slate-500"
        >
          <Search className="w-4 h-4 text-rwBlue shrink-0" />
          <span className="truncate flex-1">Search atta, rice, milk, fruits, brands…</span>
        </button>

        {/* Smart Value Banner */}
        <div className="rounded-xl bg-gradient-to-r from-[#EFF6FF] to-[#FCE7F3] dark:from-slate-800 dark:to-indigo-950 border border-blue-100 dark:border-slate-700 px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-rwBlue dark:text-indigo-300 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-rwPink" /> Super Saver Grocery
            </p>
            <p className="font-display font-extrabold text-sm text-[#0F172A] dark:text-white">Daily essentials at wholesale MRP savings</p>
          </div>
          <span className="shrink-0 inline-flex items-center gap-1 bg-rwBlue text-white text-[10px] font-extrabold px-2.5 py-1 rounded-lg">
            <Tag className="w-3 h-3" /> ROCKET20
          </span>
        </div>
      </div>

      {/* JioMart-style 4-column Category Tile Grid */}
      <section className="bg-white dark:bg-[#1E293B] px-4 py-4 border-y border-slate-200/60 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-extrabold text-[15px]">Shop by Category</h2>
          {selectedCat && <button onClick={() => setSelectedCat('')} className="text-xs font-bold text-rwBlue">View All</button>}
        </div>
        <div className="grid grid-cols-4 gap-2.5">
          {groceryCats.slice(0, 8).map((c) => {
            const active = selectedCat === c.id;
            return (
              <button
                key={c.id}
                onClick={() => setSelectedCat(active ? '' : c.id)}
                className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border transition ${
                  active
                    ? 'border-rwBlue bg-indigo-50/70 dark:bg-rwBlue/20'
                    : 'border-slate-100 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/50'
                }`}
              >
                <img src={resolveAsset(c.imageUrl)} alt={c.name} className="w-12 h-12 rounded-lg object-cover bg-white" />
                <span className="text-[10px] font-semibold text-center leading-tight line-clamp-2">{c.name.replace('& Supermarkets', '').replace('& Vegetables', '')}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Brand Strip */}
      {brands.length > 0 && (
        <section className="px-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-[14px]">Shop by Brand</h2>
            {selectedBrand && <button onClick={() => setSelectedBrand('')} className="text-xs font-bold text-rwPink">Reset</button>}
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {brands.map((b) => (
              <button
                key={b}
                onClick={() => setSelectedBrand(selectedBrand === b ? '' : b)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                  selectedBrand === b
                    ? 'bg-rwBlue text-white border-rwBlue'
                    : 'bg-white dark:bg-[#1E293B] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed Row (if logged in & populated) */}
      {recentlyViewed.length > 0 && (
        <section className="space-y-2.5 px-4">
          <h2 className="font-display font-extrabold text-[14px]">Recently Viewed</h2>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar">
            {recentlyViewed.map((p) => (
              <button key={p.id} onClick={() => onSelectProduct(p)} className="shrink-0 w-28 bg-white dark:bg-[#1E293B] border border-slate-200/70 dark:border-slate-700 rounded-xl p-2 text-left">
                <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-20 rounded-lg object-cover bg-slate-50" />
                <p className="text-[11px] font-bold truncate mt-1.5">{p.name}</p>
                <p className="text-xs font-extrabold text-rwBlue">{formatINR(p.variants?.[0]?.sellingPrice ?? p.sellingPrice)}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* JioMart-style Dense Supermarket Product Grid */}
      <section className="px-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-extrabold text-[15px]">Daily Essentials ({filtered.length})</h2>
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B] px-2 py-1">
            <SlidersHorizontal className="w-3 h-3 text-slate-500" />
            <select className="bg-transparent text-[11px] font-bold outline-none" value={sortBy} onChange={(e) => setSortBy(e.target.value as any)}>
              <option value="discount">Top Savings</option>
              <option value="featured">Featured</option>
              <option value="price_asc">Low → High</option>
              <option value="price_desc">High → Low</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {filtered.map((p) => {
            const firstVar = p.variants?.[0];
            const sell = firstVar?.sellingPrice ?? p.sellingPrice;
            const mrp = firstVar?.regularPrice ?? p.regularPrice;
            const save = Math.max(0, mrp - sell);
            const disc = mrp > sell ? Math.round(((mrp - sell) / mrp) * 100) : 0;
            const isSaved = favs.includes(p.id);

            return (
              <div key={p.id} className="bg-white dark:bg-[#1E293B] rounded-xl border border-slate-200/80 dark:border-slate-700/80 p-2.5 flex flex-col">
                <div className="relative h-28 bg-slate-50 dark:bg-slate-800 rounded-lg overflow-hidden mb-2">
                  <button onClick={() => onSelectProduct(p)} className="w-full h-full block">
                    <img src={resolveAsset(p.images?.[0]?.url)} alt={p.name} className="w-full h-full object-cover" />
                  </button>
                  {disc > 0 && (
                    <span className="absolute top-1.5 left-1.5 bg-emerald-600 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded">
                      {disc}% OFF
                    </span>
                  )}
                  <button onClick={() => toggleFav(p.id)} className="absolute top-1.5 right-1.5 p-1 rounded-full bg-white/95 shadow-sm">
                    <Heart className={`w-3.5 h-3.5 ${isSaved ? 'fill-rwPink text-rwPink' : 'text-slate-400'}`} />
                  </button>
                </div>

                <button onClick={() => onSelectProduct(p)} className="text-left flex-1 flex flex-col gap-0.5">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase truncate">{p.brand || p.vendor?.shopName}</p>
                  <h3 className="text-xs font-bold text-[#0F172A] dark:text-white line-clamp-2 leading-snug min-h-[32px]">{p.name}</h3>
                  <p className="text-[10px] font-medium text-slate-500">{firstVar ? firstVar.name : p.unit}</p>
                  <div className="mt-1 tabular-nums">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-sm font-extrabold text-[#0F172A] dark:text-white">{formatINR(sell)}</span>
                      {save > 0 && <span className="text-[10px] line-through text-slate-400">MRP {formatINR(mrp)}</span>}
                    </div>
                    {save > 0 && <p className="text-[10px] font-bold text-emerald-600">You save {formatINR(save)}</p>}
                  </div>
                </button>

                <button
                  onClick={() => (p.variants?.length > 0 ? onSelectProduct(p) : onQuickAdd(p))}
                  className="mt-2.5 w-full py-1.5 rounded-full border border-rwBlue text-rwBlue dark:text-indigo-300 dark:border-indigo-400 text-xs font-extrabold flex items-center justify-center gap-1 hover:bg-rwBlue hover:text-white transition active:scale-95"
                >
                  {p.variants?.length > 0 ? 'Options' : <><Plus className="w-3.5 h-3.5" /> Add</>}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

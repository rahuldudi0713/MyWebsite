import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams, useLocation } from "react-router-dom";
import { X, PackageSearch, ChevronRight, ArrowUpDown, IndianRupee, Sparkles, SlidersHorizontal } from "lucide-react";
import { useApi, useTitle, prefersReducedMotion } from "../lib/hooks";
import { useStore } from "../context/StoreContext";
import ProductCard, { ProductGrid } from "../components/ProductCard";
import { EmptyState } from "../components/ui";
import { inr } from "../lib/format";

const SORTS = [
  ["featured", "Featured"], ["price_asc", "Price: Low to High"], ["price_desc", "Price: High to Low"],
  ["newest", "Newest first"], ["popular", "Most popular"], ["rating", "Top rated"],
];

/** Dual-thumb price slider. Commits to the URL shortly after the customer stops dragging. */
function PriceRange({ bounds, value, onCommit }) {
  const [lo, setLo] = useState(value[0] ?? bounds.min);
  const [hi, setHi] = useState(value[1] ?? bounds.max);
  useEffect(() => { setLo(value[0] ?? bounds.min); setHi(value[1] ?? bounds.max); }, [value[0], value[1], bounds.min, bounds.max]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = useRef();
  const commit = (a, b) => { clearTimeout(t.current); t.current = setTimeout(() => onCommit(a <= bounds.min ? null : a, b >= bounds.max ? null : b), 350); };
  const span = Math.max(1, bounds.max - bounds.min);
  const pct = (v) => ((v - bounds.min) / span) * 100;
  const step = span > 2000 ? 50 : 10;
  if (!bounds.max) return null;
  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-xs font-semibold text-plum mb-1.5">
        <span className="flex items-center gap-1"><IndianRupee size={13} /> Price</span>
        <span className="text-ink">{inr(lo)} – {inr(hi)}</span>
      </div>
      <div className="range-dual">
        <div className="absolute top-1/2 -translate-y-1/2 inset-x-0 h-1 rounded-full bg-lavender-dark" />
        <div className="absolute top-1/2 -translate-y-1/2 h-1 rounded-full bg-berry" style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }} />
        <input type="range" min={bounds.min} max={bounds.max} step={step} value={lo} aria-label="Minimum price"
          onChange={e => { const v = Math.min(Number(e.target.value), hi - step); setLo(v); commit(v, hi); }} />
        <input type="range" min={bounds.min} max={bounds.max} step={step} value={hi} aria-label="Maximum price"
          onChange={e => { const v = Math.max(Number(e.target.value), lo + step); setHi(v); commit(lo, v); }} />
      </div>
    </div>
  );
}

/** Featured products for the selected category, gliding right → left. Pauses on hover/touch. */
function FeaturedCarousel({ category, title }) {
  const { data } = useApi(`/products?featured=1&sort=featured&limit=14${category !== "all" ? `&category=${category}` : ""}`);
  const [paused, setPaused] = useState(false);
  const list = data || [];
  if (list.length < 3) return null;
  const reduced = prefersReducedMotion();
  const loop = [...list, ...list];
  const secs = Math.max(20, list.length * 4.5);
  return (
    <section className="mb-8 rounded-3xl bg-gradient-to-br from-blush via-white to-lavender ring-1 ring-line p-4 sm:p-6 overflow-hidden" aria-label={`Featured in ${title}`}>
      <div className="flex items-center justify-between mb-4">
        <p className="flex items-center gap-2 font-serif text-2xl font-bold text-plum"><Sparkles size={20} className="text-gold" /> Featured in {title}</p>
        <span className="text-xs text-muted max-sm:hidden!">Handpicked best sellers & specials</span>
      </div>
      <div className={`relative ${reduced ? "overflow-x-auto scrollbar-hide" : "overflow-hidden"}`} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onTouchStart={() => setPaused(true)} onTouchEnd={() => setPaused(false)}>
        <div className="flex gap-3 w-max" style={reduced ? undefined : { animation: `marquee ${secs}s linear infinite`, animationPlayState: paused ? "paused" : "running" }}>
          {(reduced ? list : loop).map((p, i) => (
            <div key={`${p.id}-${i}`} className="w-[132px] sm:w-[170px] shrink-0" aria-hidden={i >= list.length || undefined}>
              <ProductCard product={p} size="sm" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Shop() {
  const { slug } = useParams();
  const loc = useLocation();
  const isGifts = loc.pathname === "/gifts";
  const category = isGifts ? "gift-combos" : slug || "all";
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const sort = params.get("sort") || "featured";
  const minP = params.get("min");
  const maxP = params.get("max");
  const inStockOnly = params.get("stock") === "1";
  const occasion = params.get("occasion") || "";
  const [moreOpen, setMoreOpen] = useState(false);
  const { categories } = useStore();
  const cat = categories.find(c => c.slug === category);

  const qs = new URLSearchParams({ sort, limit: "200" });
  if (category !== "all") qs.set("category", category);
  if (q) qs.set("search", q);
  if (minP) qs.set("minPrice", minP);
  if (maxP) qs.set("maxPrice", maxP);
  const { data, loading } = useApi(`/products?${qs}`);
  const range = useApi(`/products-price-range${category !== "all" ? `?category=${category}` : ""}`);
  const bounds = { min: Math.floor((range.data?.min || 0) / 10) * 10, max: Math.ceil((range.data?.max || 0) / 10) * 10 };

  const occasions = useMemo(() => [...new Set((data || []).map(p => p.occasion).filter(Boolean))], [data]);
  const products = useMemo(() => (data || []).filter(p => (!inStockOnly || p.inStock) && (!occasion || p.occasion === occasion)), [data, inStockOnly, occasion]);

  const title = q ? `Results for “${q}”` : isGifts ? "Gifts & Combos" : cat?.name || (category === "all" ? "Shop All" : "Collection");
  useTitle(title);

  const set = (patch) => { const n = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k); setParams(n, { replace: true }); };
  const catHref = (c) => (c.slug === "gift-combos" ? "/gifts" : `/category/${c.slug}`) + (params.toString() ? `?${new URLSearchParams([...params].filter(([k]) => k === "sort" || k === "q"))}` : "");
  const activeChips = [
    q && ["Search: " + q, () => set({ q: "" })],
    (minP || maxP) && [`${inr(minP || bounds.min)} – ${inr(maxP || bounds.max)}`, () => set({ min: "", max: "" })],
    occasion && [occasion, () => set({ occasion: "" })],
    inStockOnly && ["In stock", () => set({ stock: "" })],
  ].filter(Boolean);

  return (
    <div>
      <div className="bg-lavender relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('/images/banners/banner4-m.webp')] bg-cover bg-top opacity-50" aria-hidden />
        <div className="relative container-x py-9 sm:py-12 text-center">
          <nav className="flex justify-center items-center gap-1 text-xs text-muted mb-3" aria-label="Breadcrumb">
            <Link to="/" className="hover:text-berry">Home</Link><ChevronRight size={12} />
            {category !== "all" && <><Link to="/shop" className="hover:text-berry">Shop</Link><ChevronRight size={12} /></>}
            <span className="text-plum">{title}</span>
          </nav>
          <h1 className="font-serif text-4xl sm:text-5xl font-bold text-plum animate-fade-up">{title}</h1>
          {(isGifts || cat?.description) && !q && <p className="text-muted mt-3 max-w-xl mx-auto text-sm sm:text-base animate-fade-up">{cat?.description || "Curated gift boxes for every occasion."}</p>}
        </div>
      </div>

      {/* Category chips */}
      <div className="border-b border-line bg-white sticky top-16 md:top-20 z-30">
        <div className="container-x flex gap-2 overflow-x-auto scrollbar-hide py-3">
          <Link to={`/shop${q ? `?q=${encodeURIComponent(q)}` : ""}`} className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition ${category === "all" ? "bg-plum text-white ring-plum" : "ring-line hover:ring-plum"}`}>All</Link>
          {categories.map(c => (
            <Link key={c.id} to={catHref(c)} className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition flex items-center gap-1.5 ${category === c.slug ? "bg-plum text-white ring-plum" : "ring-line hover:ring-plum"}`}>
              {c.highlight && <Sparkles size={13} className={category === c.slug ? "text-gold" : "text-gold-dark"} />}{c.name}<span className={`text-[11px] ${category === c.slug ? "text-white/70" : "text-muted"}`}>{c.productCount}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="container-x py-6 sm:py-8">
        <div key={category} className="page-enter"><FeaturedCarousel category={category} title={cat?.name || (isGifts ? "Gifts" : "the store")} /></div>

        {/* Filter & sort bar — price first */}
        <div className="rounded-2xl ring-1 ring-line bg-white p-4 mb-5 grid gap-4 md:grid-cols-[1fr_auto_auto] md:items-end">
          <PriceRange bounds={bounds} value={[minP ? Number(minP) : null, maxP ? Number(maxP) : null]} onCommit={(a, b) => set({ min: a != null ? String(a) : "", max: b != null ? String(b) : "" })} />
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-plum flex items-center gap-1"><ArrowUpDown size={13} /> Sort by</span>
            <select value={sort} onChange={(e) => set({ sort: e.target.value === "featured" ? "" : e.target.value })} className="input input-sm !w-full md:!w-56" aria-label="Sort products">
              {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <button onClick={() => setMoreOpen(o => !o)} className={`btn btn-sm ring-1 ${moreOpen ? "bg-plum text-white ring-plum" : "bg-white ring-line text-ink"}`} aria-expanded={moreOpen}><SlidersHorizontal size={15} /> More filters</button>
          {moreOpen && (
            <div className="md:col-span-3 flex flex-wrap items-center gap-2 pt-1 border-t border-line animate-fade-up">
              <label className="flex items-center gap-2 text-sm cursor-pointer rounded-full ring-1 ring-line px-3 py-1.5 mt-3">
                <input type="checkbox" checked={inStockOnly} onChange={(e) => set({ stock: e.target.checked ? "1" : "" })} className="accent-berry w-4 h-4" /> In stock only
              </label>
              {occasions.map(o => (
                <button key={o} onClick={() => set({ occasion: occasion === o ? "" : o })} className={`mt-3 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ${occasion === o ? "bg-plum text-white ring-plum" : "ring-line hover:ring-plum"}`}>{o}</button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <p className="text-sm text-muted" aria-live="polite">{loading ? "Loading…" : `${products.length} product${products.length === 1 ? "" : "s"}`}</p>
          {activeChips.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {activeChips.map(([label, clear]) => <Chip key={label} onClear={clear}>{label}</Chip>)}
              <button onClick={() => setParams({}, { replace: true })} className="text-xs text-berry underline">Clear all</button>
            </div>
          )}
        </div>

        {!loading && products.length === 0
          ? <EmptyState icon={PackageSearch} title="No products found" text="Try a different search, widen the price range or clear some filters." cta="Browse all products" to="/shop" />
          : <ProductGrid products={products} loading={loading} count={12} />}
      </div>
    </div>
  );
}

const Chip = ({ children, onClear }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-lavender text-plum text-xs font-medium pl-3 pr-1.5 py-1 animate-fade-in">
    {children}<button onClick={onClear} className="w-5 h-5 grid place-items-center rounded-full hover:bg-white" aria-label={`Remove filter ${children}`}><X size={12} /></button>
  </span>
);

import { Link } from "react-router-dom";
import { Heart, ShoppingBag, Check, Sparkles } from "lucide-react";
import { useState } from "react";
import { useCart } from "../context/CartContext";
import { img } from "../lib/api";
import { Price, Rating } from "./ui";

/** Compact product card used everywhere (home rails, shop, search, similar products). */
export default function ProductCard({ product: p, size = "md" }) {
  const { addToCart, toggleWishlist, isWishlisted } = useCart();
  const [added, setAdded] = useState(false);
  const wished = isWishlisted(p.id);
  const href = `/product/${p.slug}`;
  const sm = size === "sm";
  const badge = !p.inStock ? "Sold out" : p.highlight ? "" : p.badge || (p.isBestSeller ? "Best seller" : p.isTrending ? "Trending" : "");

  const add = () => {
    addToCart(p, 1);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };

  return (
    <div className={`group relative flex flex-col h-full bg-white rounded-xl overflow-hidden ring-1 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift ${p.highlight && p.inStock ? "ring-gold/60 card-highlight" : "ring-line"}`}>
      <Link to={href} className="relative block aspect-[4/5] overflow-hidden bg-blush" tabIndex={-1} aria-hidden>
        <img src={img(p.image)} alt="" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover transition duration-700 group-hover:scale-[1.07]" />
        {p.hoverImage && p.hoverImage !== p.image && (
          <img src={img(p.hoverImage)} alt="" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
        )}
        <div className="absolute top-2 left-2 flex flex-col items-start gap-1">
          {p.highlight && p.inStock && <span className="badge-shimmer inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider shadow-sm"><Sparkles size={10} />{p.highlightBadge}</span>}
          {badge && <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider ${!p.inStock ? "bg-ink/80 text-white" : "bg-white/95 text-berry shadow-sm"}`}>{badge}</span>}
        </div>
        {!p.inStock && <div className="absolute inset-0 bg-white/40" />}
      </Link>
      <button
        onClick={() => toggleWishlist(p)}
        aria-label={wished ? `Remove ${p.name} from wishlist` : `Add ${p.name} to wishlist`}
        aria-pressed={wished}
        className="absolute top-2 right-2 w-8 h-8 grid place-items-center rounded-full bg-white/95 shadow-sm hover:scale-110 transition"
      >
        <Heart size={15} className={wished ? "fill-berry text-berry animate-pop" : "text-plum"} />
      </button>

      <div className={`flex flex-col flex-1 ${sm ? "p-2 gap-0.5" : "p-2.5 gap-1"}`}>
        <Link to={href} className={`${sm ? "text-[12px]" : "text-[13px]"} font-medium text-ink leading-snug line-clamp-2 hover:text-berry min-h-[2.5em]`}>{p.name}</Link>
        {!sm && <Rating value={p.rating} count={p.reviews} />}
        <div className="mt-auto pt-0.5"><Price price={p.price} mrp={p.mrp} size="sm" /></div>
        {!sm && (
          <button onClick={add} disabled={!p.inStock} className={`mt-1.5 btn btn-xs w-full ${added ? "bg-success text-white" : "btn-dark"}`}>
            {added ? <><Check size={13} /> Added</> : p.inStock ? <><ShoppingBag size={13} /> Add to bag</> : "Out of stock"}
          </button>
        )}
      </div>
    </div>
  );
}

export function ProductGrid({ products, loading, count = 12, className = "" }) {
  if (loading) {
    return (
      <div className={`product-grid ${className}`}>
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="rounded-xl overflow-hidden ring-1 ring-line">
            <div className="aspect-[4/5] skeleton" />
            <div className="p-2.5 space-y-2"><div className="h-3 skeleton rounded" /><div className="h-3 w-2/3 skeleton rounded" /><div className="h-7 skeleton rounded-full mt-2" /></div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className={`product-grid ${className}`}>
      {products.map((p, i) => <div key={p.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}><ProductCard product={p} /></div>)}
    </div>
  );
}

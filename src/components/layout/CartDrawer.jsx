import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { X, ShoppingBag, Trash2, Truck } from "lucide-react";
import { useCart } from "../../context/CartContext";
import { useStore } from "../../context/StoreContext";
import { img } from "../../lib/api";
import { inr } from "../../lib/format";
import { QtyStepper } from "../ui";

export default function CartDrawer() {
  const { cart, drawerOpen, setDrawerOpen, updateQty, removeFromCart, cartSubtotal, cartCount } = useCart();
  const { settings } = useStore();
  const nav = useNavigate();
  const threshold = Number(settings.free_shipping_threshold) || 0;
  const remaining = Math.max(0, threshold - cartSubtotal);
  const pct = threshold ? Math.min(100, (cartSubtotal / threshold) * 100) : 100;

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = drawerOpen ? "hidden" : "";
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, setDrawerOpen]);

  if (!drawerOpen) return null;
  const go = (to) => { setDrawerOpen(false); nav(to); };

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Shopping cart">
      <div className="absolute inset-0 bg-plum-dark/50" onClick={() => setDrawerOpen(false)} />
      <aside className="absolute right-0 top-0 h-full w-full sm:w-[420px] bg-white flex flex-col shadow-2xl animate-slide-in">
        <div className="flex items-center justify-between px-5 h-16 border-b border-line">
          <h2 className="font-serif text-2xl font-bold text-plum">Your Bag <span className="text-base font-sans font-normal text-muted">({cartCount})</span></h2>
          <button onClick={() => setDrawerOpen(false)} className="p-2 text-plum" aria-label="Close cart"><X size={22} /></button>
        </div>

        {cart.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
            <div className="w-20 h-20 rounded-full bg-lavender grid place-items-center text-plum mb-4"><ShoppingBag size={32} strokeWidth={1.5} /></div>
            <p className="font-serif text-2xl font-bold text-plum">Your bag is empty</p>
            <p className="text-muted text-sm mt-1">Let's find something pretty for you.</p>
            <button onClick={() => go("/shop")} className="btn btn-primary mt-6">Start shopping</button>
          </div>
        ) : (
          <>
            {threshold > 0 && (
              <div className="px-5 py-3 bg-blush">
                <p className="text-xs text-ink flex items-center gap-2">
                  <Truck size={15} className="text-berry" />
                  {remaining > 0 ? <>Add <b>{inr(remaining)}</b> more for <b>FREE shipping</b></> : <b className="text-success">Yay! You've unlocked FREE shipping</b>}
                </p>
                <div className="h-1.5 rounded-full bg-white mt-2 overflow-hidden"><div className="h-full bg-berry rounded-full transition-all" style={{ width: `${pct}%` }} /></div>
              </div>
            )}
            <ul className="flex-1 overflow-y-auto divide-y divide-line px-5">
              {cart.map(i => (
                <li key={i.id} className="flex gap-3 py-4">
                  <Link to={`/product/${i.slug}`} onClick={() => setDrawerOpen(false)} className="shrink-0">
                    <img src={img(i.image)} alt={i.name} className="w-20 h-24 rounded-xl object-cover bg-blush" />
                  </Link>
                  <div className="flex-1 min-w-0 flex flex-col">
                    <div className="flex justify-between gap-2">
                      <Link to={`/product/${i.slug}`} onClick={() => setDrawerOpen(false)} className="text-sm font-medium leading-snug line-clamp-2 hover:text-berry">{i.name}</Link>
                      <button onClick={() => removeFromCart(i.id)} className="text-muted hover:text-berry p-1 -mt-1" aria-label={`Remove ${i.name}`}><Trash2 size={16} /></button>
                    </div>
                    <div className="text-sm mt-1"><b>{inr(i.price)}</b> {i.mrp > i.price && <span className="text-xs text-muted line-through ml-1">{inr(i.mrp)}</span>}</div>
                    <div className="mt-auto pt-2"><QtyStepper small value={i.qty} max={Math.min(i.stock ?? 20, 20)} onChange={(q) => updateQty(i.id, q)} /></div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="border-t border-line p-5 space-y-3 bg-white">
              <div className="flex justify-between text-base"><span className="text-muted">Subtotal</span><b>{inr(cartSubtotal)}</b></div>
              <p className="text-xs text-muted">Shipping & discounts are calculated at checkout.</p>
              <button onClick={() => go("/checkout")} className="btn btn-primary w-full py-3.5">Checkout securely</button>
              <button onClick={() => go("/cart")} className="btn btn-ghost w-full">View bag</button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

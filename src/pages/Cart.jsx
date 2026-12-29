import { Link } from "react-router-dom";
import { ShoppingBag, Trash2, Heart, Truck, ShieldCheck } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useStore } from "../context/StoreContext";
import { useAuth } from "../context/AuthContext";
import { useTitle } from "../lib/hooks";
import { img } from "../lib/api";
import { inr } from "../lib/format";
import { QtyStepper, EmptyState } from "../components/ui";

export default function Cart() {
  useTitle("Your Bag");
  const { cart, updateQty, removeFromCart, cartSubtotal, toggleWishlist, isWishlisted } = useCart();
  const { settings: s } = useStore();
  const { user } = useAuth();
  if (!cart.length) return <EmptyState icon={ShoppingBag} title="Your bag is empty" text="Looks like you haven't added anything yet." cta="Start shopping" />;

  const mrpTotal = cart.reduce((a, i) => a + (i.mrp || i.price) * i.qty, 0);
  const threshold = Number(s.free_shipping_threshold) || 0;
  const ship = cartSubtotal >= threshold ? 0 : Number(s.shipping_fee) || 0;

  return (
    <div className="container-x max-w-6xl py-10 page-enter">
      <h1 className="font-serif text-4xl font-bold text-plum mb-8">Your Bag</h1>
      <div className="grid lg:grid-cols-[1fr_380px] gap-8">
        <ul className="space-y-4">
          {cart.map(i => (
            <li key={i.id} className="flex gap-4 p-4 rounded-2xl ring-1 ring-line bg-white">
              <Link to={`/product/${i.slug}`}><img src={img(i.image)} alt={i.name} className="w-24 h-28 sm:w-28 sm:h-32 rounded-xl object-cover bg-blush" /></Link>
              <div className="flex-1 min-w-0 flex flex-col">
                <Link to={`/product/${i.slug}`} className="font-medium hover:text-berry line-clamp-2">{i.name}</Link>
                <div className="mt-1 text-sm"><b>{inr(i.price)}</b>{i.mrp > i.price && <span className="text-muted line-through ml-2 text-xs">{inr(i.mrp)}</span>}</div>
                <div className="mt-auto pt-3 flex flex-wrap items-center gap-3">
                  <QtyStepper small value={i.qty} max={Math.min(i.stock ?? 20, 20)} onChange={(q) => updateQty(i.id, q)} />
                  {!isWishlisted(i.id) && <button onClick={() => { toggleWishlist(i); removeFromCart(i.id); }} className="text-xs text-muted hover:text-berry flex items-center gap-1"><Heart size={14} /> Move to wishlist</button>}
                  <button onClick={() => removeFromCart(i.id)} className="text-xs text-muted hover:text-berry flex items-center gap-1 ml-auto"><Trash2 size={14} /> Remove</button>
                </div>
              </div>
              <div className="block max-sm:hidden! font-semibold">{inr(i.price * i.qty)}</div>
            </li>
          ))}
        </ul>
        <aside className="rounded-2xl ring-1 ring-line bg-white p-6 h-fit lg:sticky lg:top-28">
          <h2 className="font-serif text-2xl font-bold text-plum mb-4">Order Summary</h2>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Total MRP</dt><dd>{inr(mrpTotal)}</dd></div>
            {mrpTotal > cartSubtotal && <div className="flex justify-between"><dt className="text-muted">Discount on MRP</dt><dd className="text-success">− {inr(mrpTotal - cartSubtotal)}</dd></div>}
            <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd>{ship ? inr(ship) : <span className="text-success font-medium">FREE</span>}</dd></div>
            <div className="flex justify-between text-base font-semibold border-t border-line pt-3 mt-3"><dt>Estimated total</dt><dd>{inr(cartSubtotal + ship)}</dd></div>
          </dl>
          {ship > 0 && <p className="mt-3 text-xs text-berry flex gap-1.5"><Truck size={14} /> Add {inr(threshold - cartSubtotal)} more for free shipping</p>}
          <p className="mt-3 text-xs text-muted">Have a coupon? Apply it on the next step.</p>
          <Link to="/checkout" className="btn btn-primary w-full mt-5 py-3.5">{user ? "Proceed to checkout" : "Log in & checkout"}</Link>
          {!user && <p className="mt-2 text-xs text-muted text-center">You'll log in with a one-time code — your bag stays saved.</p>}
          <p className="mt-4 text-xs text-muted flex items-center justify-center gap-1.5"><ShieldCheck size={14} className="text-success" /> 100% secure payments · COD available</p>
        </aside>
      </div>
    </div>
  );
}

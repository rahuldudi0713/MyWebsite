import { Heart } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { useApi, useTitle } from "../lib/hooks";
import { ProductGrid } from "../components/ProductCard";
import { EmptyState } from "../components/ui";
import { Link } from "react-router-dom";

export default function Wishlist() {
  useTitle("Wishlist");
  const { wishlist, ready } = useCart();
  const { user } = useAuth();
  const ids = wishlist.map(w => w.id).join(",");
  // Fresh prices & stock for the products saved in THIS account's (or this guest's) wishlist
  const { data, loading } = useApi(ids ? `/products?ids=${ids}&limit=200` : null);
  if (ready && !wishlist.length) return <EmptyState icon={Heart} title="Your wishlist is empty" text="Tap the heart on anything you love to save it here." cta="Discover products" />;
  const list = (data || []).filter(p => wishlist.some(w => w.id === p.id));
  return (
    <div className="container-x py-10 page-enter">
      <h1 className="font-serif text-4xl font-bold text-plum mb-2">Your Wishlist</h1>
      <p className="text-muted mb-6">{wishlist.length} saved item{wishlist.length === 1 ? "" : "s"}{!user && <> · <Link to="/account?next=/wishlist" className="text-berry underline">Log in</Link> to keep it on all your devices</>}</p>
      <ProductGrid products={list} loading={loading || !ready} count={Math.min(wishlist.length || 6, 12)} />
    </div>
  );
}

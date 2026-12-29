import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Search, Heart, ShoppingBag, User, Menu, X, ChevronDown, Truck } from "lucide-react";
import { useCart } from "../../context/CartContext";
import { useStore } from "../../context/StoreContext";
import { useAuth } from "../../context/AuthContext";
import { img } from "../../lib/api";

export function AnnouncementBar() {
  const { settings, campaign, isPreview, setPreview } = useStore();
  const text = campaign?.announcement || settings.announcement;
  if (isPreview) return (
    <div className="bg-amber-400 text-amber-950 text-xs font-semibold py-2 text-center">
      Previewing campaign “{campaign?.name}” — only you can see this. <button onClick={() => setPreview(null)} className="underline ml-2">Exit preview</button>
    </div>
  );
  if (!text) return null;
  const parts = text.split("•").map(s => s.trim()).filter(Boolean);
  return (
    <div className="bg-plum text-white text-[12px] sm:text-[13px] overflow-hidden">
      <div className="flex max-md:hidden! container-x justify-center gap-8 py-2 tracking-wide">
        {parts.map((p, i) => <span key={i} className="flex items-center gap-8">{i > 0 && <span className="text-gold">✦</span>}{p}</span>)}
      </div>
      <div className="md:hidden! py-2 whitespace-nowrap">
        <div className="flex w-max animate-marquee gap-10 px-5">
          {[...parts, ...parts, ...parts, ...parts].map((p, i) => <span key={i}>{p} <span className="text-gold ml-8">✦</span></span>)}
        </div>
      </div>
    </div>
  );
}

function SearchBox({ onDone, autoFocus }) {
  const [q, setQ] = useState("");
  const nav = useNavigate();
  const submit = (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    nav(`/shop?q=${encodeURIComponent(q.trim())}`);
    setQ("");
    onDone?.();
  };
  return (
    <form onSubmit={submit} className="relative w-full" role="search">
      <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
      <input autoFocus={autoFocus} value={q} onChange={e => setQ(e.target.value)} placeholder="Search earrings, bangles, gifts…" className="w-full rounded-full bg-blush border border-line pl-10 pr-4 py-2.5 text-sm outline-none focus:border-berry focus:bg-white transition" aria-label="Search products" />
    </form>
  );
}

export default function Header() {
  const { cartCount, wishlist, setDrawerOpen } = useCart();
  const { categories, settings } = useStore();
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const loc = useLocation();
  const catRef = useRef(null);

  useEffect(() => { setMenuOpen(false); setSearchOpen(false); setCatOpen(false); }, [loc.pathname, loc.search]);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => { document.body.style.overflow = menuOpen ? "hidden" : ""; }, [menuOpen]);

  const menuCats = categories.filter(c => c.showInMenu);
  const link = ({ isActive }) => `relative py-2 text-[14px] font-medium tracking-wide transition-colors after:absolute after:left-0 after:-bottom-0.5 after:h-0.5 after:bg-berry after:transition-all after:duration-300 ${isActive ? "text-berry after:w-full" : "text-ink hover:text-berry after:w-0 hover:after:w-full"}`;

  return (
    <header className={`sticky top-0 z-50 bg-white/95 backdrop-blur transition-shadow ${scrolled ? "shadow-[0_6px_24px_-14px_rgba(74,29,79,.35)]" : "border-b border-line"}`}>
      <div className="container-x flex items-center gap-3 h-16 md:h-20">
        <button className="lg:hidden! -ml-2 p-2 text-plum" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={24} /></button>

        <Link to="/" className="shrink-0 flex items-center" aria-label="Berry Blush home">
          <img src="/images/brand/logo-wide.webp" alt="Berry Blush" className="h-10 md:h-14 w-auto" width="160" height="56" />
        </Link>

        <nav className="flex max-lg:hidden! items-center gap-7 ml-10" aria-label="Main">
          <NavLink to="/shop" end className={link}>Shop All</NavLink>
          <div ref={catRef} className="relative" onMouseEnter={() => setCatOpen(true)} onMouseLeave={() => setCatOpen(false)}>
            <button className="flex items-center gap-1 py-2 text-[14px] font-medium tracking-wide text-ink hover:text-berry" onClick={() => setCatOpen(o => !o)} aria-expanded={catOpen}>
              Categories <ChevronDown size={15} className={`transition ${catOpen ? "rotate-180" : ""}`} />
            </button>
            {catOpen && (
              <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 w-[560px]">
                <div className="bg-white rounded-2xl shadow-lift ring-1 ring-line p-4 grid grid-cols-3 gap-2 animate-fade-up">
                  {menuCats.map(c => (
                    <Link key={c.id} to={`/category/${c.slug}`} className="flex items-center gap-3 p-2 rounded-xl hover:bg-blush group">
                      <img src={img(c.image)} alt="" className="w-11 h-11 rounded-full object-cover ring-2 ring-lavender group-hover:ring-berry-light" />
                      <span className="text-sm font-medium text-ink group-hover:text-berry">{c.name}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
          <NavLink to="/category/new-arrivals" className={link}>New Arrivals</NavLink>
          <NavLink to="/gifts" className={link}>Gifts & Combos</NavLink>
          <NavLink to="/about" className={link}>Our Story</NavLink>
        </nav>

        <div className="block max-md:hidden! flex-1 max-w-xs ml-auto"><SearchBox /></div>

        <div className="flex items-center gap-0.5 sm:gap-1 ml-auto md:ml-3">
          <button className="md:hidden! p-2.5 text-plum" onClick={() => setSearchOpen(s => !s)} aria-label="Search"><Search size={21} /></button>
          <Link to="/account" className="grid max-sm:hidden! p-2.5 text-plum hover:text-berry place-items-center" aria-label={user ? "My account" : "Log in"} title={user ? `Hi, ${user.name.split(" ")[0]}` : "Log in"}><User size={21} /></Link>
          <Link to="/wishlist" className="relative p-2.5 text-plum hover:text-berry" aria-label="Wishlist">
            <Heart size={21} />
            {wishlist.length > 0 && <span key={wishlist.length} className="animate-pop absolute top-1 right-0.5 min-w-4 h-4 px-1 rounded-full bg-berry text-white text-[10px] font-bold grid place-items-center">{wishlist.length}</span>}
          </Link>
          <button onClick={() => setDrawerOpen(true)} className="relative p-2.5 text-plum hover:text-berry" aria-label="Open cart">
            <ShoppingBag size={21} />
            {cartCount > 0 && <span key={cartCount} className="animate-pop absolute top-1 right-0.5 min-w-4 h-4 px-1 rounded-full bg-berry text-white text-[10px] font-bold grid place-items-center">{cartCount > 99 ? "99+" : cartCount}</span>}
          </button>
        </div>
      </div>

      {searchOpen && <div className="md:hidden! container-x pb-3 animate-fade-up"><SearchBox autoFocus onDone={() => setSearchOpen(false)} /></div>}

      {/* Mobile drawer */}
      {menuOpen && createPortal(
        <div className="lg:hidden! fixed inset-0 z-[60]">
          <div className="absolute inset-0 bg-plum-dark/50" onClick={() => setMenuOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-[86%] max-w-sm bg-white flex flex-col shadow-2xl" style={{ animation: "fade-up .25s ease both" }}>
            <div className="flex items-center justify-between px-5 h-16 border-b border-line">
              <img src="/images/brand/logo-wide.webp" alt="Berry Blush" className="h-10" />
              <button onClick={() => setMenuOpen(false)} className="p-2 text-plum" aria-label="Close menu"><X size={22} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <nav className="flex flex-col">
                {[["/shop", "Shop All"], ["/category/new-arrivals", "New Arrivals"], ["/gifts", "Gifts & Combos"]].map(([to, l]) => (
                  <Link key={to} to={to} className="py-3 text-[15px] font-medium border-b border-line">{l}</Link>
                ))}
              </nav>
              <p className="eyebrow mt-6 mb-3">Shop by category</p>
              <div className="grid grid-cols-3 gap-3">
                {menuCats.map(c => (
                  <Link key={c.id} to={`/category/${c.slug}`} className="flex flex-col items-center gap-1.5 text-center">
                    <img src={img(c.image)} alt="" className="w-16 h-16 rounded-full object-cover ring-2 ring-lavender" />
                    <span className="text-[12px] font-medium leading-tight">{c.name}</span>
                  </Link>
                ))}
              </div>
              <nav className="flex flex-col mt-6">
                {[["/account", user ? "My Account" : "Log in / Sign up"], ["/account?tab=rewards", "BerryClub rewards"], ["/track-order", "Track Order"], ["/about", "Our Story"], ["/contact", "Contact Us"], ["/faq", "FAQs"]].map(([to, l]) => (
                  <Link key={to} to={to} className="py-3 text-[15px] border-b border-line">{l}</Link>
                ))}
              </nav>
            </div>
            <div className="p-5 bg-blush text-xs text-muted flex items-center gap-2"><Truck size={16} className="text-berry" /> Free shipping on orders above ₹{settings.free_shipping_threshold}</div>
          </aside>
        </div>,
        document.body
      )}
    </header>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay, Pagination } from "swiper/modules";
import "swiper/css";
import "swiper/css/pagination";
import { Truck, RotateCcw, ShieldCheck, HandCoins, ArrowRight, Instagram, Gift, ChevronLeft, ChevronRight, Play, Sparkles, Crown, Stamp, Ticket, PackageCheck, ExternalLink, Store, ShoppingCart, Package, Pause } from "lucide-react";
import { useStore } from "../../context/StoreContext";
import { useAuth } from "../../context/AuthContext";
import { img } from "../../lib/api";
import { inr } from "../../lib/format";
import { prefersReducedMotion, useApi } from "../../lib/hooks";
import ProductCard from "../ProductCard";
import { SectionHeading, Reveal } from "../ui";

export function Hero() {
  const { campaign } = useStore();
  if (campaign?.bannerDesktop) return <CampaignHero c={campaign} />;
  return (
    <section className="relative overflow-hidden bg-ivory">
      <div className="relative min-h-[500px] md:min-h-0 md:aspect-[2.83/1] md:max-h-[720px] w-full">
        <picture>
          <source media="(max-width: 767px)" srcSet="/images/banners/banner4-m.webp" />
          <source media="(max-width: 1200px)" srcSet="/images/banners/banner8-m.webp" />
          <img src="/images/banners/banner8.webp" alt="" className="absolute inset-0 w-full h-full object-cover object-center" fetchpriority="high" />
        </picture>
        <div className="md:hidden! absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,.78)_0%,rgba(255,255,255,.35)_55%,transparent_80%)]" aria-hidden />
        <div className="absolute inset-0 flex items-center justify-center px-6 md:px-0">
          <div className="text-center md:absolute md:left-[55.5%] md:-translate-x-1/2 md:w-[34%] md:top-1/2 md:-translate-y-1/2 md:px-4 md:py-6 md:rounded-[2rem] md:bg-[radial-gradient(ellipse_at_center,rgba(253,249,243,.92)_45%,rgba(253,249,243,0)_75%)]">
            <p className="eyebrow animate-fade-up" style={{ fontSize: "clamp(.62rem, .8vw, .78rem)" }}>New season · New sparkle</p>
            <h1 className="mt-2 animate-fade-up" style={{ animationDelay: ".05s" }}>
              <span className="block font-script text-berry leading-[1.05] whitespace-nowrap" style={{ fontSize: "clamp(3.6rem, 5.4vw, 6.2rem)" }}>Cute & Trendy</span>
              <span className="block font-serif font-bold text-plum" style={{ fontSize: "clamp(1.7rem, 2.35vw, 2.9rem)" }}>Accessories for Everyone</span>
            </h1>
            <p className="mt-3 text-ink/75 animate-fade-up mx-auto max-w-sm" style={{ animationDelay: ".1s", fontSize: "clamp(.85rem, 1vw, 1rem)" }}>
              Earrings, bangles, necklaces & more — high-end trends at everyday prices.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3 animate-fade-up" style={{ animationDelay: ".15s" }}>
              <Link to="/shop" className="btn btn-primary px-7 py-3.5">Shop now <ArrowRight size={17} /></Link>
              <Link to="/gifts" className="btn bg-white text-plum hover:bg-lavender px-7 py-3.5 shadow-card"><Gift size={17} /> Gift combos</Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function CampaignHero({ c }) {
  const inner = (
    <div className="relative w-full aspect-[4/5] sm:aspect-[2.4/1] md:aspect-[2.83/1] max-h-[720px] overflow-hidden">
      <picture>
        {c.bannerMobile && <source media="(max-width: 767px)" srcSet={img(c.bannerMobile)} />}
        <img src={img(c.bannerDesktop)} alt={c.name} className="absolute inset-0 w-full h-full object-cover" fetchpriority="high" />
      </picture>
      {(c.tagline || c.ctaText) && (
        <div className="absolute inset-x-0 bottom-0 p-5 sm:p-10 bg-gradient-to-t from-black/55 via-black/15 to-transparent text-white">
          <p className="eyebrow !text-white/90 animate-fade-up">{c.name}</p>
          {c.tagline && <p className="font-serif text-3xl sm:text-5xl font-bold mt-1 max-w-2xl animate-fade-up" style={{ animationDelay: ".05s" }}>{c.tagline}</p>}
          <div className="flex flex-wrap items-center gap-3 mt-4 animate-fade-up" style={{ animationDelay: ".1s" }}>
            {c.ctaText && <span className="btn btn-primary">{c.ctaText} <ArrowRight size={16} /></span>}
            {c.couponCode && <span className="rounded-full bg-white/15 backdrop-blur px-4 py-2 text-sm font-semibold ring-1 ring-white/40">Use code <b className="font-mono">{c.couponCode}</b></span>}
          </div>
        </div>
      )}
    </div>
  );
  return <section className="bg-blush">{c.ctaLink ? <Link to={c.ctaLink.startsWith("/") ? c.ctaLink : "/shop"} aria-label={c.name}>{inner}</Link> : inner}</section>;
}

export function TrustStrip() {
  const { settings: s } = useStore();
  const items = [
    { icon: Truck, t: "Free Shipping", d: `On orders above ₹${s.free_shipping_threshold}` },
    { icon: HandCoins, t: "Cash on Delivery", d: "Pay when it arrives" },
    { icon: RotateCcw, t: `${s.return_window_days}-Day Returns`, d: "Easy, no-fuss returns" },
    { icon: ShieldCheck, t: "Secure Payments", d: "UPI, cards & netbanking" },
  ];
  return (
    <section className="border-b border-line bg-white">
      <Reveal stagger className="container-x grid grid-cols-2 lg:grid-cols-4 gap-y-5 py-6">
        {items.map(({ icon: Icon, t, d }) => (
          <div key={t} className="flex items-center gap-3 lg:justify-center">
            <div className="w-11 h-11 rounded-full bg-blush grid place-items-center text-berry shrink-0"><Icon size={20} strokeWidth={1.7} /></div>
            <div><p className="text-sm font-semibold text-ink leading-tight">{t}</p><p className="text-xs text-muted">{d}</p></div>
          </div>
        ))}
      </Reveal>
    </section>
  );
}

export function CategoryRow() {
  const { categories } = useStore();
  const cats = categories.filter(c => c.showInMenu);
  if (!cats.length) return null;
  return (
    <section className="container-x py-12 sm:py-14">
      <SectionHeading center eyebrow="Find your favourites" title="Shop by Category" />
      <Reveal stagger className="flex sm:justify-center gap-5 sm:gap-8 overflow-x-auto scrollbar-hide pb-2 -mx-4 px-4 snap-x">
        {cats.map(c => (
          <Link key={c.id} to={c.slug === "gift-combos" ? "/gifts" : `/category/${c.slug}`} className="group flex flex-col items-center gap-3 shrink-0 snap-start relative">
            <div className={`relative w-24 h-24 sm:w-28 sm:h-28 lg:w-32 lg:h-32 rounded-full p-1 bg-gradient-to-br from-berry-light via-white to-gold/50 shadow-card group-hover:shadow-lift transition group-hover:-translate-y-1 duration-300 ${c.highlight ? "card-highlight !p-[3px] from-gold via-[#f3dca6] to-gold" : ""}`}>
              <div className="w-full h-full rounded-full overflow-hidden bg-blush relative">
                <img src={img(c.image)} alt={c.name} loading="lazy" className="absolute inset-0 w-full h-full object-cover transition duration-500 group-hover:opacity-0 group-hover:scale-110" />
                <img src={img(c.hoverImage)} alt="" aria-hidden loading="lazy" className="absolute inset-0 w-full h-full object-cover opacity-0 scale-110 transition duration-500 group-hover:opacity-100 group-hover:scale-100" />
              </div>
              {c.highlight && <span className="badge-shimmer absolute -top-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider shadow">{c.highlightBadge}</span>}
            </div>
            <span className="font-medium text-sm sm:text-[15px] text-ink group-hover:text-berry transition">{c.name}</span>
          </Link>
        ))}
      </Reveal>
    </section>
  );
}

export function ProductRail({ eyebrow, title, subtitle, products, loading, to, bg = "", small = false }) {
  const ref = useRef(null);
  const scroll = (d) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: "smooth" });
  if (!loading && !products?.length) return null;
  const item = small ? "rail-item-sm" : "rail-item";
  return (
    <section className={bg}>
      <Reveal className="container-x py-12 sm:py-14">
        <SectionHeading eyebrow={eyebrow} title={title} subtitle={subtitle}
          action={
            <div className="flex items-center gap-2">
              <button onClick={() => scroll(-1)} className="grid max-sm:hidden! w-10 h-10 rounded-full ring-1 ring-line bg-white place-items-center text-plum hover:bg-plum hover:text-white transition" aria-label="Scroll left"><ChevronLeft size={18} /></button>
              <button onClick={() => scroll(1)} className="grid max-sm:hidden! w-10 h-10 rounded-full ring-1 ring-line bg-white place-items-center text-plum hover:bg-plum hover:text-white transition" aria-label="Scroll right"><ChevronRight size={18} /></button>
              {to && <Link to={to} className="btn btn-outline btn-sm ml-1">View all</Link>}
            </div>
          } />
        <div ref={ref} className="flex gap-4 overflow-x-auto scrollbar-hide snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0 pb-2">
          {loading
            ? Array.from({ length: 6 }).map((_, i) => <div key={i} className={`${item} rounded-xl ring-1 ring-line overflow-hidden`}><div className="aspect-[4/5] skeleton" /><div className="p-3 space-y-2"><div className="h-3 skeleton rounded" /><div className="h-7 skeleton rounded-full" /></div></div>)
            : products.map(p => <div key={p.id} className={`${item} snap-start`}><ProductCard product={p} size={small ? "sm" : "md"} /></div>)}
        </div>
      </Reveal>
    </section>
  );
}

const ADS = [
  { src: "ad2", to: "/category/bangles", alt: "Timeless Traditions — handcrafted oxidised earrings and glass bangles" },
  { src: "ad1", to: "/category/jewelry", alt: "Radiant Petals — handcrafted lavender crystal flower earrings" },
  { src: "ad3", to: "/category/fashion", alt: "Curated Elegance — crystal bracelets and pendant necklaces" },
  { src: "ad4", to: null, alt: "Virtual Try-On — coming soon" },
];

export function AdCarousel() {
  return (
    <section className="container-x pb-4">
      <Swiper modules={[Autoplay, Pagination]} autoplay={prefersReducedMotion() ? false : { delay: 4500, disableOnInteraction: false, pauseOnMouseEnter: true }} pagination={{ clickable: true }} loop
        className="rounded-2xl sm:rounded-3xl overflow-hidden shadow-card bb-ads">
        {ADS.map(a => {
          const pic = (
            <picture>
              <source media="(max-width: 767px)" srcSet={`/images/ads/${a.src}-m.webp`} />
              <img src={`/images/ads/${a.src}.webp`} alt={a.alt} loading="lazy" className="w-full aspect-[2.37/1] object-cover transition duration-700 hover:scale-[1.02]" />
            </picture>
          );
          return <SwiperSlide key={a.src}>{a.to ? <Link to={a.to} className="block overflow-hidden">{pic}</Link> : pic}</SwiperSlide>;
        })}
      </Swiper>
      <style>{`.bb-ads .swiper-pagination-bullet-active{background:var(--color-berry)}.bb-ads .swiper-pagination{bottom:8px!important}`}</style>
    </section>
  );
}

/**
 * Ready to Gift — cards rotate right → left about once a second, in a seamless loop.
 * Pauses on hover/focus and when the tab is hidden; no auto-motion with "reduce motion" (arrows still work).
 */
export function GiftTeaser({ products }) {
  const list = (products || []).filter(p => p.inStock !== false).slice(0, 10);
  const [vis, setVis] = useState(2);
  const [idx, setIdx] = useState(0);
  const [anim, setAnim] = useState(true);
  const [paused, setPaused] = useState(false);
  const reduced = prefersReducedMotion();

  useEffect(() => {
    const calc = () => setVis(window.innerWidth >= 1280 ? 4 : window.innerWidth >= 640 ? 3 : 2);
    calc(); window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, []);

  const step = useCallback((d) => { setAnim(true); setIdx(i => i + d); }, []);
  useEffect(() => {
    if (reduced || paused || list.length <= vis) return;
    const t = setInterval(() => { if (!document.hidden) step(1); }, 1100);
    return () => clearInterval(t);
  }, [reduced, paused, list.length, vis, step]);

  // Seamless loop: after sliding onto the cloned set, jump back without animation
  const onEnd = () => {
    if (idx >= list.length) { setAnim(false); setIdx(i => i - list.length); }
    else if (idx < 0) { setAnim(false); setIdx(i => i + list.length); }
  };
  useEffect(() => { if (!anim) { const r = requestAnimationFrame(() => requestAnimationFrame(() => setAnim(true))); return () => cancelAnimationFrame(r); } }, [anim]);

  if (!list.length) return null;
  const loop = list.length > vis;
  const track = loop ? [...list.slice(-vis), ...list, ...list.slice(0, vis)] : list;
  const offset = loop ? idx + vis : 0;

  return (
    <section className="bg-ivory overflow-hidden">
      <Reveal className="container-x py-14 sm:py-20 grid lg:grid-cols-[minmax(260px,1fr)_2.4fr] gap-10 items-center">
        <div>
          <p className="eyebrow mb-3">Ready to gift</p>
          <h2 className="font-serif text-4xl sm:text-5xl font-bold text-plum leading-[1.05]">Gift boxes they'll <span className="font-script font-normal text-berry text-5xl sm:text-6xl">adore</span></h2>
          <p className="text-muted mt-4 leading-relaxed">Bridal kits, birthday sparkle boxes, festive combos and BFF packs — curated by us, wrapped with love, delivered to their door.</p>
          <div className="flex items-center gap-2 mt-7">
            <Link to="/gifts" className="btn btn-primary">Explore gift combos <ArrowRight size={17} /></Link>
            {loop && <>
              <button onClick={() => step(-1)} className="w-10 h-10 rounded-full ring-1 ring-line bg-white grid place-items-center text-plum hover:bg-plum hover:text-white transition" aria-label="Previous gift"><ChevronLeft size={18} /></button>
              <button onClick={() => step(1)} className="w-10 h-10 rounded-full ring-1 ring-line bg-white grid place-items-center text-plum hover:bg-plum hover:text-white transition" aria-label="Next gift"><ChevronRight size={18} /></button>
              {!reduced && <button onClick={() => setPaused(p => !p)} className="w-10 h-10 rounded-full ring-1 ring-line bg-white grid place-items-center text-plum hover:bg-lavender transition" aria-label={paused ? "Play carousel" : "Pause carousel"}>{paused ? <Play size={16} /> : <Pause size={16} />}</button>}
            </>}
          </div>
        </div>
        <div className="overflow-hidden -mx-2" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} aria-roledescription="carousel" aria-label="Gift combos">
          <div className="flex will-change-transform" onTransitionEnd={onEnd}
            style={{ transform: `translate3d(-${(offset * 100) / vis}%,0,0)`, transition: anim ? "transform .65s cubic-bezier(.45,.05,.25,1)" : "none" }}>
            {track.map((p, i) => (
              <div key={`${p.id}-${i}`} className="shrink-0 px-2" style={{ width: `${100 / vis}%` }}>
                <Link to={`/product/${p.slug}`} className="group relative block rounded-2xl overflow-hidden bg-white shadow-card" tabIndex={i < (loop ? vis : 0) || i >= (loop ? vis + list.length : track.length) ? -1 : 0}>
                  <div className="aspect-[3/4] overflow-hidden"><img src={img(p.image)} alt={p.name} loading="lazy" className="w-full h-full object-cover transition duration-700 group-hover:scale-105" /></div>
                  <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 bg-gradient-to-t from-plum-dark/85 via-plum-dark/40 to-transparent text-white">
                    {p.occasion && <p className="text-[10px] uppercase tracking-[.2em] text-gold">{p.occasion}</p>}
                    <p className="font-serif text-base sm:text-lg font-bold leading-tight line-clamp-2">{p.name}</p>
                    <p className="text-sm mt-0.5">{inr(p.price)} {p.mrp > p.price && <span className="line-through text-white/60 text-xs ml-1">{inr(p.mrp)}</span>}</p>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/** Join the BerryClub — benefits come from the real reward rules and welcome coupon set in admin */
export function BerryClubPromo() {
  const { settings: s, rewards: rr, welcomeCoupon: wc } = useStore();
  const { user } = useAuth();
  if (!rr?.enabled && !wc) return null;
  const voucher = rr ? (rr.voucherType === "flat" ? `₹${rr.voucherValue} OFF` : `${rr.voucherValue}% OFF`) : "";
  const benefits = [
    wc && [Ticket, `${wc.type === "flat" ? `₹${wc.value}` : `${wc.value}%`} OFF your first order`, `Code ${wc.code}${wc.max_discount ? ` · up to ₹${wc.max_discount}` : ""}${wc.min_order ? ` · min. order ₹${wc.min_order}` : ""}`],
    rr?.enabled && [Stamp, "Collect BerryClub stamps", `1 stamp for every delivered order of ₹${rr.minOrder}+`],
    rr?.enabled && [Crown, `${rr.stampsNeeded} stamps = ${voucher} voucher`, `On your next order of ₹${rr.voucherMinOrder}+`],
    [PackageCheck, "Track orders & save addresses", "Faster checkout, easy returns from your account"],
  ].filter(Boolean);
  return (
    <section className="container-x py-14 sm:py-16">
      <Reveal className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-plum-dark via-plum to-berry-dark text-white p-7 sm:p-12 shadow-lift">
        <div className="absolute -right-16 -top-16 w-72 h-72 rounded-full bg-berry/30 blur-3xl" aria-hidden />
        <div className="absolute -left-10 -bottom-20 w-72 h-72 rounded-full bg-gold/20 blur-3xl" aria-hidden />
        <div className="relative grid lg:grid-cols-[1.1fr_1fr] gap-10 items-center">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 ring-1 ring-white/20 px-3 py-1 text-xs font-semibold tracking-wider uppercase"><Sparkles size={14} className="text-gold" /> BerryClub membership · free</p>
            <h2 className="font-serif text-4xl sm:text-5xl font-bold mt-4 leading-[1.05]">Join the <span className="font-script font-normal text-gold text-5xl sm:text-6xl">BerryClub</span></h2>
            <p className="mt-4 text-lg text-white/90 max-w-lg">{s.berryclub_tagline || "Members get rewarded on every order."}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              {user
                ? <Link to="/account?tab=rewards" className="btn bg-white text-plum hover:bg-gold hover:text-plum-dark px-7 py-3.5">View my stamps <ArrowRight size={17} /></Link>
                : <Link to="/account?mode=signup" className="btn bg-white text-plum hover:bg-gold hover:text-plum-dark px-7 py-3.5 shadow-lg">Join BerryClub — it's free <ArrowRight size={17} /></Link>}
              <Link to="/faq" className="btn text-white ring-1 ring-white/40 hover:bg-white/10">How it works</Link>
            </div>
          </div>
          <ul className="grid sm:grid-cols-2 gap-3">
            {benefits.map(([Icon, t, d], i) => (
              <li key={t} className="rounded-2xl bg-white/10 backdrop-blur ring-1 ring-white/15 p-4 hover:bg-white/15 transition hover:-translate-y-0.5 duration-300">
                <div className="w-10 h-10 rounded-xl bg-gold/90 text-plum-dark grid place-items-center float-y" style={{ animationDelay: `${i * 0.4}s` }}><Icon size={20} /></div>
                <p className="font-semibold mt-3 leading-tight">{t}</p>
                <p className="text-xs text-white/75 mt-1">{d}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-[11px] text-white/60 mt-8 max-w-3xl">
          Conditions: membership requires a verified email or mobile number. {wc ? `${wc.code} is valid once per customer on the first order${wc.min_order ? ` above ₹${wc.min_order}` : ""}. ` : ""}
          {rr?.enabled ? `Stamps are added when an order worth ₹${rr.minOrder}+ (after discounts) is delivered; cancelled, failed, returned or refunded orders don't earn stamps. Vouchers are personal, single-use, valid on orders above ₹${rr.voucherMinOrder}, cannot be combined with other coupons and expire as shown in your account.` : ""}
        </p>
      </Reveal>
    </section>
  );
}

/** "We are also available on" — only platforms with a real link set in Admin → Settings are shown */
const PLATFORMS = [
  { key: "meesho", name: "Meesho", icon: Store, text: "Shop our best sellers with Meesho's easy returns & COD.", tint: "from-[#f43397]/10 to-[#f43397]/5", ring: "hover:ring-[#f43397]/50" },
  { key: "flipkart", name: "Flipkart", icon: ShoppingCart, text: "Find Berry Blush on Flipkart with fast, trusted delivery.", tint: "from-[#2874f0]/10 to-[#ffe11b]/10", ring: "hover:ring-[#2874f0]/50" },
  { key: "amazon", name: "Amazon", icon: Package, text: "Order Berry Blush on Amazon India — Prime-eligible picks.", tint: "from-[#ff9900]/12 to-[#232f3e]/5", ring: "hover:ring-[#ff9900]/60" },
  { key: "instagram", name: "Instagram", icon: Instagram, text: "New drops, styling reels & giveaways — follow along.", tint: "from-[#f58529]/10 via-[#dd2a7b]/10 to-[#8134af]/10", ring: "hover:ring-[#dd2a7b]/50" },
];

export function Marketplaces() {
  const { settings: s } = useStore();
  const items = PLATFORMS.map(p => ({ ...p, url: s[`${p.key}_url`], logo: s[`${p.key}_logo`] })).filter(p => /^https:\/\//.test(p.url || ""));
  if (!items.length) return null;
  return (
    <section className="bg-white border-y border-line">
      <div className="container-x py-12 sm:py-14">
        <SectionHeading center eyebrow="Trusted across India" title="We are also available on" subtitle="The same Berry Blush quality, wherever you love to shop." />
        <Reveal stagger className={`grid gap-4 grid-cols-2 ${items.length >= 4 ? "lg:grid-cols-4" : items.length === 3 ? "lg:grid-cols-3" : ""} max-w-6xl mx-auto`}>
          {items.map(p => (
            <a key={p.key} href={p.url} target="_blank" rel="noopener noreferrer" className={`group relative rounded-2xl bg-gradient-to-br ${p.tint} ring-1 ring-line ${p.ring} p-5 sm:p-6 flex flex-col items-center text-center transition duration-300 hover:-translate-y-1 hover:shadow-lift`}>
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white shadow-card grid place-items-center overflow-hidden transition group-hover:scale-105">
                {p.logo ? <img src={img(p.logo)} alt={`${p.name} logo`} className="w-full h-full object-contain p-2" /> : <p.icon size={30} className="text-plum" strokeWidth={1.6} />}
              </div>
              <p className="font-semibold text-ink mt-4">{p.name}</p>
              <p className="text-xs text-muted mt-1 leading-relaxed">{p.text}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-berry group-hover:gap-2 transition-all">Visit our {p.key === "instagram" ? "profile" : "store"} <ExternalLink size={13} /></span>
            </a>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

/** Video that only downloads when on screen; never autoplays with sound */
function PromoVideo({ src, poster, controls = false, className = "" }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setOn(true); if (!controls && !prefersReducedMotion()) el.play?.().catch(() => {}); } else el.pause?.();
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [controls]);
  return <video ref={ref} src={on ? img(src) : undefined} poster={poster ? img(poster) : undefined} muted loop={!controls} playsInline controls={controls} preload="none" className={`w-full h-full object-cover ${className}`} />;
}

const FALLBACK_REELS = [{ id: "v1", kind: "video", mediaUrl: "/SocialVideo/video1.mp4" }, { id: "v2", kind: "video", mediaUrl: "/SocialVideo/video2.mp4" }];

/** Styled by You — admin-managed promo videos/images (falls back to the original two reels) */
export function Reels() {
  const { settings: s } = useStore();
  const { data } = useApi("/promo");
  const items = data?.length ? data : FALLBACK_REELS;
  const [playing, setPlaying] = useState(null);
  const ref = useRef(null);
  const scroll = (d) => ref.current?.scrollBy({ left: d * 280, behavior: "smooth" });
  return (
    <section className="bg-blush">
      <Reveal className="container-x py-14 sm:py-16">
        <SectionHeading center eyebrow="@berryblush" title="Styled by You" subtitle="Real looks, product showcases & behind-the-scenes from our studio." />
        <div className="relative">
          <div ref={ref} className="flex gap-4 sm:gap-5 overflow-x-auto scrollbar-hide snap-x -mx-4 px-4 pb-2 lg:justify-center">
            {items.map(it => (
              <div key={it.id} className="w-[46%] max-w-[260px] sm:w-[230px] shrink-0 snap-start">
                <div className="relative aspect-[9/16] rounded-3xl overflow-hidden bg-plum shadow-lift ring-4 ring-white group">
                  {it.kind === "image" ? (
                    <img src={img(it.mediaUrl)} alt={it.title || "Berry Blush campaign"} loading="lazy" className="w-full h-full object-cover transition duration-700 group-hover:scale-105" />
                  ) : playing === it.id ? (
                    <PromoVideo src={it.mediaUrl} poster={it.posterUrl} controls />
                  ) : (
                    <>
                      <PromoVideo src={it.mediaUrl} poster={it.posterUrl} />
                      <button onClick={() => setPlaying(it.id)} className="absolute inset-0 grid place-items-center bg-gradient-to-t from-black/40 to-transparent" aria-label={`Play ${it.title || "video"} with controls`}>
                        <span className="w-14 h-14 rounded-full bg-white/90 grid place-items-center text-berry shadow-lg transition group-hover:scale-110"><Play size={22} className="ml-1 fill-berry" /></span>
                      </button>
                    </>
                  )}
                  {(it.title || it.tagline) && playing !== it.id && (
                    <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/70 to-transparent text-white pointer-events-none">
                      {it.title && <p className="font-semibold leading-tight">{it.title}</p>}
                      {it.tagline && <p className="text-xs text-white/80 mt-0.5 line-clamp-2">{it.tagline}</p>}
                    </div>
                  )}
                </div>
                {it.linkUrl && <Link to={it.linkUrl.startsWith("/") ? it.linkUrl : "/shop"} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-berry hover:gap-2 transition-all">Shop this look <ArrowRight size={14} /></Link>}
              </div>
            ))}
            {s.instagram_url && (
              <a href={s.instagram_url} target="_blank" rel="noopener noreferrer" className="flex max-sm:hidden! w-[230px] aspect-[9/16] shrink-0 rounded-3xl bg-gradient-to-br from-berry via-[#c13584] to-plum text-white flex-col items-center justify-center text-center p-6 shadow-lift hover:scale-[1.02] transition">
                <Instagram size={44} strokeWidth={1.5} />
                <p className="font-serif text-2xl font-bold mt-4">Follow @berryblush</p>
                <p className="text-sm text-white/80 mt-2">Tag us in your looks to get featured 💕</p>
                <span className="btn bg-white text-berry btn-sm mt-6">Follow on Instagram</span>
              </a>
            )}
          </div>
          {items.length > 3 && <>
            <button onClick={() => scroll(-1)} className="grid max-sm:hidden! absolute -left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white shadow-card place-items-center text-plum hover:bg-plum hover:text-white" aria-label="Previous"><ChevronLeft size={18} /></button>
            <button onClick={() => scroll(1)} className="grid max-sm:hidden! absolute -right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white shadow-card place-items-center text-plum hover:bg-plum hover:text-white" aria-label="Next"><ChevronRight size={18} /></button>
          </>}
        </div>
      </Reveal>
    </section>
  );
}

const STORY_IMAGES = [
  "https://i.pinimg.com/736x/cf/e1/c3/cfe1c35a5ffb379c525e5a1249fd2b49.jpg",
  "https://i.pinimg.com/1200x/ec/a8/c2/eca8c2b89457f39d917bc885be888742.jpg",
];

export function Story() {
  return (
    <section className="container-x py-16 sm:py-20">
      <Reveal className="grid md:grid-cols-2 gap-10 lg:gap-16 items-center">
        <div className="relative h-[360px] sm:h-[440px] order-2 md:order-1">
          <div className="absolute left-0 top-0 w-[62%] h-[80%] rounded-[2rem] overflow-hidden shadow-lift"><img src={STORY_IMAGES[0]} alt="Handcrafted Meenakari bangles" loading="lazy" className="w-full h-full object-cover hover:scale-105 transition duration-700" /></div>
          <div className="absolute right-0 bottom-0 w-[52%] h-[66%] rounded-[2rem] overflow-hidden shadow-lift ring-8 ring-white"><img src={STORY_IMAGES[1]} alt="Bridal accessory set" loading="lazy" className="w-full h-full object-cover hover:scale-105 transition duration-700" /></div>
          <div className="absolute left-[44%] top-[6%] bg-white rounded-2xl shadow-card px-4 py-3 text-center rotate-3 block max-sm:hidden! float-y">
            <p className="font-script text-3xl text-berry leading-none">made with love</p>
          </div>
        </div>
        <div className="order-1 md:order-2">
          <p className="eyebrow mb-3">Our story</p>
          <h2 className="font-serif text-4xl sm:text-5xl font-bold text-plum leading-[1.05]">Sparkle shouldn't come with a <span className="italic text-berry">second look</span> at the price tag</h2>
          <p className="text-muted mt-5 leading-relaxed">Berry Blush is your destination for all things sparkle and style. We believe accessories are the finishing touch to every personality — and everyone deserves to own their favourites.</p>
          <p className="text-muted mt-3 leading-relaxed">From everyday earrings to the crunchiest scrunchies and elegant anklets, we curate pieces for your daily adventures. Our promise is simple: <b className="text-plum">high-end trends, everyday prices.</b></p>
          <Link to="/about" className="btn btn-outline mt-7">Read our story <ArrowRight size={17} /></Link>
        </div>
      </Reveal>
    </section>
  );
}

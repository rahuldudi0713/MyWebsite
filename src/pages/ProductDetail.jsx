import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Heart, ShoppingBag, Zap, Truck, RotateCcw, ShieldCheck, ChevronRight, ChevronDown, Check, Gift, Share2, PackageX, Tag, Copy, Percent, Stamp, HandCoins, MessageSquareHeart, BadgeCheck, Camera, X, Sparkles } from "lucide-react";
import { useApi, useTitle } from "../lib/hooks";
import { useCart } from "../context/CartContext";
import { useStore } from "../context/StoreContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { api, img } from "../lib/api";
import { fmtDate } from "../lib/format";
import { Price, Rating, QtyStepper, PageLoader, EmptyState, Stars, Modal, ErrorBox, Spinner, Reveal } from "../components/ui";
import { ProductRail } from "../components/home/HomeSections";

function Accordion({ title, children, open: initial = false }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="border-b border-line">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between py-4 text-left font-semibold text-ink" aria-expanded={open}>
        {title}<ChevronDown size={18} className={`text-berry transition duration-300 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="pb-5 text-sm text-ink/80 leading-relaxed whitespace-pre-line animate-fade-up">{children}</div>}
    </div>
  );
}

/** Main image with hover zoom (desktop) */
function ZoomImage({ src, alt, children }) {
  const [z, setZ] = useState(null);
  return (
    <div className="relative flex-1 rounded-3xl overflow-hidden bg-blush aspect-[4/5] cursor-zoom-in"
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setZ({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }}
      onMouseLeave={() => setZ(null)}>
      <img src={img(src)} alt={alt} className="w-full h-full object-cover transition-transform duration-200" style={z ? { transform: "scale(1.9)", transformOrigin: `${z.x}% ${z.y}%` } : undefined} />
      {children}
    </div>
  );
}

const OFFER_ICON = { discount: Percent, coupon: Tag, shipping: Truck, rewards: Stamp, gift: Gift, cod: HandCoins };

function Offers({ productId }) {
  const { data } = useApi(`/products/${productId}/offers`);
  const [all, setAll] = useState(false);
  const toast = useToast();
  if (!data?.length) return null;
  const shown = all ? data : data.slice(0, 3);
  const copy = async (code) => { try { await navigator.clipboard.writeText(code); toast(`Code ${code} copied`); } catch { /* ignore */ } };
  return (
    <div className="mt-6 rounded-2xl ring-1 ring-line overflow-hidden">
      <p className="px-4 py-3 bg-blush font-semibold text-sm flex items-center gap-2"><Tag size={16} className="text-berry" /> Available offers ({data.length})</p>
      <ul className="divide-y divide-line">
        {shown.map((o, i) => {
          const Icon = OFFER_ICON[o.type] || Tag;
          return (
            <li key={i} className="px-4 py-3 flex gap-3 animate-fade-in">
              <Icon size={17} className="text-success shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-ink">{o.title}</p>
                {o.text && <p className="text-xs text-muted mt-0.5">{o.text}</p>}
                {o.terms && <p className="text-[11px] text-muted/90 mt-0.5">{o.terms}</p>}
              </div>
              {o.code && <button onClick={() => copy(o.code)} className="self-center shrink-0 inline-flex items-center gap-1 rounded-lg border border-dashed border-berry text-berry font-mono text-xs font-bold px-2 py-1 hover:bg-berry-light"><Copy size={12} />{o.code}</button>}
            </li>
          );
        })}
      </ul>
      {data.length > 3 && (
        <button onClick={() => setAll(a => !a)} className="w-full text-xs font-semibold text-berry py-2.5 bg-white hover:bg-blush border-t border-line" aria-expanded={all}>
          {all ? "Show less" : `Show ${data.length - 3} more offer${data.length - 3 > 1 ? "s" : ""}`}
        </button>
      )}
    </div>
  );
}

function ReviewForm({ product, onDone, onClose }) {
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [files, setFiles] = useState([]);
  const [anon, setAnon] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef();
  const add = (list) => {
    const ok = [...list].filter(f => /^image\/(jpeg|png|webp)$/.test(f.type) && f.size <= 5 * 1048576);
    if (ok.length < list.length) setErr("Only JPG, PNG or WEBP photos up to 5 MB each.");
    setFiles(f => [...f, ...ok].slice(0, 4));
  };
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    if (!rating) return setErr("Please choose a star rating.");
    if (comment.trim().length < 10) return setErr("Please write at least a few words (10+ characters).");
    const fd = new FormData();
    fd.append("rating", rating); fd.append("title", title); fd.append("comment", comment); fd.append("anonymous", anon ? "true" : "false");
    files.forEach(f => fd.append("images", f));
    setBusy(true);
    try { const r = await api(`/account/reviews/${product.id}`, { method: "POST", body: fd }); onDone(r.message); }
    catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  return (
    <Modal title="Your Thoughts" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-3"><img src={img(product.image)} alt="" className="w-14 h-16 rounded-lg object-cover" /><p className="text-sm font-medium">{product.name}</p></div>
        <div><p className="label">Your rating</p><Stars value={rating} onChange={setRating} size={30} /></div>
        <div><label className="label" htmlFor="rt">Headline (optional)</label><input id="rt" className="input" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} placeholder="Loved the finish!" /></div>
        <div><label className="label" htmlFor="rc">Your review</label><textarea id="rc" rows={4} className="input resize-none" maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} placeholder="How did it look, feel and fit? Would you recommend it?" /></div>
        <div>
          <p className="label">Photos (optional, up to 4)</p>
          <div className="flex flex-wrap gap-2">
            {files.map((f, i) => (
              <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden ring-1 ring-line">
                <img src={URL.createObjectURL(f)} alt="" className="w-full h-full object-cover" />
                <button type="button" onClick={() => setFiles(x => x.filter((_, j) => j !== i))} className="absolute top-0.5 right-0.5 bg-white rounded-full p-0.5" aria-label="Remove photo"><X size={12} /></button>
              </div>
            ))}
            {files.length < 4 && <button type="button" onClick={() => ref.current?.click()} className="w-16 h-16 rounded-lg border-2 border-dashed border-lavender-dark text-muted hover:text-berry hover:border-berry grid place-items-center" aria-label="Add photos"><Camera size={20} /></button>}
            <input ref={ref} type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={e => { add(e.target.files); e.target.value = ""; }} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry w-4 h-4" checked={anon} onChange={e => setAnon(e.target.checked)} /> Post without my name</label>
        <ErrorBox>{err}</ErrorBox>
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? <Spinner size={16} /> : "Submit review"}</button>
        <p className="text-[11px] text-muted text-center">Reviews are checked before they appear. Please don't include personal details.</p>
      </form>
    </Modal>
  );
}

function Reviews({ product }) {
  const [sort, setSort] = useState("newest");
  const { data, reload } = useApi(`/products/${product.id}/reviews?sort=${sort}`);
  const { user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState(null);
  const s = data?.summary || product.reviewSummary || { average: 0, total: 0, distribution: {} };
  const start = () => user ? setOpen(true) : nav(`/account?next=${encodeURIComponent(loc.pathname + "#reviews")}`);
  return (
    <Reveal as="section" id="reviews" className="container-x py-12 border-t border-line scroll-mt-28">
      <div className="grid lg:grid-cols-[300px_1fr] gap-10">
        <div>
          <h2 className="font-serif text-3xl font-bold text-plum">Customer reviews</h2>
          {s.total ? (
            <div className="mt-4">
              <div className="flex items-end gap-3"><span className="text-5xl font-bold text-ink">{s.average.toFixed(1)}</span><div className="pb-1"><Stars value={s.average} /><p className="text-xs text-muted mt-0.5">{s.total} review{s.total > 1 ? "s" : ""}</p></div></div>
              <div className="mt-4 space-y-1.5">
                {[5, 4, 3, 2, 1].map(n => (
                  <div key={n} className="flex items-center gap-2 text-xs"><span className="w-3">{n}</span><div className="flex-1 h-2 rounded-full bg-lavender overflow-hidden"><div className="h-full bg-amber-400 rounded-full" style={{ width: `${s.total ? ((s.distribution[n] || 0) / s.total) * 100 : 0}%` }} /></div><span className="w-6 text-right text-muted">{s.distribution[n] || 0}</span></div>
                ))}
              </div>
            </div>
          ) : <p className="text-sm text-muted mt-3">No reviews yet — be the first to share your thoughts!</p>}
          <button onClick={start} className="btn btn-primary mt-6 w-full"><MessageSquareHeart size={17} /> Your Thoughts</button>
        </div>
        <div>
          {data?.reviews?.length > 0 && (
            <div className="flex justify-end mb-4">
              <select value={sort} onChange={e => setSort(e.target.value)} className="input input-sm !w-auto" aria-label="Sort reviews">
                <option value="newest">Newest</option><option value="highest">Highest rated</option><option value="lowest">Lowest rated</option><option value="photos">With photos</option>
              </select>
            </div>
          )}
          <ul className="space-y-4">
            {(data?.reviews || []).map(r => (
              <li key={r.id} className="rounded-2xl ring-1 ring-line p-4 sm:p-5 bg-white animate-fade-in">
                <div className="flex flex-wrap items-center gap-2"><Stars value={r.rating} size={15} />{r.title && <p className="font-semibold text-sm">{r.title}</p>}</div>
                <p className="text-sm text-ink/85 mt-2 whitespace-pre-line leading-relaxed">{r.comment}</p>
                {r.images.length > 0 && <div className="flex gap-2 mt-3">{r.images.map(u => <button key={u} onClick={() => setPhoto(u)} className="w-16 h-16 rounded-lg overflow-hidden ring-1 ring-line hover:ring-berry"><img src={img(u)} alt="Customer photo" loading="lazy" className="w-full h-full object-cover" /></button>)}</div>}
                <p className="text-xs text-muted mt-3 flex flex-wrap items-center gap-2">{r.name} · {fmtDate(r.date)}{r.verified && <span className="inline-flex items-center gap-1 text-success font-semibold"><BadgeCheck size={13} /> Verified purchase</span>}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {open && <ReviewForm product={product} onClose={() => setOpen(false)} onDone={(m) => { setOpen(false); toast(m); reload(); }} />}
      {photo && <Modal title="Customer photo" onClose={() => setPhoto(null)}><img src={img(photo)} alt="" className="w-full rounded-xl" /></Modal>}
    </Reveal>
  );
}

export default function ProductDetail() {
  const { slug } = useParams();
  const { data: p, loading, error } = useApi(`/products/${slug}`);
  const { addToCart, toggleWishlist, isWishlisted } = useCart();
  const { settings: s, categories } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const [active, setActive] = useState(0);
  const [qty, setQty] = useState(1);
  useTitle(p?.name || "Product");
  useEffect(() => { setActive(0); setQty(1); window.scrollTo(0, 0); }, [slug]);

  if (loading) return <PageLoader />;
  if (error || !p) return <EmptyState icon={PackageX} title="Product not found" text="This product may have been removed or the link is incorrect." cta="Continue shopping" />;

  const cat = categories.find(c => c.slug === p.category);
  const wished = isWishlisted(p.id);
  const maxQty = Math.min(p.stock, 20);
  const images = p.images.length ? p.images : [""];

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: p.name, url });
      else { await navigator.clipboard.writeText(url); toast("Link copied!"); }
    } catch { /* cancelled */ }
  };

  return (
    <div className="page-enter">
      <div className="container-x pt-5 pb-12">
        <nav className="flex items-center gap-1 text-xs text-muted mb-5 overflow-hidden whitespace-nowrap" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-berry">Home</Link><ChevronRight size={12} />
          {cat && <><Link to={cat.slug === "gift-combos" ? "/gifts" : `/category/${cat.slug}`} className="hover:text-berry">{cat.name}</Link><ChevronRight size={12} /></>}
          <span className="text-plum truncate">{p.name}</span>
        </nav>

        <div className="grid lg:grid-cols-2 gap-8 lg:gap-14">
          <div className="flex flex-col-reverse sm:flex-row gap-3 lg:sticky lg:top-28 self-start">
            {images.length > 1 && (
              <div className="flex sm:flex-col gap-2.5 overflow-x-auto scrollbar-hide">
                {images.map((u, i) => (
                  <button key={i} onClick={() => setActive(i)} className={`shrink-0 w-16 h-20 sm:w-20 sm:h-24 rounded-xl overflow-hidden ring-2 transition ${active === i ? "ring-berry" : "ring-transparent opacity-70 hover:opacity-100"}`} aria-label={`View image ${i + 1}`}>
                    <img src={img(u)} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            <ZoomImage src={images[active]} alt={p.name}>
              <div className="absolute top-4 left-4 flex flex-col gap-1.5 pointer-events-none">
                {p.discountPercent > 0 && <span className="rounded-full bg-berry text-white text-xs font-bold px-3 py-1.5">{p.discountPercent}% OFF</span>}
                {p.highlight && <span className="badge-shimmer rounded-full text-xs font-bold px-3 py-1.5 inline-flex items-center gap-1"><Sparkles size={12} />{p.highlightBadge}</span>}
              </div>
            </ZoomImage>
          </div>

          <div>
            {(p.badge || p.isBestSeller) && <p className="eyebrow mb-2">{p.badge || "Best seller"}</p>}
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-plum leading-tight">{p.name}</h1>
            <div className="flex items-center gap-3 mt-3">
              {p.reviews > 0 ? <a href="#reviews" className="hover:opacity-80"><Rating value={p.rating} count={p.reviews} size={14} /></a> : <a href="#reviews" className="text-xs text-berry underline">Be the first to review</a>}
              <button onClick={share} className="ml-auto text-muted hover:text-berry flex items-center gap-1 text-xs"><Share2 size={15} /> Share</button>
            </div>
            <div className="mt-5"><Price price={p.price} mrp={p.mrp} size="lg" /></div>
            <p className="text-xs text-muted mt-1">Inclusive of all taxes</p>

            {p.description && <p className="mt-5 text-ink/80 leading-relaxed">{p.description}</p>}

            {p.includes?.length > 0 && (
              <div className="mt-5 rounded-2xl bg-ivory ring-1 ring-gold/30 p-4">
                <p className="text-sm font-semibold text-plum flex items-center gap-2 mb-2"><Gift size={16} className="text-gold-dark" /> What's in the box</p>
                <ul className="grid sm:grid-cols-2 gap-1.5">
                  {p.includes.map(x => <li key={x} className="text-sm flex gap-2"><Check size={15} className="text-success shrink-0 mt-0.5" />{x}</li>)}
                </ul>
              </div>
            )}

            <div className="mt-6">
              {p.inStock ? (
                <p className={`text-sm font-medium ${p.stock <= 5 ? "text-berry" : "text-success"}`}>
                  {p.stock <= 5 ? `Hurry — only ${p.stock} left!` : "In stock, ready to ship"}
                </p>
              ) : <p className="text-sm font-semibold text-rose-600">Currently out of stock</p>}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              {p.inStock && <QtyStepper value={qty} max={maxQty} onChange={(v) => setQty(Math.max(1, Math.min(v, maxQty)))} />}
              <button onClick={() => toggleWishlist(p)} className={`h-11 w-11 rounded-full ring-1 grid place-items-center transition ${wished ? "ring-berry bg-berry-light" : "ring-line hover:ring-berry"}`} aria-label={wished ? "Remove from wishlist" : "Add to wishlist"} aria-pressed={wished}>
                <Heart size={19} className={wished ? "fill-berry text-berry" : "text-plum"} />
              </button>
            </div>
            <div className="mt-4 grid sm:grid-cols-2 gap-3">
              <button disabled={!p.inStock} onClick={() => addToCart(p, qty)} className="btn btn-dark py-3.5"><ShoppingBag size={18} /> Add to bag</button>
              <button disabled={!p.inStock} onClick={() => { addToCart(p, qty, { openDrawer: false }); nav("/checkout"); }} className="btn btn-primary py-3.5"><Zap size={18} /> Buy now</button>
            </div>

            <Offers productId={p.id} />

            <div className="mt-6 grid grid-cols-3 gap-2 text-center">
              {[[Truck, `Ships in ${s.dispatch_days} days`], [RotateCcw, `${s.return_window_days}-day returns`], [ShieldCheck, "Secure checkout"]].map(([Icon, t]) => (
                <div key={t} className="rounded-xl bg-blush px-2 py-3"><Icon size={19} className="mx-auto text-berry" /><p className="text-[11px] sm:text-xs mt-1.5 text-ink/80">{t}</p></div>
              ))}
            </div>

            <div className="mt-6 border-t border-line">
              {p.details && <Accordion title="Details & care" open>{p.details}</Accordion>}
              <Accordion title="Shipping & delivery">
                {`Orders are dispatched within ${s.dispatch_days} business days and usually delivered in ${s.delivery_days} business days across India.\nFree shipping on orders above ₹${s.free_shipping_threshold}; otherwise a flat ₹${s.shipping_fee}.\nCash on Delivery available (₹${s.cod_fee} COD charge).`}
              </Accordion>
              <Accordion title="Returns & exchange">
                {`Easy returns within ${s.return_window_days} days of delivery for damaged, defective or wrong items — request it from My Account → Orders. `}
                <Link to="/returns" className="text-berry underline">Read the full policy</Link>
              </Accordion>
            </div>
          </div>
        </div>
      </div>
      <Reviews product={p} />
      {p.related?.length > 0 && <ProductRail eyebrow="You may also like" title="Similar Products" products={p.related} bg="bg-blush" small />}
    </div>
  );
}

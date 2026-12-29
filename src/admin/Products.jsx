import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, Search, Upload, X, ChevronLeft, ArrowLeft, Link2, Trash2, ExternalLink, Star } from "lucide-react";
import { api, img } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { inr } from "../lib/format";
import { Badge, PageLoader, Spinner, ErrorBox } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { useStore } from "../context/StoreContext";
import { AdminTitle, Card } from "./ui";

export function ProductsList() {
  useTitle("Products · Admin");
  const [list, setList] = useState(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [cats, setCats] = useState([]);
  const toast = useToast();
  const load = () => api(`/admin/products?category=${cat}&q=${encodeURIComponent(q)}`).then(setList);
  useEffect(() => { api("/admin/categories").then(setCats); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [q, cat]);

  const patch = async (p, body) => {
    try { const u = await api(`/admin/products/${p.id}`, { method: "PATCH", body }); setList(l => l.map(x => x.id === p.id ? u : x)); }
    catch (e) { toast(e.message, "error"); }
  };

  return (
    <div>
      <AdminTitle title="Products" subtitle={list ? `${list.length} products` : ""} action={<Link to="/admin/products/new" className="btn btn-primary btn-sm"><Plus size={16} /> Add product</Link>} />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap gap-2 p-4 border-b border-line">
          <div className="relative flex-1 min-w-[200px]"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search products or SKU" className="input !pl-9 !py-2" /></div>
          <select value={cat} onChange={e => setCat(e.target.value)} className="input !w-auto !py-2"><option value="all">All categories</option>{cats.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select>
        </div>
        {!list ? <div className="p-10 grid place-items-center"><Spinner className="text-berry" /></div> : list.length === 0 ? <p className="p-10 text-center text-muted text-sm">No products found.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead className="bg-blush/60 text-xs text-muted uppercase tracking-wide">
                <tr><th className="text-left px-4 py-3 font-semibold">Product</th><th className="text-left px-3 font-semibold">Category</th><th className="text-left px-3 font-semibold">Price</th><th className="text-left px-3 font-semibold">Stock</th><th className="text-left px-3 font-semibold">Special</th><th className="text-left px-3 font-semibold">Visible</th><th className="px-4" /></tr>
              </thead>
              <tbody>
                {list.map(p => (
                  <tr key={p.id} className={`border-t border-line ${!p.isActive ? "opacity-60" : ""}`}>
                    <td className="px-4 py-3">
                      <Link to={`/admin/products/${p.id}`} className="flex items-center gap-3 group">
                        <img src={img(p.image)} alt="" className="w-12 h-12 rounded-lg object-cover bg-blush" />
                        <div><p className="font-medium group-hover:text-berry">{p.name}</p><p className="text-xs text-muted">{p.sku || `#${p.id}`}{p.isTrending && " · Trending"}{p.isBestSeller && " · Best seller"}</p></div>
                      </Link>
                    </td>
                    <td className="px-3 text-muted">{cats.find(c => c.slug === p.category)?.name || p.category}</td>
                    <td className="px-3"><b>{inr(p.price)}</b>{p.mrp > p.price && <p className="text-xs text-muted line-through">{inr(p.mrp)}</p>}</td>
                    <td className="px-3">
                      <input type="number" min="0" defaultValue={p.stock} onBlur={(e) => Number(e.target.value) !== p.stock && patch(p, { stock: Number(e.target.value) })} className={`input !w-20 !py-1.5 ${p.stock === 0 ? "!border-rose-300 text-rose-600" : p.stock <= 5 ? "!border-amber-300" : ""}`} aria-label="Stock" />
                    </td>
                    <td className="px-3"><button onClick={() => patch(p, { highlight: !p.highlight })} className={`relative w-10 h-6 rounded-full transition ${p.highlight ? "bg-gold" : "bg-gray-300"}`} aria-label="Toggle highlight"><span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${p.highlight ? "left-5" : "left-1"}`} /></button></td>
                    <td className="px-3">
                      <button onClick={() => patch(p, { isActive: !p.isActive })} className={`relative w-10 h-6 rounded-full transition ${p.isActive ? "bg-success" : "bg-gray-300"}`} aria-label="Toggle visibility"><span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${p.isActive ? "left-5" : "left-1"}`} /></button>
                    </td>
                    <td className="px-4 text-right whitespace-nowrap">
                      <a href={`/product/${p.slug}`} target="_blank" rel="noreferrer" className="inline-grid p-2 text-muted hover:text-berry" title="View on store"><ExternalLink size={16} /></a>
                      <Link to={`/admin/products/${p.id}`} className="btn btn-sm bg-white ring-1 ring-line">Edit</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-xs text-muted mt-3">Tip: edit stock directly in the table — it saves when you click away. Products with 0 stock show as "Sold out" on the store.</p>
    </div>
  );
}

const BLANK = { name: "", category: "", price: "", mrp: "", images: [], description: "", details: "", includes: "", occasion: "", badge: "", sku: "", hsn: "", weightGrams: "", stock: 20, tags: "", isBestSeller: false, isTrending: false, highlight: false, highlightBadge: "Special Collection", isActive: true, sortOrder: 0 };
export const HIGHLIGHT_BADGES = ["Special Collection", "Featured Product", "New Arrival", "Trending", "Limited Edition", "Festive Special", "Bestseller"];

export function ProductForm() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const toast = useToast();
  const { refresh } = useStore();
  const [f, setF] = useState(isNew ? BLANK : null);
  const [cats, setCats] = useState([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const fileRef = useRef(null);
  useTitle(isNew ? "New product · Admin" : "Edit product · Admin");

  useEffect(() => {
    api("/admin/categories").then(c => { setCats(c); if (isNew) setF(x => ({ ...x, category: x.category || c[0]?.slug || "" })); });
    if (!isNew) api(`/admin/products/${id}`).then(p => {
      setF({ ...p, includes: (p.includes || []).join("\n"), tags: (p.tags || []).join(", "), hsn: p.hsn || "", weightGrams: p.weightGrams || "", highlightBadge: p.highlightBadge || "Special Collection" });
    }).catch(() => nav("/admin/products"));
  }, [id, isNew, nav]);

  if (!f) return <PageLoader />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const upload = async (files) => {
    if (!files?.length) return;
    setUploading(true);
    const fd = new FormData();
    [...files].slice(0, 8).forEach(file => fd.append("files", file));
    try { const r = await api("/admin/upload", { method: "POST", body: fd }); setF(x => ({ ...x, images: [...x.images, ...r.urls].slice(0, 8) })); }
    catch (e) { toast(e.message, "error"); }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };
  const removeImg = (i) => setF(x => ({ ...x, images: x.images.filter((_, j) => j !== i) }));
  const makeMain = (i) => setF(x => ({ ...x, images: [x.images[i], ...x.images.filter((_, j) => j !== i)] }));

  const save = async (e) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { ...f, includes: String(f.includes).split("\n"), tags: String(f.tags).split(",") };
      const p = await api(isNew ? "/admin/products" : `/admin/products/${id}`, { method: isNew ? "POST" : "PUT", body });
      toast(isNew ? "Product created" : "Product saved");
      refresh();
      if (isNew) nav(`/admin/products/${p.id}`, { replace: true }); else setF({ ...f, slug: p.slug });
    } catch (e2) { setErr(e2.message); window.scrollTo({ top: 0, behavior: "smooth" }); }
    setBusy(false);
  };
  const del = async () => {
    if (!window.confirm(`Delete "${f.name}" permanently? Past orders keep their item details.\n\nTip: switch off "Visible on store" instead to hide it temporarily.`)) return;
    await api(`/admin/products/${id}`, { method: "DELETE" });
    toast("Product deleted"); nav("/admin/products");
  };
  const off = f.mrp && f.price && Number(f.mrp) > Number(f.price) ? Math.round((1 - f.price / f.mrp) * 100) : 0;

  return (
    <form onSubmit={save}>
      <Link to="/admin/products" className="inline-flex items-center gap-1 text-sm text-muted hover:text-berry mb-3"><ChevronLeft size={16} /> All products</Link>
      <AdminTitle title={isNew ? "Add product" : f.name || "Edit product"}
        action={<div className="flex gap-2">{!isNew && <a href={`/product/${f.slug}`} target="_blank" rel="noreferrer" className="btn btn-sm bg-white ring-1 ring-line"><ExternalLink size={15} /> View</a>}<button className="btn btn-primary btn-sm" disabled={busy || uploading}>{busy ? <Spinner size={15} /> : "Save product"}</button></div>} />
      <div className="mb-4"><ErrorBox>{err}</ErrorBox></div>

      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-6">
        <div className="space-y-6">
          <Card className="p-5 space-y-4">
            <div><label className="label">Product name *</label><input className="input" required value={f.name} onChange={set("name")} placeholder="e.g. Pearl Drop Earrings" /></div>
            <div><label className="label">Short description</label><textarea rows={3} className="input resize-y" value={f.description} onChange={set("description")} placeholder="What makes it special? Shown near the price." /></div>
            <div><label className="label">Details & care (one point per line)</label><textarea rows={4} className="input resize-y" value={f.details} onChange={set("details")} placeholder={"• Material: …\n• Size: …\n• Care: …"} /></div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between mb-3"><p className="font-semibold">Images *</p><p className="text-xs text-muted">First image is the main photo. Square or 4:5 portrait works best.</p></div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {f.images.map((u, i) => (
                <div key={u + i} className="relative group aspect-[4/5] rounded-xl overflow-hidden ring-1 ring-line bg-blush">
                  <img src={img(u)} alt="" className="w-full h-full object-cover" />
                  {i === 0 && <span className="absolute top-1.5 left-1.5 text-[10px] font-bold bg-plum text-white rounded px-1.5 py-0.5">MAIN</span>}
                  <div className="absolute inset-x-0 bottom-0 flex justify-between p-1.5 opacity-100 sm:opacity-0 group-hover:opacity-100 transition">
                    {i > 0 ? <button type="button" onClick={() => makeMain(i)} className="text-[10px] bg-white rounded px-1.5 py-1 font-semibold flex items-center gap-1"><Star size={11} /> Main</button> : <span />}
                    <button type="button" onClick={() => removeImg(i)} className="bg-white rounded p-1 text-rose-600" aria-label="Remove image"><X size={14} /></button>
                  </div>
                </div>
              ))}
              {f.images.length < 8 && (
                <button type="button" onClick={() => fileRef.current?.click()} className="aspect-[4/5] rounded-xl border-2 border-dashed border-lavender-dark hover:border-berry text-muted hover:text-berry flex flex-col items-center justify-center gap-1 text-xs">
                  {uploading ? <Spinner /> : <><Upload size={22} /> Upload</>}
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e => upload(e.target.files)} />
            <div className="flex gap-2 mt-4">
              <div className="relative flex-1"><Link2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input value={urlInput} onChange={e => setUrlInput(e.target.value)} className="input !pl-9 !py-2" placeholder="…or paste an image URL" /></div>
              <button type="button" className="btn btn-sm bg-white ring-1 ring-line" onClick={() => { if (urlInput.trim()) { setF(x => ({ ...x, images: [...x.images, urlInput.trim()].slice(0, 8) })); setUrlInput(""); } }}>Add</button>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <p className="font-semibold">Gift combo extras <span className="text-xs font-normal text-muted">(optional)</span></p>
            <div><label className="label">What's included (one per line)</label><textarea rows={4} className="input" value={f.includes} onChange={set("includes")} placeholder={"Kundan Necklace\nMatching Earrings"} /></div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label">Occasion</label><input className="input" value={f.occasion} onChange={set("occasion")} placeholder="Wedding, Birthday…" /></div>
              <div><label className="label">Badge text</label><input className="input" value={f.badge} onChange={set("badge")} placeholder="New, Festive Special…" /></div>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5 space-y-4">
            <label className="flex items-center justify-between"><span className="font-semibold">Visible on store</span><input type="checkbox" checked={!!f.isActive} onChange={set("isActive")} className="accent-berry w-5 h-5" /></label>
            <div><label className="label">Category *</label><select className="input" value={f.category} onChange={set("category")} required>{cats.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></div>
          </Card>
          <Card className="p-5 space-y-4">
            <p className="font-semibold">Pricing & inventory</p>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Selling price (₹) *</label><input type="number" min="1" required className="input" value={f.price} onChange={set("price")} /></div>
              <div><label className="label">MRP (₹)</label><input type="number" min="0" className="input" value={f.mrp} onChange={set("mrp")} /></div>
            </div>
            {off > 0 && <p className="text-xs text-success -mt-2">Shows as {off}% off</p>}
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Stock qty *</label><input type="number" min="0" className="input" value={f.stock} onChange={set("stock")} /></div>
              <div><label className="label">SKU</label><input className="input" value={f.sku} onChange={set("sku")} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">HSN code (invoice)</label><input className="input" inputMode="numeric" value={f.hsn} onChange={set("hsn")} placeholder="Default from Settings" /></div>
              <div><label className="label">Packed weight (g)</label><input type="number" min="0" className="input" value={f.weightGrams} onChange={set("weightGrams")} placeholder="For Shiprocket" /></div>
            </div>
          </Card>
          <Card className={`p-5 space-y-3 ${f.highlight ? "ring-2 !ring-gold" : ""}`}>
            <label className="flex items-center justify-between gap-3"><span><span className="font-semibold">✨ Special / Highlight this item</span><br /><span className="text-xs text-muted">Adds a shimmering badge and soft glow, and features it in “Special Collection” & Shop carousels.</span></span><input type="checkbox" checked={!!f.highlight} onChange={set("highlight")} className="accent-berry w-5 h-5 shrink-0" /></label>
            {f.highlight && <div><label className="label">Badge</label><select className="input" value={f.highlightBadge} onChange={set("highlightBadge")}>{HIGHLIGHT_BADGES.map(b => <option key={b}>{b}</option>)}</select></div>}
          </Card>
          <Card className="p-5 space-y-4">
            <p className="font-semibold">Merchandising</p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.isTrending} onChange={set("isTrending")} className="accent-berry w-4 h-4" /> Show in “Trending Now” on home page</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.isBestSeller} onChange={set("isBestSeller")} className="accent-berry w-4 h-4" /> Best seller</label>
            <div><label className="label">Search tags (comma separated)</label><input className="input" value={f.tags} onChange={set("tags")} placeholder="earrings, pearl, party" /></div>
            <div><label className="label">Sort order (lower shows first)</label><input type="number" className="input" value={f.sortOrder} onChange={set("sortOrder")} /></div>
            <p className="text-[11px] text-muted -mt-1">Star ratings are calculated automatically from approved customer reviews (Admin → Reviews).</p>
          </Card>
          {!isNew && <button type="button" onClick={del} className="btn btn-sm text-rose-600 ring-1 ring-rose-200 bg-rose-50 w-full"><Trash2 size={15} /> Delete product</button>}
        </div>
      </div>
      <div className="sticky bottom-0 mt-6 -mx-4 sm:mx-0 p-4 bg-white/90 backdrop-blur border-t border-line flex justify-end gap-2 sm:rounded-2xl">
        <Link to="/admin/products" className="btn btn-sm btn-ghost"><ArrowLeft size={15} /> Cancel</Link>
        <button className="btn btn-primary btn-sm" disabled={busy || uploading}>{busy ? <Spinner size={15} /> : "Save product"}</button>
      </div>
    </form>
  );
}

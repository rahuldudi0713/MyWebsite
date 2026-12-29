import { useState } from "react";
import { Plus, Pencil, Trash2, Eye, CalendarRange, Palette, PartyPopper } from "lucide-react";
import { api, img } from "../lib/api";
import { useApi, useTitle } from "../lib/hooks";
import { Badge, PageLoader, ErrorBox, Spinner } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { useStore } from "../context/StoreContext";
import { AdminTitle, Card, Modal, MediaField, Toggle } from "./ui";

// Ready-made colour themes (admin can still change every colour)
const PRESETS = {
  "Brand default": {},
  "Diwali Dhamaka": { primary: "#c2410c", primaryDark: "#9a3412", accent: "#eab308", soft: "#fff7ed", dark: "#5b1f0a" },
  "Christmas Special": { primary: "#b91c1c", primaryDark: "#7f1d1d", accent: "#15803d", soft: "#fef2f2", dark: "#14532d" },
  "Valentine's Day": { primary: "#e11d48", primaryDark: "#9f1239", accent: "#f472b6", soft: "#fff1f2", dark: "#4c0519" },
  "New Year Sale": { primary: "#7c3aed", primaryDark: "#5b21b6", accent: "#d4af37", soft: "#f5f3ff", dark: "#1e1b4b" },
  "Raksha Bandhan": { primary: "#ea580c", primaryDark: "#c2410c", accent: "#facc15", soft: "#fffbeb", dark: "#7c2d12" },
  "Holi Offers": { primary: "#db2777", primaryDark: "#9d174d", accent: "#22c55e", soft: "#fdf2f8", dark: "#4338ca" },
};
const COLORS = [["primary", "Main colour (buttons, accents)"], ["primaryDark", "Main colour — hover"], ["accent", "Accent (badges, highlights)"], ["soft", "Soft background"], ["dark", "Headings / dark"]];
const BLANK = { name: "", tagline: "", announcement: "", bannerDesktop: "", bannerMobile: "", ctaText: "Shop the collection", ctaLink: "/shop", couponCode: "", theme: {}, featuredProductIds: [], featuredCategorySlugs: [], startsAt: "", endsAt: "", isActive: false, priority: 0 };
const nowIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace("T", " ");

function state(c) {
  const n = nowIST();
  if (!c.isActive) return ["Draft / off", "bg-gray-100 text-gray-600 ring-gray-200"];
  if (c.startsAt && c.startsAt > n) return ["Scheduled", "bg-sky-50 text-sky-700 ring-sky-200"];
  if (c.endsAt && c.endsAt < n) return ["Ended", "bg-slate-100 text-slate-600 ring-slate-200"];
  return ["Live now", "bg-emerald-50 text-emerald-700 ring-emerald-200"];
}

export function Campaigns() {
  useTitle("Campaigns · Admin");
  const { data, reload } = useApi("/admin/campaigns");
  const products = useApi("/admin/products");
  const { categories, refresh } = useStore();
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pq, setPq] = useState("");
  const toast = useToast();
  if (!data) return <PageLoader />;
  const save = async (e) => {
    e?.preventDefault(); setErr(""); setBusy(true);
    try {
      const c = await api(edit.id ? `/admin/campaigns/${edit.id}` : "/admin/campaigns", { method: edit.id ? "PUT" : "POST", body: edit });
      setEdit(null); reload(); refresh(); toast("Campaign saved"); return c;
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const preview = async () => {
    setErr(""); setBusy(true);
    try {
      const c = await api(edit.id ? `/admin/campaigns/${edit.id}` : "/admin/campaigns", { method: edit.id ? "PUT" : "POST", body: edit });
      setEdit({ ...edit, id: c.id }); reload();
      window.open(`/?preview_campaign=${c.id}`, "_blank", "noopener");
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const del = async (c) => { if (window.confirm(`Delete campaign "${c.name}"?`)) { await api(`/admin/campaigns/${c.id}`, { method: "DELETE" }); reload(); refresh(); } };
  const toggle = async (c) => { await api(`/admin/campaigns/${c.id}`, { method: "PUT", body: { ...c, isActive: !c.isActive } }); reload(); refresh(); };
  const plist = (products.data || []).filter(p => !pq || p.name.toLowerCase().includes(pq.toLowerCase()));
  const toggleProduct = (id) => setEdit(x => ({ ...x, featuredProductIds: x.featuredProductIds.includes(id) ? x.featuredProductIds.filter(i => i !== id) : [...x.featuredProductIds, id].slice(0, 24) }));

  return (
    <div>
      <AdminTitle title="Festivals & Campaigns" subtitle="Change the website's banner, colours, announcement and featured products for a festival — automatically on and off by date." action={<button onClick={() => { setEdit({ ...BLANK }); setErr(""); }} className="btn btn-primary btn-sm"><Plus size={16} /> New campaign</button>} />
      {data.length === 0 ? (
        <Card className="p-10 text-center"><PartyPopper className="mx-auto text-berry" size={36} /><p className="font-semibold mt-3">No campaigns yet</p><p className="text-sm text-muted mt-1">Create one for Diwali, Christmas, Valentine's Day, Holi… When nothing is live, the default Berry Blush look is used.</p></Card>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {data.map(c => {
            const [label, cls] = state(c);
            return (
              <Card key={c.id} className="overflow-hidden">
                <div className="h-28 relative" style={{ background: `linear-gradient(120deg, ${c.theme.primary || "#b0306a"}, ${c.theme.dark || "#4a1d4f"})` }}>
                  {c.bannerDesktop && <img src={img(c.bannerDesktop)} alt="" className="absolute inset-0 w-full h-full object-cover opacity-80" />}
                  <div className="absolute inset-0 p-4 flex flex-col justify-end text-white bg-gradient-to-t from-black/50 to-transparent"><p className="font-bold text-lg">{c.name}</p>{c.tagline && <p className="text-xs text-white/85">{c.tagline}</p>}</div>
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <Badge className={cls}>{label}</Badge>
                    <div className="flex items-center gap-1">
                      <Toggle on={c.isActive} onClick={() => toggle(c)} label="Active" />
                      <a href={`/?preview_campaign=${c.id}`} target="_blank" rel="noopener noreferrer" className="p-2 text-muted hover:text-berry" title="Preview" aria-label="Preview"><Eye size={16} /></a>
                      <button onClick={() => { setEdit(c); setErr(""); }} className="p-2 text-muted hover:text-berry" aria-label="Edit"><Pencil size={16} /></button>
                      <button onClick={() => del(c)} className="p-2 text-muted hover:text-rose-600" aria-label="Delete"><Trash2 size={16} /></button>
                    </div>
                  </div>
                  <p className="text-xs text-muted mt-2 flex items-center gap-1"><CalendarRange size={13} /> {c.startsAt || "now"} → {c.endsAt || "until switched off"} · priority {c.priority}</p>
                  <p className="text-xs text-muted mt-1">{c.featuredProductIds.length} featured products{c.couponCode && ` · code ${c.couponCode}`}</p>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted mt-4">If several campaigns are live at once, the one with the highest priority is shown. When a campaign ends, the default look returns automatically (no code changes needed).</p>

      {edit && (
        <Modal title={edit.id ? "Edit campaign" : "New campaign"} onClose={() => setEdit(null)} wide>
          <form onSubmit={save} className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="label">Campaign name</label><input className="input" required value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="Diwali Dhamaka" /></div>
              <div><label className="label">Tagline</label><input className="input" value={edit.tagline} onChange={e => setEdit({ ...edit, tagline: e.target.value })} placeholder="Light up every look — up to 40% off" /></div>
              <div className="sm:col-span-2"><label className="label">Announcement bar (separate with •)</label><input className="input" value={edit.announcement} onChange={e => setEdit({ ...edit, announcement: e.target.value })} placeholder="Diwali Dhamaka is live • Extra 10% off with DIWALI10 • Free gift wrap" /></div>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <MediaField label="Home banner — desktop (2.8 : 1)" value={edit.bannerDesktop} onChange={v => setEdit({ ...edit, bannerDesktop: v })} />
              <MediaField label="Home banner — mobile (4 : 5)" value={edit.bannerMobile} onChange={v => setEdit({ ...edit, bannerMobile: v })} />
              <div><label className="label">Button text</label><input className="input" value={edit.ctaText} onChange={e => setEdit({ ...edit, ctaText: e.target.value })} /></div>
              <div><label className="label">Button link (e.g. /category/bangles)</label><input className="input" value={edit.ctaLink} onChange={e => setEdit({ ...edit, ctaLink: e.target.value })} /></div>
              <div><label className="label">Promo coupon code (create it in Coupons)</label><input className="input font-mono uppercase" value={edit.couponCode} onChange={e => setEdit({ ...edit, couponCode: e.target.value.toUpperCase() })} /></div>
              <div><label className="label">Priority</label><input type="number" className="input" value={edit.priority} onChange={e => setEdit({ ...edit, priority: e.target.value })} /></div>
            </div>
            <div className="rounded-xl ring-1 ring-line p-4">
              <p className="font-semibold text-sm flex items-center gap-2 mb-3"><Palette size={16} className="text-berry" /> Theme colours</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {Object.entries(PRESETS).map(([n, t]) => <button type="button" key={n} onClick={() => setEdit({ ...edit, theme: t })} className="btn btn-xs bg-white ring-1 ring-line text-ink"><span className="w-3 h-3 rounded-full" style={{ background: t.primary || "#b0306a" }} />{n}</button>)}
              </div>
              <div className="grid sm:grid-cols-5 gap-3">
                {COLORS.map(([k, l]) => (
                  <label key={k} className="text-[11px] text-muted">{l}
                    <div className="flex items-center gap-1 mt-1"><input type="color" value={edit.theme[k] || "#ffffff"} onChange={e => setEdit({ ...edit, theme: { ...edit.theme, [k]: e.target.value } })} className="w-8 h-8 rounded" /><button type="button" onClick={() => { const t = { ...edit.theme }; delete t[k]; setEdit({ ...edit, theme: t }); }} className="text-[10px] underline">reset</button></div>
                  </label>
                ))}
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="label">Starts (India time)</label><input type="datetime-local" className="input" value={(edit.startsAt || "").replace(" ", "T")} onChange={e => setEdit({ ...edit, startsAt: e.target.value })} /></div>
              <div><label className="label">Ends (India time)</label><input type="datetime-local" className="input" value={(edit.endsAt || "").replace(" ", "T")} onChange={e => setEdit({ ...edit, endsAt: e.target.value })} /></div>
            </div>
            <div className="rounded-xl ring-1 ring-line p-4">
              <div className="flex items-center justify-between gap-3 mb-2"><p className="font-semibold text-sm">Featured products ({edit.featuredProductIds.length})</p><input className="input input-sm !w-48" placeholder="Search…" value={pq} onChange={e => setPq(e.target.value)} /></div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto">
                {plist.map(p => (
                  <label key={p.id} className={`flex items-center gap-2 p-1.5 rounded-lg text-xs cursor-pointer ring-1 ${edit.featuredProductIds.includes(p.id) ? "ring-berry bg-blush" : "ring-line"}`}>
                    <input type="checkbox" className="accent-berry" checked={edit.featuredProductIds.includes(p.id)} onChange={() => toggleProduct(p.id)} />
                    <img src={img(p.image)} alt="" className="w-8 h-8 rounded object-cover" /><span className="line-clamp-2">{p.name}</span>
                  </label>
                ))}
              </div>
              <p className="label mt-3">Featured categories</p>
              <div className="flex flex-wrap gap-2">{categories.map(c => <label key={c.slug} className="text-xs flex items-center gap-1 ring-1 ring-line rounded-full px-2 py-1"><input type="checkbox" className="accent-berry" checked={edit.featuredCategorySlugs.includes(c.slug)} onChange={() => setEdit(x => ({ ...x, featuredCategorySlugs: x.featuredCategorySlugs.includes(c.slug) ? x.featuredCategorySlugs.filter(s => s !== c.slug) : [...x.featuredCategorySlugs, c.slug] }))} />{c.name}</label>)}</div>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="accent-berry w-4 h-4" checked={edit.isActive} onChange={e => setEdit({ ...edit, isActive: e.target.checked })} /> Active (goes live between the start and end dates)</label>
            <ErrorBox>{err}</ErrorBox>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary flex-1" disabled={busy}>{busy ? <Spinner size={16} /> : "Save campaign"}</button>
              <button type="button" onClick={preview} className="btn bg-white ring-1 ring-line" disabled={busy || !edit.name}><Eye size={16} /> Save & preview</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

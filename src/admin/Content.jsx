import { useState } from "react";
import { Plus, Pencil, Trash2, ArrowUp, ArrowDown, Video, Image as ImageIcon, UserRound } from "lucide-react";
import { api, img } from "../lib/api";
import { useApi, useTitle } from "../lib/hooks";
import { Badge, PageLoader, ErrorBox } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { AdminTitle, Card, Modal, MediaField, Toggle } from "./ui";

const move = (list, i, d) => { const a = [...list]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };

// ─── Promotional videos / images ("Styled by You") ───────────────────
export function PromoContent() {
  useTitle("Promo videos · Admin");
  const { data, reload, setData } = useApi("/admin/promo");
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  const toast = useToast();
  if (!data) return <PageLoader />;
  const save = async (e) => {
    e.preventDefault(); setErr("");
    try { await api(edit.id ? `/admin/promo/${edit.id}` : "/admin/promo", { method: edit.id ? "PUT" : "POST", body: edit }); setEdit(null); reload(); toast("Saved"); }
    catch (e2) { setErr(e2.message); }
  };
  const reorder = async (i, d) => { const next = move(data, i, d); setData(next); await api("/admin/promo/reorder", { method: "POST", body: { ids: next.map(x => x.id) } }); };
  const toggle = async (x) => { await api(`/admin/promo/${x.id}`, { method: "PUT", body: { ...x, isActive: !x.isActive } }); reload(); };
  const del = async (x) => { if (window.confirm("Remove this item?")) { await api(`/admin/promo/${x.id}`, { method: "DELETE" }); reload(); } };
  return (
    <div>
      <AdminTitle title="Promotional videos & images" subtitle="Shown in “Styled by You” on the home page. Videos play muted; customers tap to watch with sound." action={<button onClick={() => { setEdit({ kind: "video", title: "", tagline: "", mediaUrl: "", posterUrl: "", linkUrl: "", startsAt: "", endsAt: "", isActive: true }); setErr(""); }} className="btn btn-primary btn-sm"><Plus size={16} /> Add content</button>} />
      {data.length === 0 ? <Card className="p-10 text-center text-sm text-muted">Nothing added yet — the home page shows your two original reels until you add content here.</Card> : (
        <Card className="divide-y divide-line">
          {data.map((x, i) => (
            <div key={x.id} className={`flex items-center gap-4 p-4 ${!x.isActive ? "opacity-60" : ""}`}>
              <div className="w-14 h-20 rounded-lg overflow-hidden bg-plum grid place-items-center shrink-0">{x.kind === "image" ? <img src={img(x.mediaUrl)} alt="" className="w-full h-full object-cover" /> : x.posterUrl ? <img src={img(x.posterUrl)} alt="" className="w-full h-full object-cover" /> : <Video className="text-white" />}</div>
              <div className="flex-1 min-w-0">
                <p className="font-medium flex items-center gap-2">{x.kind === "video" ? <Video size={14} /> : <ImageIcon size={14} />}{x.title || "(untitled)"}</p>
                <p className="text-xs text-muted truncate">{x.tagline}</p>
                {(x.startsAt || x.endsAt) && <p className="text-[11px] text-muted">{x.startsAt || "now"} → {x.endsAt || "always"}</p>}
              </div>
              <Toggle on={x.isActive} onClick={() => toggle(x)} label="Active" />
              <div className="flex flex-col"><button onClick={() => reorder(i, -1)} className="p-1 text-muted hover:text-berry" aria-label="Move up"><ArrowUp size={15} /></button><button onClick={() => reorder(i, 1)} className="p-1 text-muted hover:text-berry" aria-label="Move down"><ArrowDown size={15} /></button></div>
              <button onClick={() => { setEdit(x); setErr(""); }} className="p-2 text-muted hover:text-berry" aria-label="Edit"><Pencil size={16} /></button>
              <button onClick={() => del(x)} className="p-2 text-muted hover:text-rose-600" aria-label="Delete"><Trash2 size={16} /></button>
            </div>
          ))}
        </Card>
      )}
      {edit && (
        <Modal title={edit.id ? "Edit content" : "Add content"} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-4">
            <div className="flex bg-lavender rounded-full p-1">{[["video", "Video"], ["image", "Image / banner"]].map(([k, l]) => <button type="button" key={k} onClick={() => setEdit({ ...edit, kind: k, mediaUrl: "" })} className={`flex-1 rounded-full py-2 text-sm font-semibold ${edit.kind === k ? "bg-white shadow-sm" : "text-muted"}`}>{l}</button>)}</div>
            <MediaField label={edit.kind === "video" ? "Video (MP4/WEBM, portrait 9:16 works best, max 80 MB)" : "Image (portrait 9:16)"} kind={edit.kind} value={edit.mediaUrl} onChange={v => setEdit({ ...edit, mediaUrl: v })} hint={edit.kind === "video" ? "Tip: compress to 720p (~5–15 MB) for fast loading on mobile." : ""} />
            {edit.kind === "video" && <MediaField label="Thumbnail / poster image" value={edit.posterUrl} onChange={v => setEdit({ ...edit, posterUrl: v })} />}
            <div><label className="label">Title</label><input className="input" value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} placeholder="Styling our Kundan set" /></div>
            <div><label className="label">Tagline</label><input className="input" value={edit.tagline} onChange={e => setEdit({ ...edit, tagline: e.target.value })} /></div>
            <div><label className="label">“Shop this look” link (optional, e.g. /product/pearl-drop-earrings)</label><input className="input" value={edit.linkUrl} onChange={e => setEdit({ ...edit, linkUrl: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Show from</label><input type="datetime-local" className="input" value={(edit.startsAt || "").replace(" ", "T")} onChange={e => setEdit({ ...edit, startsAt: e.target.value })} /></div>
              <div><label className="label">Show until</label><input type="datetime-local" className="input" value={(edit.endsAt || "").replace(" ", "T")} onChange={e => setEdit({ ...edit, endsAt: e.target.value })} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry" checked={edit.isActive} onChange={e => setEdit({ ...edit, isActive: e.target.checked })} /> Active</label>
            <ErrorBox>{err}</ErrorBox>
            <button className="btn btn-primary w-full">Save</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ─── Our Story: founder, co-founder & team ───────────────────────────
const KIND = { founder: "Founder", cofounder: "Co-Founder", team: "Team member" };
export function TeamAdmin() {
  useTitle("Our Story team · Admin");
  const { data, reload, setData } = useApi("/admin/team");
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  const toast = useToast();
  if (!data) return <PageLoader />;
  const save = async (e) => {
    e.preventDefault(); setErr("");
    try { await api(edit.id ? `/admin/team/${edit.id}` : "/admin/team", { method: edit.id ? "PUT" : "POST", body: edit }); setEdit(null); reload(); toast("Saved"); }
    catch (e2) { setErr(e2.message); }
  };
  const reorder = async (kind, i, d) => {
    const group = move(data.filter(x => x.kind === kind), i, d);
    setData([...data.filter(x => x.kind !== kind), ...group]);
    await api("/admin/team/reorder", { method: "POST", body: { ids: group.map(x => x.id) } });
    reload();
  };
  const del = async (x) => { if (window.confirm(`Remove ${x.name}?`)) { await api(`/admin/team/${x.id}`, { method: "DELETE" }); reload(); } };
  const toggle = async (x) => { await api(`/admin/team/${x.id}`, { method: "PUT", body: { ...x, is_active: !x.is_active } }); reload(); };
  return (
    <div>
      <AdminTitle title="Our Story — founders & team" subtitle="Founder and Co-Founder appear side by side; team members appear below as small cards." action={<button onClick={() => { setEdit({ kind: "team", name: "", role: "", photo: "", bio: "", is_active: true }); setErr(""); }} className="btn btn-primary btn-sm"><Plus size={16} /> Add person</button>} />
      {["founder", "cofounder", "team"].map(kind => {
        const list = data.filter(x => x.kind === kind);
        return (
          <div key={kind} className="mb-6">
            <p className="font-semibold mb-2">{KIND[kind]}{kind === "team" ? "s" : ""} <span className="text-muted font-normal text-sm">({list.length})</span></p>
            {list.length === 0 ? <Card className="p-5 text-sm text-muted">None yet.</Card> : (
              <Card className="divide-y divide-line">
                {list.map((x, i) => (
                  <div key={x.id} className={`flex items-center gap-4 p-4 ${!x.is_active ? "opacity-60" : ""}`}>
                    {x.photo ? <img src={img(x.photo)} alt="" className="w-12 h-12 rounded-full object-cover" /> : <span className="w-12 h-12 rounded-full bg-lavender grid place-items-center"><UserRound size={20} className="text-plum" /></span>}
                    <div className="flex-1 min-w-0"><p className="font-medium">{x.name}</p><p className="text-xs text-muted">{x.role}</p></div>
                    <Toggle on={x.is_active} onClick={() => toggle(x)} label="Visible" />
                    {kind === "team" && <div className="flex flex-col"><button onClick={() => reorder(kind, i, -1)} className="p-1 text-muted hover:text-berry" aria-label="Move up"><ArrowUp size={15} /></button><button onClick={() => reorder(kind, i, 1)} className="p-1 text-muted hover:text-berry" aria-label="Move down"><ArrowDown size={15} /></button></div>}
                    <button onClick={() => { setEdit({ ...x, is_active: !!x.is_active }); setErr(""); }} className="p-2 text-muted hover:text-berry" aria-label="Edit"><Pencil size={16} /></button>
                    <button onClick={() => del(x)} className="p-2 text-muted hover:text-rose-600" aria-label="Delete"><Trash2 size={16} /></button>
                  </div>
                ))}
              </Card>
            )}
          </div>
        );
      })}
      {edit && (
        <Modal title={edit.id ? "Edit profile" : "Add person"} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-4">
            <div><label className="label">Section</label><select className="input" value={edit.kind} onChange={e => setEdit({ ...edit, kind: e.target.value })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <MediaField label="Photo (square)" round value={edit.photo} onChange={v => setEdit({ ...edit, photo: v })} />
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Name</label><input className="input" required value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></div>
              <div><label className="label">Designation</label><input className="input" value={edit.role} onChange={e => setEdit({ ...edit, role: e.target.value })} placeholder="Head of Design" /></div>
            </div>
            <div><label className="label">Short description</label><textarea rows={3} maxLength={600} className="input" value={edit.bio} onChange={e => setEdit({ ...edit, bio: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry" checked={edit.is_active} onChange={e => setEdit({ ...edit, is_active: e.target.checked })} /> Visible on Our Story</label>
            {edit.kind !== "team" && <Badge className="bg-lavender text-plum ring-lavender-dark">Shown in the large profile cards</Badge>}
            <ErrorBox>{err}</ErrorBox>
            <button className="btn btn-primary w-full">Save</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

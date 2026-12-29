import { useState } from "react";
import { Mail, MessageCircle, Eye, Send, Users, ShieldCheck, AlertTriangle, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import { useApi, useTitle } from "../lib/hooks";
import { fmtDate } from "../lib/format";
import { Badge, PageLoader, ErrorBox, Spinner } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { AdminTitle, Card, Modal } from "./ui";

const ST = { queued: "bg-gray-100 text-gray-600 ring-gray-200", sending: "bg-sky-50 text-sky-700 ring-sky-200", sent: "bg-emerald-50 text-emerald-700 ring-emerald-200", delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200", read: "bg-indigo-50 text-indigo-700 ring-indigo-200", failed: "bg-rose-50 text-rose-700 ring-rose-200", draft: "bg-gray-100 text-gray-600 ring-gray-200" };

function Audience({ list, picked, setPicked, label }) {
  const [q, setQ] = useState("");
  const all = picked === "all";
  const sel = all ? new Set(list.map(x => x.key)) : new Set(picked);
  const filtered = list.filter(x => !q || `${x.name} ${x.label}`.toLowerCase().includes(q.toLowerCase()));
  const flip = (k) => { const s = new Set(sel); s.has(k) ? s.delete(k) : s.add(k); setPicked([...s]); };
  return (
    <div className="rounded-xl ring-1 ring-line">
      <div className="flex flex-wrap items-center gap-2 p-3 border-b border-line">
        <p className="text-sm font-semibold flex items-center gap-1.5"><Users size={15} /> {label} ({list.length} with consent)</p>
        <button type="button" onClick={() => setPicked(all ? [] : "all")} className="btn btn-xs bg-white ring-1 ring-line text-ink ml-auto">{all ? "Clear" : "Select all"}</button>
        <input className="input input-sm !w-44" placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="max-h-56 overflow-y-auto divide-y divide-line">
        {filtered.length === 0 ? <p className="p-4 text-sm text-muted">Nobody has opted in yet.</p> : filtered.map(x => (
          <label key={x.key} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-blush/40">
            <input type="checkbox" className="accent-berry" checked={sel.has(x.key)} onChange={() => flip(x.key)} />
            <span className="flex-1">{x.name || <span className="text-muted">—</span>}</span><span className="text-muted text-xs">{x.label}</span>{x.tag && <Badge className="bg-lavender text-plum ring-lavender-dark">{x.tag}</Badge>}
          </label>
        ))}
      </div>
      <p className="px-3 py-2 text-xs text-muted border-t border-line">{all ? list.length : sel.size} selected</p>
    </div>
  );
}

function EmailTab() {
  const { data } = useApi("/admin/marketing/email/audience");
  const history = useApi("/admin/marketing/email");
  const toast = useToast();
  const [f, setF] = useState({ subject: "", heading: "", body: "", imageUrl: "", ctaText: "Shop now", ctaUrl: "/shop" });
  const [picked, setPicked] = useState([]);
  const [preview, setPreview] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(null);
  if (!data) return <PageLoader />;
  const list = data.audience.map(a => ({ key: a.email, name: a.name, label: a.email, tag: a.source === "newsletter" ? "newsletter" : "" }));
  const count = picked === "all" ? list.length : picked.length;
  const doPreview = async () => { setErr(""); try { setPreview(await api("/admin/marketing/email/preview", { method: "POST", body: f })); } catch (e) { setErr(e.message); } };
  const send = async () => {
    setErr("");
    if (!f.subject || !f.body) return setErr("Subject and message are required.");
    if (!count) return setErr("Choose at least one recipient.");
    if (!window.confirm(`Send “${f.subject}” to ${count} customer${count > 1 ? "s" : ""}? Each person receives their own individual email.`)) return;
    setBusy(true);
    try { const r = await api("/admin/marketing/email", { method: "POST", body: { ...f, recipients: picked } }); toast(`Sending to ${r.queued} customers…`); setPreview(null); history.reload(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="grid xl:grid-cols-[1.2fr_1fr] gap-6">
      <Card className="p-5 space-y-4">
        {!data.smtp && <div className="rounded-xl bg-amber-50 text-amber-800 text-sm p-3 flex gap-2"><AlertTriangle size={16} className="shrink-0" /> Email (SMTP) isn't configured in backend/.env yet — you can draft and preview, but sending is disabled.</div>}
        <div><label className="label">Subject</label><input className="input" maxLength={150} value={f.subject} onChange={e => setF({ ...f, subject: e.target.value })} placeholder="✨ Diwali Dhamaka is live — up to 40% off" /></div>
        <div><label className="label">Heading</label><input className="input" maxLength={150} value={f.heading} onChange={e => setF({ ...f, heading: e.target.value })} /></div>
        <div><label className="label">Message (plain text · **bold** · blank line = new paragraph)</label><textarea rows={7} className="input" maxLength={5000} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></div>
        <div><label className="label">Banner image link (https, optional)</label><input className="input" value={f.imageUrl} onChange={e => setF({ ...f, imageUrl: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Button text</label><input className="input" value={f.ctaText} onChange={e => setF({ ...f, ctaText: e.target.value })} /></div>
          <div><label className="label">Button link</label><input className="input" value={f.ctaUrl} onChange={e => setF({ ...f, ctaUrl: e.target.value })} /></div>
        </div>
        <Audience list={list} picked={picked} setPicked={setPicked} label="Subscribed customers" />
        <p className="text-xs text-muted flex gap-1.5"><ShieldCheck size={14} className="text-success shrink-0" /> Only customers who opted in (verified email) and newsletter subscribers are listed. Each email is sent individually — nobody sees other recipients — and includes a one-click unsubscribe link.</p>
        <ErrorBox>{err}</ErrorBox>
        <div className="flex gap-2"><button onClick={doPreview} className="btn btn-sm bg-white ring-1 ring-line"><Eye size={15} /> Preview</button><button onClick={send} disabled={busy || !data.smtp} className="btn btn-sm btn-primary">{busy ? <Spinner size={14} /> : <><Send size={15} /> Send to {count}</>}</button></div>
      </Card>
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3"><p className="font-semibold">Sent campaigns</p><button onClick={history.reload} className="p-1.5 text-muted hover:text-berry" aria-label="Refresh"><RefreshCw size={15} /></button></div>
        {!history.data?.length ? <p className="text-sm text-muted">Nothing sent yet.</p> : (
          <ul className="divide-y divide-line">
            {history.data.map(c => (
              <li key={c.id}><button onClick={() => api(`/admin/marketing/email/${c.id}`).then(setDetail)} className="w-full text-left py-3 hover:bg-blush/40 px-2 rounded-lg">
                <p className="text-sm font-medium">{c.subject}</p>
                <p className="text-xs text-muted flex flex-wrap gap-2 items-center mt-0.5"><Badge className={ST[c.status]}>{c.status}</Badge> {c.sent_now} sent · {c.failed_now} failed · {c.total} total · {fmtDate(c.created_at, true)}</p>
              </button></li>
            ))}
          </ul>
        )}
      </Card>
      {preview && (
        <Modal title={`Preview: ${preview.subject || "(no subject)"}`} onClose={() => setPreview(null)} wide>
          <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="w-full h-[60vh] rounded-xl ring-1 ring-line bg-white" />
        </Modal>
      )}
      {detail && (
        <Modal title={detail.subject} onClose={() => setDetail(null)} wide>
          <ul className="divide-y divide-line text-sm max-h-[60vh] overflow-y-auto">
            {detail.recipients.map(r => <li key={r.email} className="py-2 flex justify-between gap-3"><span>{r.email}</span><span className="flex items-center gap-2">{r.error && <span className="text-xs text-rose-600 truncate max-w-48" title={r.error}>{r.error}</span>}<Badge className={ST[r.status]}>{r.status}</Badge></span></li>)}
          </ul>
        </Modal>
      )}
    </div>
  );
}

function WhatsAppTab() {
  const { data } = useApi("/admin/marketing/whatsapp/audience");
  const log = useApi("/admin/marketing/whatsapp");
  const toast = useToast();
  const [f, setF] = useState({ template: "", language: "en", params: ["{name}"] });
  const [picked, setPicked] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <PageLoader />;
  const list = data.audience.map(a => ({ key: a.id, name: a.name, label: `+91 ${a.phone}` }));
  const count = picked === "all" ? list.length : picked.length;
  const send = async () => {
    setErr("");
    if (!f.template) return setErr("Enter your approved template name.");
    if (!count) return setErr("Choose at least one recipient.");
    if (!window.confirm(`Send template “${f.template}” to ${count} customer${count > 1 ? "s" : ""} on WhatsApp?`)) return;
    setBusy(true);
    try { const r = await api("/admin/marketing/whatsapp", { method: "POST", body: { ...f, recipients: picked } }); toast(`Sending to ${r.queued}…`); setTimeout(log.reload, 3000); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="grid xl:grid-cols-[1.2fr_1fr] gap-6">
      <Card className="p-5 space-y-4">
        {!data.configured && <div className="rounded-xl bg-amber-50 text-amber-800 text-sm p-3 flex gap-2"><AlertTriangle size={16} className="shrink-0" /> WhatsApp Business Platform isn't configured in backend/.env yet (see SETUP_GUIDE → WhatsApp).</div>}
        <p className="text-sm text-muted">WhatsApp only allows <b>pre-approved message templates</b> for promotions. Create and get them approved in Meta WhatsApp Manager, then enter the exact template name here.</p>
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <div><label className="label">Template name</label><input className="input font-mono" value={f.template} onChange={e => setF({ ...f, template: e.target.value.replace(/[^\w]/g, "") })} placeholder="diwali_offer_2026" /></div>
          <div><label className="label">Language</label><input className="input" value={f.language} onChange={e => setF({ ...f, language: e.target.value })} /></div>
        </div>
        <div>
          <label className="label">Template variables in order — {"{{1}}"}, {"{{2}}"}… (use {"{name}"} for the customer's first name)</label>
          {f.params.map((p, i) => <div key={i} className="flex gap-2 mb-2"><span className="text-xs text-muted w-10 pt-2.5">{`{{${i + 1}}}`}</span><input className="input input-sm" value={p} onChange={e => setF({ ...f, params: f.params.map((x, j) => j === i ? e.target.value : x) })} /><button type="button" onClick={() => setF({ ...f, params: f.params.filter((_, j) => j !== i) })} className="text-muted px-2" aria-label="Remove">×</button></div>)}
          {f.params.length < 10 && <button type="button" onClick={() => setF({ ...f, params: [...f.params, ""] })} className="text-xs text-berry">+ Add variable</button>}
        </div>
        <Audience list={list} picked={picked} setPicked={setPicked} label="Opted-in customers" />
        <p className="text-xs text-muted flex gap-1.5"><ShieldCheck size={14} className="text-success shrink-0" /> Only customers with a verified mobile who opted in to WhatsApp offers are listed. Customers can opt out any time from their profile.</p>
        <ErrorBox>{err}</ErrorBox>
        <button onClick={send} disabled={busy || !data.configured} className="btn btn-sm bg-[#25D366] text-white">{busy ? <Spinner size={14} /> : <><MessageCircle size={15} /> Send to {count}</>}</button>
      </Card>
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3"><p className="font-semibold">Recent WhatsApp messages</p><button onClick={log.reload} className="p-1.5 text-muted hover:text-berry" aria-label="Refresh"><RefreshCw size={15} /></button></div>
        {!log.data?.length ? <p className="text-sm text-muted">Nothing sent yet.</p> : (
          <ul className="divide-y divide-line text-sm max-h-[70vh] overflow-y-auto">
            {log.data.map(m => <li key={m.id} className="py-2 flex items-center justify-between gap-2"><span><span className="font-mono text-xs">+91 {m.to_phone}</span> <span className="text-muted text-xs">· {m.template} · {m.kind}</span>{m.error && <span className="block text-[11px] text-rose-600">{m.error}</span>}</span><span className="text-right"><Badge className={ST[m.status]}>{m.status}</Badge><span className="block text-[10px] text-muted">{fmtDate(m.updated_at, true)}</span></span></li>)}
          </ul>
        )}
      </Card>
    </div>
  );
}

export function Marketing() {
  useTitle("Marketing · Admin");
  const [tab, setTab] = useState("email");
  return (
    <div>
      <AdminTitle title="Email & WhatsApp marketing" subtitle="Festival announcements and promotions to customers who agreed to receive them." />
      <div className="flex gap-2 mb-5">
        <button onClick={() => setTab("email")} className={`btn btn-sm ${tab === "email" ? "btn-dark" : "bg-white ring-1 ring-line text-ink"}`}><Mail size={15} /> Email</button>
        <button onClick={() => setTab("whatsapp")} className={`btn btn-sm ${tab === "whatsapp" ? "btn-dark" : "bg-white ring-1 ring-line text-ink"}`}><MessageCircle size={15} /> WhatsApp</button>
      </div>
      {tab === "email" ? <EmailTab /> : <WhatsAppTab />}
    </div>
  );
}

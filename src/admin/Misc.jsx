import { useEffect, useState } from "react";
import { Plus, Trash2, Pencil, Mail, Check, Download, Send, Search, CheckCircle2, Circle, Phone, Sparkles, BadgeCheck } from "lucide-react";
import { api, img } from "../lib/api";
import { useApi, useTitle } from "../lib/hooks";
import { inr, fmtDate } from "../lib/format";
import { Badge, PageLoader, ErrorBox } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { useStore } from "../context/StoreContext";
import { AdminTitle, Card, Modal, MediaField, Toggle } from "./ui";
import { HIGHLIGHT_BADGES } from "./Products";

// ─── Categories ──────────────────────────────────────────────────────
export function Categories() {
  useTitle("Categories · Admin");
  const { data, reload } = useApi("/admin/categories");
  const { refresh } = useStore();
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  const toast = useToast();
  const save = async (e) => {
    e.preventDefault(); setErr("");
    try {
      await api(edit.id ? `/admin/categories/${edit.id}` : "/admin/categories", { method: edit.id ? "PUT" : "POST", body: edit });
      setEdit(null); reload(); refresh(); toast("Category saved");
    } catch (e2) { setErr(e2.message); }
  };
  const del = async (c) => {
    if (!window.confirm(`Delete category "${c.name}"?`)) return;
    try { await api(`/admin/categories/${c.id}`, { method: "DELETE" }); reload(); refresh(); } catch (e) { toast(e.message, "error"); }
  };
  if (!data) return <PageLoader />;
  return (
    <div>
      <AdminTitle title="Categories" subtitle="Shown in the menu, the home page category row and Shop All" action={<button onClick={() => setEdit({ name: "", description: "", image: "", hoverImage: "", sortOrder: data.length + 1, showInMenu: true, isActive: true, highlight: false, highlightBadge: "Featured" })} className="btn btn-primary btn-sm"><Plus size={16} /> Add category</button>} />
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.map(c => (
          <Card key={c.id} className={`p-4 flex gap-4 items-center ${!c.isActive ? "opacity-60" : ""} ${c.highlight ? "ring-2 !ring-gold" : ""}`}>
            <img src={img(c.image)} alt="" className="w-16 h-16 rounded-full object-cover bg-blush" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold flex items-center gap-1">{c.highlight && <Sparkles size={14} className="text-gold-dark" />}{c.name}</p>
              <p className="text-xs text-muted">/{c.slug} · {c.productCount} products</p>
              <div className="flex flex-wrap gap-1 mt-1">{c.highlight && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">{c.highlightBadge}</Badge>}{!c.showInMenu && <Badge className="bg-gray-100 text-gray-600 ring-gray-200">Hidden from menu</Badge>}{!c.isActive && <Badge className="bg-rose-50 text-rose-700 ring-rose-200">Inactive</Badge>}</div>
            </div>
            <button onClick={() => setEdit({ ...c, highlightBadge: c.highlightBadge || "Featured" })} className="p-2 text-muted hover:text-berry" aria-label="Edit"><Pencil size={16} /></button>
            <button onClick={() => del(c)} className="p-2 text-muted hover:text-rose-600" aria-label="Delete"><Trash2 size={16} /></button>
          </Card>
        ))}
      </div>
      {edit && (
        <Modal title={edit.id ? "Edit category" : "New category"} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-4">
            <div><label className="label">Name</label><input className="input" required value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></div>
            <div><label className="label">Description</label><textarea rows={2} className="input" value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} /></div>
            <MediaField label="Image" round value={edit.image} onChange={v => setEdit({ ...edit, image: v })} />
            <MediaField label="Hover image (optional)" round value={edit.hoverImage} onChange={v => setEdit({ ...edit, hoverImage: v })} />
            <div className="rounded-xl ring-1 ring-line p-3 space-y-2">
              <label className="flex items-center justify-between text-sm font-medium">✨ Special / Highlight this category <input type="checkbox" className="accent-berry w-4 h-4" checked={!!edit.highlight} onChange={e => setEdit({ ...edit, highlight: e.target.checked })} /></label>
              {edit.highlight && <select className="input input-sm" value={edit.highlightBadge} onChange={e => setEdit({ ...edit, highlightBadge: e.target.value })}>{["Featured", ...HIGHLIGHT_BADGES].map(b => <option key={b}>{b}</option>)}</select>}
            </div>
            <div className="grid grid-cols-3 gap-3 items-end">
              <div><label className="label">Sort order</label><input type="number" className="input" value={edit.sortOrder} onChange={e => setEdit({ ...edit, sortOrder: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm pb-3"><input type="checkbox" className="accent-berry" checked={edit.showInMenu} onChange={e => setEdit({ ...edit, showInMenu: e.target.checked })} /> In menu</label>
              <label className="flex items-center gap-2 text-sm pb-3"><input type="checkbox" className="accent-berry" checked={edit.isActive} onChange={e => setEdit({ ...edit, isActive: e.target.checked })} /> Active</label>
            </div>
            <ErrorBox>{err}</ErrorBox>
            <button className="btn btn-primary w-full">Save category</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ─── Coupons ─────────────────────────────────────────────────────────
export function Coupons() {
  useTitle("Coupons · Admin");
  const { data, reload } = useApi("/admin/coupons");
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  const toast = useToast();
  const save = async (e) => {
    e.preventDefault(); setErr("");
    try { await api(edit.id ? `/admin/coupons/${edit.id}` : "/admin/coupons", { method: edit.id ? "PUT" : "POST", body: edit }); setEdit(null); reload(); toast("Coupon saved"); }
    catch (e2) { setErr(e2.message); }
  };
  const del = async (c) => { if (window.confirm(`Delete coupon ${c.code}?`)) { await api(`/admin/coupons/${c.id}`, { method: "DELETE" }); reload(); } };
  const toggle = async (c, k) => { await api(`/admin/coupons/${c.id}`, { method: "PUT", body: { ...c, [k]: !c[k] } }); reload(); };
  if (!data) return <PageLoader />;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <AdminTitle title="Coupons" subtitle="Discount codes for checkout. “Show on product pages” lists them in the Offers box." action={<button onClick={() => setEdit({ code: "", description: "", terms: "", type: "percent", value: 10, min_order: 0, max_discount: "", usage_limit: "", per_user_limit: 1, first_order_only: false, is_public: true, expires_at: "", is_active: true })} className="btn btn-primary btn-sm"><Plus size={16} /> New coupon</button>} />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm min-w-[820px]">
          <thead className="bg-blush/60 text-xs text-muted uppercase tracking-wide"><tr><th className="text-left px-4 py-3">Code</th><th className="text-left px-3">Discount</th><th className="text-left px-3">Conditions</th><th className="text-left px-3">Used</th><th className="text-left px-3">On product page</th><th className="text-left px-3">Active</th><th /></tr></thead>
          <tbody>
            {data.map(c => {
              const expired = c.expires_at && c.expires_at < today;
              return (
                <tr key={c.id} className="border-t border-line">
                  <td className="px-4 py-3"><p className="font-mono font-bold">{c.code}</p><p className="text-xs text-muted">{c.description}</p></td>
                  <td className="px-3">{c.type === "percent" ? `${c.value}% off` : `${inr(c.value)} off`}{c.max_discount ? <p className="text-xs text-muted">max {inr(c.max_discount)}</p> : null}</td>
                  <td className="px-3 text-xs text-muted">{c.min_order ? `Min ${inr(c.min_order)}` : "No minimum"}{c.first_order_only ? " · First order" : ""}{c.per_user_limit ? ` · ${c.per_user_limit}/customer` : ""}{c.expires_at ? <span className={expired ? "text-rose-600" : ""}> · {expired ? "Expired" : "Until"} {c.expires_at}</span> : ""}</td>
                  <td className="px-3">{c.used_count}{c.usage_limit ? ` / ${c.usage_limit}` : ""}</td>
                  <td className="px-3"><Toggle on={c.is_public} onClick={() => toggle(c, "is_public")} label="Show on product pages" /></td>
                  <td className="px-3"><Toggle on={c.is_active} onClick={() => toggle(c, "is_active")} label="Active" /></td>
                  <td className="px-4 text-right whitespace-nowrap"><button onClick={() => setEdit({ ...c, first_order_only: !!c.first_order_only, is_active: !!c.is_active, is_public: !!c.is_public, max_discount: c.max_discount ?? "", usage_limit: c.usage_limit ?? "", per_user_limit: c.per_user_limit ?? "", expires_at: c.expires_at || "", terms: c.terms || "" })} className="p-2 text-muted hover:text-berry" aria-label="Edit"><Pencil size={16} /></button><button onClick={() => del(c)} className="p-2 text-muted hover:text-rose-600" aria-label="Delete"><Trash2 size={16} /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {edit && (
        <Modal title={edit.id ? "Edit coupon" : "New coupon"} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Code</label><input className="input font-mono uppercase" required value={edit.code} onChange={e => setEdit({ ...edit, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })} /></div>
              <div><label className="label">Type</label><select className="input" value={edit.type} onChange={e => setEdit({ ...edit, type: e.target.value })}><option value="percent">Percent %</option><option value="flat">Flat ₹</option></select></div>
            </div>
            <div><label className="label">Description (shown to customers)</label><input className="input" value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} placeholder="Diwali special — 20% off everything" /></div>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="label">{edit.type === "percent" ? "Percent" : "Amount ₹"}</label><input type="number" min="1" required className="input" value={edit.value} onChange={e => setEdit({ ...edit, value: e.target.value })} /></div>
              <div><label className="label">Min order ₹</label><input type="number" min="0" className="input" value={edit.min_order} onChange={e => setEdit({ ...edit, min_order: e.target.value })} /></div>
              <div><label className="label">Max discount ₹</label><input type="number" min="0" className="input" value={edit.max_discount} onChange={e => setEdit({ ...edit, max_discount: e.target.value })} placeholder="No cap" disabled={edit.type === "flat"} /></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="label">Total uses</label><input type="number" min="1" className="input" value={edit.usage_limit} onChange={e => setEdit({ ...edit, usage_limit: e.target.value })} placeholder="Unlimited" /></div>
              <div><label className="label">Uses / customer</label><input type="number" min="1" className="input" value={edit.per_user_limit} onChange={e => setEdit({ ...edit, per_user_limit: e.target.value })} placeholder="Unlimited" /></div>
              <div><label className="label">Expires on</label><input type="date" className="input" value={edit.expires_at} onChange={e => setEdit({ ...edit, expires_at: e.target.value })} /></div>
            </div>
            <div><label className="label">Exclusions / terms (shown on product page)</label><input className="input" maxLength={300} value={edit.terms} onChange={e => setEdit({ ...edit, terms: e.target.value })} placeholder="Not valid on gift combos" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry" checked={edit.first_order_only} onChange={e => setEdit({ ...edit, first_order_only: e.target.checked })} /> Valid on a customer's first order only</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry" checked={edit.is_public} onChange={e => setEdit({ ...edit, is_public: e.target.checked })} /> Show on product pages (Offers)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry" checked={edit.is_active} onChange={e => setEdit({ ...edit, is_active: e.target.checked })} /> Active</label>
            <ErrorBox>{err}</ErrorBox>
            <button className="btn btn-primary w-full">Save coupon</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ─── Customers ───────────────────────────────────────────────────────
export function Customers() {
  useTitle("Customers · Admin");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data } = useApi(`/admin/customers?q=${encodeURIComponent(search)}`);
  return (
    <div>
      <AdminTitle title="Customers" subtitle={data ? `${data.registeredAccounts} registered accounts` : ""} />
      <Card className="overflow-x-auto">
        <form onSubmit={e => { e.preventDefault(); setSearch(q.trim()); }} className="p-4 border-b border-line relative"><Search size={16} className="absolute left-7 top-1/2 -translate-y-1/2 text-muted" /><input value={q} onChange={e => setQ(e.target.value)} className="input !pl-9 !py-2" placeholder="Search name, email or phone" /></form>
        {!data ? <PageLoader /> : data.customers.length === 0 ? <p className="p-10 text-center text-sm text-muted">No customers yet.</p> : (
          <table className="w-full text-sm min-w-[820px]">
            <thead className="bg-blush/60 text-xs text-muted uppercase tracking-wide"><tr><th className="text-left px-4 py-3">Customer</th><th className="text-left px-3">Phone</th><th className="text-left px-3">Orders</th><th className="text-left px-3">Spent</th><th className="text-left px-3">Stamps</th><th className="text-left px-3">Marketing</th><th className="text-left px-4">Joined</th></tr></thead>
            <tbody>{data.customers.map(c => (
              <tr key={c.id} className="border-t border-line">
                <td className="px-4 py-3"><p className="font-medium">{c.name}</p><p className="text-xs text-muted flex items-center gap-1">{c.email || "—"}{c.email_verified ? <BadgeCheck size={12} className="text-success" /> : null}</p></td>
                <td className="px-3"><span className="flex items-center gap-1">{c.phone || "—"}{c.phone_verified ? <BadgeCheck size={12} className="text-success" /> : null}</span></td>
                <td className="px-3">{c.orders}</td><td className="px-3 font-semibold">{inr(c.spent)}</td><td className="px-3">{c.stamps}</td>
                <td className="px-3 text-xs">{c.marketing_email ? "Email " : ""}{c.marketing_whatsapp ? "WhatsApp" : ""}{!c.marketing_email && !c.marketing_whatsapp && <span className="text-muted">No consent</span>}</td>
                <td className="px-4 text-muted">{fmtDate(c.created_at)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// ─── Customer messages ───────────────────────────────────────────────
export function Messages() {
  useTitle("Messages · Admin");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data, setData } = useApi(`/admin/messages?status=${status}&q=${encodeURIComponent(search)}`);
  const [open, setOpen] = useState(null);
  const toast = useToast();
  const patch = async (m, body) => {
    try { const x = await api(`/admin/messages/${m.id}`, { method: "PATCH", body }); setData(d => d.map(y => y.id === m.id ? x : y)); if (open?.id === m.id) setOpen(x); }
    catch (e) { toast(e.message, "error"); }
  };
  const del = async (m) => { if (window.confirm("Delete this message?")) { await api(`/admin/messages/${m.id}`, { method: "DELETE" }); setData(d => d.filter(x => x.id !== m.id)); setOpen(null); } };
  const view = (m) => { setOpen(m); if (!m.is_read) patch(m, { isRead: true }); };
  return (
    <div>
      <AdminTitle title="Customer messages" subtitle="From the Contact page" />
      <Card className="mb-4 p-4 flex flex-wrap gap-2 items-center">
        {[["all", "All"], ["unread", "Unread"], ["open", "Open"], ["resolved", "Resolved"]].map(([k, l]) => <button key={k} onClick={() => setStatus(k)} className={`btn btn-sm ${status === k ? "btn-dark" : "bg-white ring-1 ring-line text-ink"}`}>{l}</button>)}
        <form onSubmit={e => { e.preventDefault(); setSearch(q.trim()); }} className="relative flex-1 min-w-[200px]"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input value={q} onChange={e => setQ(e.target.value)} className="input !pl-9 !py-2" placeholder="Search name, email, phone, text" /></form>
      </Card>
      {!data ? <PageLoader /> : data.length === 0 ? <Card className="p-10 text-center text-sm text-muted">No messages here.</Card> : (
        <Card className="divide-y divide-line overflow-hidden">
          {data.map(m => (
            <button key={m.id} onClick={() => view(m)} className={`w-full text-left px-5 py-4 flex gap-4 items-start hover:bg-blush/40 ${!m.is_read ? "bg-berry-light/30" : ""}`}>
              {m.status === "resolved" ? <CheckCircle2 size={18} className="text-success mt-0.5 shrink-0" /> : <Circle size={18} className={`${m.is_read ? "text-muted" : "text-berry fill-berry"} mt-0.5 shrink-0`} />}
              <div className="flex-1 min-w-0">
                <p className={`text-sm ${!m.is_read ? "font-bold" : "font-medium"}`}>{m.name || m.email} <span className="text-xs font-normal text-muted">· {m.email}{m.phone && ` · ${m.phone}`}</span></p>
                <p className="text-sm text-muted truncate">{m.message}</p>
              </div>
              <span className="text-xs text-muted shrink-0">{fmtDate(m.created_at, true)}</span>
            </button>
          ))}
        </Card>
      )}
      {open && (
        <Modal title={open.name || "Message"} onClose={() => setOpen(null)} wide>
          <p className="text-sm text-muted">{open.email}{open.phone && ` · ${open.phone}`} · {fmtDate(open.created_at, true)}{open.user_id ? " · registered customer" : ""}</p>
          <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed rounded-xl bg-blush p-4">{open.message}</p>
          <label className="label mt-4" htmlFor="an">Internal note</label>
          <textarea id="an" rows={2} className="input" defaultValue={open.admin_note || ""} onBlur={e => e.target.value !== (open.admin_note || "") && patch(open, { adminNote: e.target.value })} placeholder="Only admins see this" />
          <div className="flex flex-wrap gap-2 mt-4">
            <a href={`mailto:${open.email}?subject=${encodeURIComponent("Re: Your message to Berry Blush")}`} className="btn btn-sm btn-dark"><Mail size={14} /> Reply by email</a>
            {open.phone && <a href={`tel:${open.phone}`} className="btn btn-sm bg-white ring-1 ring-line"><Phone size={14} /> Call</a>}
            {open.status !== "resolved" ? <button onClick={() => patch(open, { status: "resolved" })} className="btn btn-sm bg-emerald-600 text-white"><Check size={14} /> Mark resolved</button> : <button onClick={() => patch(open, { status: "open" })} className="btn btn-sm bg-white ring-1 ring-line">Re-open</button>}
            <button onClick={() => patch(open, { isRead: !open.is_read })} className="btn btn-sm bg-white ring-1 ring-line">Mark {open.is_read ? "unread" : "read"}</button>
            <button onClick={() => del(open)} className="btn btn-sm text-rose-600 ring-1 ring-rose-200 bg-rose-50 ml-auto"><Trash2 size={14} /> Delete</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Subscribers ─────────────────────────────────────────────────────
export function Subscribers() {
  useTitle("Subscribers · Admin");
  const { data, setData } = useApi("/admin/subscribers");
  if (!data) return <PageLoader />;
  const exportCsv = () => {
    const blob = new Blob(["email,subscribed_on,unsubscribed_on\n" + data.map(s => `${s.email},${s.created_at},${s.unsubscribed_at || ""}`).join("\n")], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "subscribers.csv" }); a.click();
  };
  const del = async (s) => { await api(`/admin/subscribers/${s.id}`, { method: "DELETE" }); setData(d => d.filter(x => x.id !== s.id)); };
  return (
    <div>
      <AdminTitle title="Newsletter subscribers" subtitle={`${data.filter(s => !s.unsubscribed_at).length} subscribed · ${data.filter(s => s.unsubscribed_at).length} unsubscribed`} action={data.length > 0 && <button onClick={exportCsv} className="btn btn-sm bg-white ring-1 ring-line"><Download size={15} /> Export CSV</button>} />
      <Card className="divide-y divide-line">
        {data.length === 0 ? <p className="p-10 text-center text-sm text-muted">No subscribers yet.</p> : data.map(s => (
          <div key={s.id} className={`flex items-center justify-between px-5 py-3 text-sm ${s.unsubscribed_at ? "opacity-50" : ""}`}><span>{s.email}{s.unsubscribed_at && " (unsubscribed)"}</span><span className="flex items-center gap-3 text-muted text-xs">{fmtDate(s.created_at)}<button onClick={() => del(s)} className="hover:text-rose-600" aria-label="Delete"><Trash2 size={15} /></button></span></div>
        ))}
      </Card>
    </div>
  );
}

// ─── Settings ────────────────────────────────────────────────────────
const GROUPS = [
  ["Store details", [["store_name", "Store name"], ["store_tagline", "Tagline"], ["store_email", "Support email (also receives order alerts if ORDER_ALERT_EMAILS is empty)"], ["store_phone", "Phone"], ["whatsapp_number", "WhatsApp chat number with country code (e.g. 919876543210)"], ["support_hours", "Support hours"]]],
  ["Invoices & business address", [["legal_business_name", "Legal business name"], ["gstin", "GSTIN (leave empty if not GST-registered)"], ["gst_rate", "GST rate % on your products (e.g. 3 or 12 — ask your CA)", "number"], ["default_hsn", "Default HSN code"], ["invoice_prefix", "Invoice number prefix"], ["store_state", "Business state (for CGST/SGST vs IGST)"], ["store_pincode", "Pickup / warehouse PIN code", "text"], ["store_address", "Business / warehouse address (printed on invoices & packing slips)", "textarea"], ["invoice_footer", "Invoice footer note"]]],
  ["We are also available on", [["meesho_url", "Meesho store link (https://…) — empty hides it"], ["meesho_logo", "Meesho logo (optional)", "media"], ["flipkart_url", "Flipkart store link"], ["flipkart_logo", "Flipkart logo (optional)", "media"], ["amazon_url", "Amazon store link"], ["amazon_logo", "Amazon logo (optional)", "media"], ["instagram_url", "Instagram profile link"], ["instagram_logo", "Instagram logo (optional)", "media"], ["facebook_url", "Facebook URL"], ["youtube_url", "YouTube URL"]]],
  ["Announcement bar", [["announcement", "Text (separate messages with •). A running campaign's announcement replaces this.", "textarea"]]],
  ["Shipping & payments", [["shipping_fee", "Shipping fee ₹", "number"], ["free_shipping_threshold", "Free shipping above ₹", "number"], ["cod_enabled", "Cash on Delivery", "bool"], ["cod_fee", "COD fee ₹", "number"], ["cod_max_order", "Max order value for COD ₹", "number"], ["online_payment_enabled", "Online payments (Razorpay Checkout)", "bool"], ["upi_qr_enabled", "UPI QR payments (needs RAZORPAY_QR_ENABLED=true)", "bool"], ["dispatch_days", "Dispatch time (days)"], ["delivery_days", "Delivery time (days)"]]],
  ["Cancellations & returns", [["return_window_days", "Return window after delivery (days)", "number"], ["cancel_until_status", "Customers can cancel until", "select", [["confirmed", "Order placed"], ["processing", "Processing"], ["packed", "Packed (before AWB)"]]]]],
  ["Gift packaging", [["gift_wrap_enabled", "Offer gift packaging at checkout", "bool"], ["gift_wrap_fee", "Gift packaging charge ₹ (0 = free)", "number"], ["gift_wrap_image", "Gift packaging photo", "media"]]],
  ["BerryClub rewards", [["rewards_enabled", "BerryClub stamps enabled", "bool"], ["reward_min_order", "Minimum order value for a stamp ₹", "number"], ["reward_stamps_needed", "Stamps needed for a voucher", "number"], ["reward_voucher_type", "Voucher type", "select", [["flat", "Flat ₹ off"], ["percent", "Percent off"]]], ["reward_voucher_value", "Voucher value (₹ or %)", "number"], ["reward_voucher_max", "Max discount for % vouchers ₹", "number"], ["reward_voucher_min_order", "Voucher minimum order ₹", "number"], ["reward_voucher_validity_days", "Voucher validity (days)", "number"], ["berryclub_tagline", "BerryClub tagline on home page"], ["berryclub_welcome_coupon", "Welcome coupon code shown as a member benefit"]]],
  ["Reviews", [["reviews_require_approval", "New reviews need approval before they appear", "bool"]]],
  ["Shiprocket", [["shiprocket_auto_sync", "Send new paid/COD orders to Shiprocket automatically", "bool"], ["shiprocket_pickup_location", "Pickup location nickname (exactly as in Shiprocket → Settings → Pickup Addresses)"], ["shiprocket_default_weight_grams", "Default item weight (g)", "number"], ["shiprocket_length_cm", "Box length (cm)", "number"], ["shiprocket_breadth_cm", "Box breadth (cm)", "number"], ["shiprocket_height_cm", "Box height (cm)", "number"]]],
  ["WhatsApp order updates", [["whatsapp_order_template", "Approved template name for order updates (variables: {{1}} name, {{2}} order no., {{3}} status)"], ["whatsapp_template_language", "Template language code (e.g. en, en_US)"]]],
];

export function SettingsPage() {
  useTitle("Settings · Admin");
  const { data } = useApi("/admin/settings");
  const { refresh } = useStore();
  const toast = useToast();
  const [f, setF] = useState(null);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [testing, setTesting] = useState(false);
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return <PageLoader />;
  const save = async (e) => {
    e.preventDefault();
    try { const s = await api("/admin/settings", { method: "PUT", body: f }); setF(s); refresh(); toast("Settings saved"); } catch (e2) { toast(e2.message, "error"); }
  };
  const changePw = async (e) => {
    e.preventDefault();
    try { await api("/admin/password", { method: "PUT", body: pw }); toast("Password changed. Other sessions signed out."); setPw({ currentPassword: "", newPassword: "" }); } catch (e2) { toast(e2.message, "error"); }
  };
  const test = async () => {
    setTesting(true);
    try {
      const r = await api("/admin/test-notification", { method: "POST" });
      toast(`${r.email ? `Test email sent to ${r.sentTo.join(", ")}` : `Email not sent${r.emailError ? `: ${r.emailError}` : ""}`} · ${r.telegram ? "Telegram sent" : "Telegram not configured"}`, r.email ? "success" : "error");
    } catch (e) { toast(e.message, "error"); }
    setTesting(false);
  };
  return (
    <div>
      <AdminTitle title="Settings" action={<button onClick={test} className="btn btn-sm bg-white ring-1 ring-line" disabled={testing}><Send size={15} /> Send test notification</button>} />
      <form onSubmit={save} className="space-y-6">
        {GROUPS.map(([title, fields]) => (
          <Card key={title} className="p-5">
            <p className="font-semibold mb-4">{title}</p>
            <div className="grid sm:grid-cols-2 gap-4">
              {fields.map(([k, label, type, opts]) => (
                <div key={k} className={type === "textarea" ? "sm:col-span-2" : ""}>
                  {type === "bool" ? (
                    <label className="flex items-center gap-2 text-sm font-medium pt-6"><input type="checkbox" className="accent-berry w-4 h-4" checked={f[k] === "true"} onChange={e => setF({ ...f, [k]: e.target.checked ? "true" : "false" })} /> {label}</label>
                  ) : type === "media" ? (
                    <MediaField label={label} value={f[k]} onChange={v => setF({ ...f, [k]: v })} />
                  ) : (
                    <>
                      <label className="label" htmlFor={`s-${k}`}>{label}</label>
                      {type === "textarea" ? <textarea id={`s-${k}`} rows={2} className="input" value={f[k] || ""} onChange={e => setF({ ...f, [k]: e.target.value })} />
                        : type === "select" ? <select id={`s-${k}`} className="input" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                        : <input id={`s-${k}`} type={type || "text"} className="input" value={f[k] || ""} onChange={e => setF({ ...f, [k]: e.target.value })} />}
                    </>
                  )}
                </div>
              ))}
            </div>
          </Card>
        ))}
        <div className="sticky bottom-0 py-3 bg-[#f7f4f8]/90 backdrop-blur flex justify-end"><button className="btn btn-primary">Save settings</button></div>
      </form>
      <Card className="p-5 mt-8">
        <p className="font-semibold mb-4">Change admin password</p>
        <form onSubmit={changePw} className="grid sm:grid-cols-[1fr_1fr_auto] gap-3">
          <input type="password" className="input" placeholder="Current password" autoComplete="current-password" required value={pw.currentPassword} onChange={e => setPw({ ...pw, currentPassword: e.target.value })} />
          <input type="password" className="input" placeholder="New password (10+ chars, letters & numbers)" autoComplete="new-password" required minLength={10} value={pw.newPassword} onChange={e => setPw({ ...pw, newPassword: e.target.value })} />
          <button className="btn btn-dark">Update</button>
        </form>
        <p className="text-xs text-muted mt-3">Payment keys, Shiprocket login, SMS, WhatsApp and email passwords are configured in <code>backend/.env</code> (see SETUP_GUIDE.md) — they're secrets, so they're never editable or visible here.</p>
      </Card>
    </div>
  );
}

// ─── Activity log ────────────────────────────────────────────────────
export function AuditLog() {
  useTitle("Activity log · Admin");
  const { data } = useApi("/admin/audit");
  if (!data) return <PageLoader />;
  return (
    <div>
      <AdminTitle title="Activity log" subtitle="Sensitive admin actions (last 300)" />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="bg-blush/60 text-xs text-muted uppercase tracking-wide"><tr><th className="text-left px-4 py-3">When</th><th className="text-left px-3">Admin</th><th className="text-left px-3">Action</th><th className="text-left px-3">Item</th><th className="text-left px-4">Detail</th></tr></thead>
          <tbody>{data.map(a => <tr key={a.id} className="border-t border-line"><td className="px-4 py-2 text-muted whitespace-nowrap">{fmtDate(a.created_at, true)}</td><td className="px-3">{a.admin_email}</td><td className="px-3 font-medium">{a.action.replace(/_/g, " ")}</td><td className="px-3">{a.entity} {a.entity_id}</td><td className="px-4 text-muted">{a.detail}</td></tr>)}</tbody>
        </table>
      </Card>
    </div>
  );
}

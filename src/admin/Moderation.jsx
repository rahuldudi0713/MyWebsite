import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, X, Trash2, BadgeCheck, Undo2, ExternalLink } from "lucide-react";
import { api, img } from "../lib/api";
import { useApi, useTitle } from "../lib/hooks";
import { fmtDate, inr } from "../lib/format";
import { Badge, PageLoader, Stars } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { AdminTitle, Card, PrivateImage } from "./ui";

const RV_STYLE = { pending: "bg-amber-50 text-amber-700 ring-amber-200", approved: "bg-emerald-50 text-emerald-700 ring-emerald-200", rejected: "bg-rose-50 text-rose-700 ring-rose-200" };

export function ReviewsAdmin() {
  useTitle("Reviews · Admin");
  const [status, setStatus] = useState("pending");
  const { data, reload } = useApi(`/admin/reviews?status=${status}`);
  const toast = useToast();
  const act = async (r, s) => { try { await api(`/admin/reviews/${r.id}`, { method: "PATCH", body: { status: s } }); toast(`Review ${s}`); reload(); } catch (e) { toast(e.message, "error"); } };
  const del = async (r) => { if (window.confirm("Delete this review and its photos?")) { await api(`/admin/reviews/${r.id}`, { method: "DELETE" }); reload(); } };
  return (
    <div>
      <AdminTitle title="Customer reviews" subtitle="Approve reviews before they appear. Product ratings update automatically." />
      <div className="flex gap-2 mb-4">{[["pending", "Waiting"], ["approved", "Published"], ["rejected", "Rejected"], ["", "All"]].map(([k, l]) => <button key={k || "all"} onClick={() => setStatus(k)} className={`btn btn-sm ${status === k ? "btn-dark" : "bg-white ring-1 ring-line text-ink"}`}>{l}</button>)}</div>
      {!data ? <PageLoader /> : data.length === 0 ? <Card className="p-10 text-center text-sm text-muted">No reviews here.</Card> : (
        <div className="space-y-3">
          {data.map(r => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link to={`/product/${r.product_slug}`} target="_blank" className="font-semibold hover:text-berry inline-flex items-center gap-1">{r.product_name} <ExternalLink size={12} /></Link>
                  <div className="flex items-center gap-2 mt-1"><Stars value={r.rating} size={15} /><Badge className={RV_STYLE[r.status]}>{r.status}</Badge>{r.order_id && <span className="text-xs text-success flex items-center gap-1"><BadgeCheck size={13} /> Verified purchase</span>}</div>
                </div>
                <p className="text-xs text-muted">{r.display_name} · {r.user_email || r.user_phone} · {fmtDate(r.created_at, true)}</p>
              </div>
              {r.title && <p className="font-medium mt-3">{r.title}</p>}
              <p className="text-sm mt-1 whitespace-pre-wrap">{r.comment}</p>
              {r.images.length > 0 && <div className="flex gap-2 mt-3">{r.images.map(u => <a key={u} href={img(u)} target="_blank" rel="noreferrer"><img src={img(u)} alt="" className="w-20 h-20 rounded-lg object-cover ring-1 ring-line" /></a>)}</div>}
              <div className="flex gap-2 mt-4">
                {r.status !== "approved" && <button onClick={() => act(r, "approved")} className="btn btn-sm bg-emerald-600 text-white"><Check size={14} /> Approve</button>}
                {r.status !== "rejected" && <button onClick={() => act(r, "rejected")} className="btn btn-sm bg-white ring-1 ring-line"><X size={14} /> Reject</button>}
                <button onClick={() => del(r)} className="btn btn-sm text-rose-600 ring-1 ring-rose-200 bg-rose-50 ml-auto"><Trash2 size={14} /> Delete</button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

const RT_STYLE = { requested: "bg-amber-50 text-amber-700 ring-amber-200", approved: "bg-sky-50 text-sky-700 ring-sky-200", received: "bg-violet-50 text-violet-700 ring-violet-200", refunded: "bg-emerald-50 text-emerald-700 ring-emerald-200", rejected: "bg-rose-50 text-rose-700 ring-rose-200" };

export function ReturnsAdmin() {
  useTitle("Returns · Admin");
  const [status, setStatus] = useState("open");
  const { data } = useApi(`/admin/returns?status=${status}`);
  return (
    <div>
      <AdminTitle title="Returns & refunds" subtitle="Open a return to approve, mark received, refund or reject it." />
      <div className="flex gap-2 mb-4 overflow-x-auto scrollbar-hide">{[["open", "Open"], ["requested", "New"], ["approved", "Approved"], ["received", "Received"], ["refunded", "Refunded"], ["rejected", "Rejected"], ["all", "All"]].map(([k, l]) => <button key={k} onClick={() => setStatus(k)} className={`btn btn-sm shrink-0 ${status === k ? "btn-dark" : "bg-white ring-1 ring-line text-ink"}`}>{l}</button>)}</div>
      {!data ? <PageLoader /> : data.length === 0 ? <Card className="p-10 text-center text-sm text-muted"><Undo2 className="mx-auto mb-2 text-muted" />No returns here.</Card> : (
        <Card className="divide-y divide-line">
          {data.map(r => (
            <Link key={r.id} to={`/admin/orders/${r.order_id}`} className="flex flex-wrap items-center gap-4 p-4 hover:bg-blush/40">
              <div className="flex-1 min-w-[200px]"><p className="font-semibold">{r.order_number} · {r.customer_name}</p><p className="text-sm text-muted">{r.reason}{r.comments && ` — ${r.comments.slice(0, 80)}`}</p></div>
              {r.images.length > 0 && <div className="flex gap-1">{r.images.slice(0, 3).map(n => <PrivateImage key={n} path={`/admin/files/returns/${n}`} className="w-10 h-10 rounded object-cover" />)}</div>}
              <p className="text-sm font-medium">{inr(r.total)} · {r.payment_method === "cod" ? "COD" : "Prepaid"}</p>
              <Badge className={RT_STYLE[r.status]}>{r.status}</Badge>
              <p className="text-xs text-muted w-24 text-right">{fmtDate(r.created_at)}</p>
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}

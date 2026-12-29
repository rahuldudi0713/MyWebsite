import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Search, Download, ChevronLeft, ChevronRight, Copy, Printer, MessageCircle, Phone, Mail, Truck, RefreshCw, FileText, PackageCheck, Tag, ExternalLink, AlertTriangle, IndianRupee, Gift, Undo2, CalendarClock } from "lucide-react";
import { api, img, API_BASE, getToken } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { inr, fmtDate, STATUS_LABEL, STATUS_STYLE, PAYMENT_STYLE, PAYMENT_LABEL, METHOD_LABEL } from "../lib/format";
import { Badge, PageLoader, Spinner, ErrorBox } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { AdminTitle, Card, Modal, PrivateImage } from "./ui";

const TABS = [["all", "All"], ["confirmed", "New"], ["processing", "Processing"], ["packed", "Packed"], ["shipped", "Shipped"], ["out_for_delivery", "Out for delivery"], ["delivered", "Delivered"], ["return_requested", "Returns"], ["cancelled", "Cancelled"], ["refund_pending", "Refunds due"], ["pending", "Unpaid / abandoned"]];
const SHIP = [["", "All shipments"], ["not_synced", "Not sent to Shiprocket"], ["sync_failed", "Sync failed"], ["awaiting_awb", "Awaiting AWB"], ["in_transit", "In transit"], ["delivery_issue", "Delivery issues"]];

export function OrdersList({ shipments = false }) {
  useTitle(shipments ? "Shipments · Admin" : "Orders · Admin");
  const [params, setParams] = useSearchParams();
  const status = params.get("status") || (shipments ? "active" : "all");
  const page = Number(params.get("page") || 1);
  const payment = params.get("payment") || "all";
  const ship = params.get("ship") || "";
  const [q, setQ] = useState(params.get("q") || "");
  const [data, setData] = useState(null);
  const toast = useToast();

  useEffect(() => {
    setData(null);
    api(`/admin/orders?status=${status}&page=${page}&payment=${payment}&ship=${ship}&q=${encodeURIComponent(params.get("q") || "")}`).then(setData).catch(e => toast(e.message, "error"));
  }, [status, page, payment, ship, params, toast]);

  const set = (k, v) => { const n = new URLSearchParams(params); v && v !== "all" ? n.set(k, v) : n.delete(k); if (k !== "page") n.delete("page"); setParams(n); };

  const exportCsv = async () => {
    const r = await fetch(`${API_BASE}/api/admin/orders/export.csv`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) return toast("Export failed", "error");
    const blob = await r.blob();
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `orders-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <AdminTitle title={shipments ? "Shipments" : "Orders"} subtitle={shipments ? "Shiprocket sync, AWB, labels and tracking" : "Every order placed on your store"} action={!shipments && <button onClick={exportCsv} className="btn btn-sm bg-white ring-1 ring-line"><Download size={15} /> Export CSV</button>} />
      {shipments ? (
        <div className="flex gap-1.5 overflow-x-auto scrollbar-hide mb-4">
          {SHIP.map(([k, l]) => <button key={k || "all"} onClick={() => set("ship", k)} className={`btn btn-sm shrink-0 ${ship === k ? "btn-dark" : "bg-white ring-1 ring-line text-ink"}`}>{l}</button>)}
        </div>
      ) : (
        <div className="flex gap-1.5 overflow-x-auto scrollbar-hide mb-4">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => set("status", k)} className={`btn btn-sm shrink-0 ${status === k ? "btn-dark" : "bg-white ring-1 ring-line text-ink"}`}>
              {l}{data?.counts && k !== "all" && data.counts[k] ? <span className={`ml-1 text-[10px] rounded-full px-1.5 ${status === k ? "bg-white/20" : "bg-lavender"}`}>{data.counts[k]}</span> : null}
            </button>
          ))}
        </div>
      )}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap gap-2 p-4 border-b border-line">
          <form onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }} className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search order no., name, phone, email, AWB" className="input !pl-9 !py-2" />
          </form>
          <select value={payment} onChange={e => set("payment", e.target.value)} className="input !w-auto !py-2">
            <option value="all">All payments</option><option value="online">Prepaid (Razorpay)</option><option value="upi_qr">UPI QR</option><option value="cod">COD</option>
          </select>
          {shipments && <select value={status} onChange={e => set("status", e.target.value)} className="input !w-auto !py-2"><option value="active">Open orders</option><option value="all">All</option><option value="delivered">Delivered</option></select>}
        </div>
        {!data ? <div className="p-10 grid place-items-center"><Spinner className="text-berry" /></div> : data.orders.length === 0 ? (
          <p className="p-10 text-center text-muted text-sm">No orders here.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead className="bg-blush/60 text-xs text-muted uppercase tracking-wide">
                <tr><th className="text-left px-4 py-3 font-semibold">Order</th><th className="text-left px-3 font-semibold">Customer</th><th className="text-left px-3 font-semibold">Items</th><th className="text-left px-3 font-semibold">Total</th><th className="text-left px-3 font-semibold">Payment</th><th className="text-left px-3 font-semibold">{shipments ? "Shipment" : "Status"}</th></tr>
              </thead>
              <tbody>
                {data.orders.map(o => (
                  <tr key={o.id} className="border-t border-line hover:bg-blush/40">
                    <td className="px-4 py-3"><Link to={`/admin/orders/${o.id}`} className="font-semibold text-plum hover:text-berry">{o.orderNumber}</Link><p className="text-xs text-muted">{fmtDate(o.createdAt, true)}</p>{o.giftWrap && <Gift size={13} className="text-gold-dark inline" />}</td>
                    <td className="px-3 py-3"><p className="font-medium">{o.customer.name}</p><p className="text-xs text-muted">{o.customer.phone} · {o.address.city}</p></td>
                    <td className="px-3 py-3">
                      <div className="flex -space-x-2">{o.items.slice(0, 4).map(i => <img key={i.id} src={img(i.image)} alt="" title={`${i.name} × ${i.qty}`} className="w-8 h-8 rounded-full object-cover ring-2 ring-white" />)}</div>
                      <p className="text-xs text-muted mt-1">{o.items.reduce((a, i) => a + i.qty, 0)} item(s)</p>
                    </td>
                    <td className="px-3 py-3 font-semibold">{inr(o.total)}</td>
                    <td className="px-3 py-3"><Badge className={PAYMENT_STYLE[o.paymentStatus]}>{o.paymentMethod === "cod" ? "COD" : o.paymentMethod === "upi_qr" ? "UPI QR" : "Prepaid"} · {PAYMENT_LABEL[o.paymentStatus]}</Badge></td>
                    <td className="px-3 py-3">
                      {shipments ? (
                        <div className="text-xs">
                          <p className={o.shipment.syncState === "failed" ? "text-rose-600 font-semibold" : "font-medium"}>{o.shipment.awb ? `AWB ${o.shipment.awb}` : o.shipment.srOrderId ? "Synced · no AWB" : o.shipment.syncState === "failed" ? "Sync failed" : "Not synced"}</p>
                          <p className="text-muted">{o.shipment.status || o.courier || ""}</p>
                        </div>
                      ) : <Badge className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.pages > 1 && (
          <div className="flex items-center justify-between p-4 border-t border-line text-sm">
            <span className="text-muted">Page {data.page} of {data.pages} · {data.total} orders</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => set("page", String(page - 1))} className="btn btn-sm bg-white ring-1 ring-line" aria-label="Previous page"><ChevronLeft size={15} /></button>
              <button disabled={page >= data.pages} onClick={() => set("page", String(page + 1))} className="btn btn-sm bg-white ring-1 ring-line" aria-label="Next page"><ChevronRight size={15} /></button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

const NEXT = { pending: "confirmed", confirmed: "processing", processing: "packed", packed: "shipped", shipped: "out_for_delivery", out_for_delivery: "delivered" };

const SrButton = ({ k, busy, children, className, ...p }) => <button disabled={!!busy} {...p} className={`btn btn-sm ${className || "bg-white ring-1 ring-line text-ink"}`}>{busy === k ? <Spinner size={14} /> : children}</button>;

function ShiprocketPanel({ o, setO }) {
  const toast = useToast();
  const [busy, setBusy] = useState("");
  const [couriers, setCouriers] = useState(null);
  const [courierId, setCourierId] = useState("");
  const sh = o.shipment;
  const run = async (key, path, method = "POST", body) => {
    setBusy(key);
    try {
      const r = await api(`/admin/orders/${o.id}/shiprocket/${path}`, { method, body });
      if (r.couriers) { setCouriers(r); setCourierId(String(r.recommended || r.couriers[0]?.id || "")); }
      else { setO(r); toast("Done"); }
    } catch (e) { toast(e.message, "error"); }
    setBusy("");
  };
  const done = ["cancelled", "pending"].includes(o.status);
  return (
    <Card className="p-5 no-print">
      <div className="flex items-center justify-between mb-3"><p className="font-semibold flex items-center gap-2"><Truck size={17} className="text-berry" /> Shiprocket</p>{sh.syncState === "synced" && <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">Synced</Badge>}{sh.syncState === "failed" && <Badge className="bg-rose-50 text-rose-700 ring-rose-200">Sync failed</Badge>}</div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {[["Shiprocket order", sh.srOrderId], ["Shipment ID", sh.shipmentId], ["AWB", sh.awb], ["Courier", o.courier], ["Status", sh.status], ["Label", sh.labelUrl ? "Available" : "—"]].map(([k, v]) => (
          <div key={k}><dt className="text-[11px] text-muted uppercase tracking-wide">{k}</dt><dd className="font-medium break-all">{v || "—"}</dd></div>
        ))}
      </dl>
      {sh.error && sh.syncState === "failed" && <div className="mt-3"><ErrorBox><AlertTriangle size={14} className="inline -mt-0.5 mr-1" />{sh.error}</ErrorBox></div>}
      <div className="flex flex-wrap gap-2 mt-4">
        {!sh.srOrderId && !done && <SrButton busy={busy} k="sync" onClick={() => run("sync", "sync")} className="btn-primary">{sh.syncState === "failed" ? <><RefreshCw size={14} /> Retry sync</> : <><Truck size={14} /> Send to Shiprocket</>}</SrButton>}
        {sh.shipmentId && !sh.awb && !done && <SrButton busy={busy} k="couriers" onClick={() => run("couriers", "couriers", "GET")}><Tag size={14} /> Choose courier & generate AWB</SrButton>}
        {sh.awb && <SrButton busy={busy} k="label" onClick={() => run("label", "label")}><FileText size={14} /> {sh.labelUrl ? "Regenerate label" : "Generate label"}</SrButton>}
        {sh.labelUrl && <a href={sh.labelUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-dark"><Printer size={14} /> Print / download label</a>}
        {sh.awb && !sh.pickupScheduledAt && !["shipped", "out_for_delivery", "delivered"].includes(o.status) && <SrButton busy={busy} k="pickup" onClick={() => run("pickup", "pickup")}><CalendarClock size={14} /> Request pickup</SrButton>}
        {sh.awb && <SrButton busy={busy} k="track" onClick={() => run("track", "track")}><RefreshCw size={14} /> Refresh tracking</SrButton>}
        {sh.srOrderId && !sh.awb && o.status !== "cancelled" && <SrButton busy={busy} k="cancel" onClick={() => window.confirm("Cancel this shipment in Shiprocket?") && run("cancel", "cancel")} className="text-rose-600 ring-1 ring-rose-200 bg-rose-50">Cancel shipment</SrButton>}
      </div>
      {couriers && !sh.awb && (
        <div className="mt-4 rounded-xl ring-1 ring-line p-3 animate-fade-up">
          {couriers.couriers.length === 0 ? <p className="text-sm text-muted">No courier services this PIN code for this order.</p> : (
            <>
              <label className="label" htmlFor="cr">Courier partner</label>
              <select id="cr" className="input input-sm" value={courierId} onChange={e => setCourierId(e.target.value)}>
                {couriers.couriers.map(c => <option key={c.id} value={c.id}>{c.name} — ₹{c.rate} · ETA {c.etd || "?"}{String(c.id) === String(couriers.recommended) ? " · Recommended" : ""}</option>)}
              </select>
              <SrButton busy={busy} k="awb" onClick={() => run("awb", "awb", "POST", { courierId })} className="btn-primary mt-3"><PackageCheck size={14} /> Generate AWB</SrButton>
            </>
          )}
        </div>
      )}
      {o.shipmentEvents?.length > 0 && (
        <details className="mt-4">
          <summary className="text-sm font-medium cursor-pointer">Tracking events ({o.shipmentEvents.length})</summary>
          <ol className="mt-2 space-y-1.5 text-xs max-h-60 overflow-y-auto">
            {o.shipmentEvents.map((e, i) => <li key={i} className="flex gap-2"><span className="text-muted shrink-0 w-28">{e.event_time || fmtDate(e.created_at, true)}</span><span><b>{e.status}</b>{e.location && ` · ${e.location}`}{e.activity && e.activity !== e.status && ` — ${e.activity}`} <span className="text-muted">({e.source})</span></span></li>)}
          </ol>
        </details>
      )}
    </Card>
  );
}

function ReturnPanel({ o, reload }) {
  const r = o.returnRequest;
  const toast = useToast();
  const [note, setNote] = useState("");
  if (!r) return null;
  const act = async (status) => {
    try { await api(`/admin/returns/${r.id}`, { method: "PATCH", body: { status, adminNote: note } }); toast(`Return ${status}`); reload(); }
    catch (e) { toast(e.message, "error"); }
  };
  return (
    <Card className="p-5 ring-2 !ring-orange-200">
      <p className="font-semibold flex items-center gap-2"><Undo2 size={17} className="text-orange-600" /> Return request · <span className="capitalize">{r.status}</span></p>
      <p className="text-sm mt-2"><b>Reason:</b> {r.reason}</p>
      {r.comments && <p className="text-sm mt-1 whitespace-pre-wrap">{r.comments}</p>}
      {r.images.length > 0 && <div className="flex gap-2 mt-3">{r.images.map(n => <PrivateImage key={n} path={`/admin/files/returns/${n}`} className="w-20 h-20 rounded-lg object-cover ring-1 ring-line" />)}</div>}
      {r.admin_note && <p className="text-xs text-muted mt-2">Note: {r.admin_note}</p>}
      {!["rejected", "refunded"].includes(r.status) && (
        <div className="mt-4 space-y-2 no-print">
          <input className="input input-sm" value={note} onChange={e => setNote(e.target.value)} placeholder="Note for the customer (optional)" />
          <div className="flex flex-wrap gap-2">
            {r.status === "requested" && <button onClick={() => act("approved")} className="btn btn-sm btn-primary">Approve</button>}
            {r.status === "approved" && <button onClick={() => act("received")} className="btn btn-sm bg-white ring-1 ring-line">Mark item received</button>}
            {["approved", "received"].includes(r.status) && <button onClick={() => window.confirm(o.paymentMethod === "cod" ? "Mark refunded? (COD: send the refund to the customer's bank/UPI manually first)" : "Mark as refunded? Use 'Refund via Razorpay' first if you haven't.") && act("refunded")} className="btn btn-sm bg-emerald-600 text-white">Mark refunded</button>}
            {["requested", "approved"].includes(r.status) && <button onClick={() => act("rejected")} className="btn btn-sm text-rose-600 ring-1 ring-rose-200 bg-rose-50">Reject</button>}
          </div>
        </div>
      )}
    </Card>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [o, setO] = useState(null);
  const [f, setF] = useState({});
  const [saving, setSaving] = useState(false);
  const [notify, setNotify] = useState(true);
  const [refund, setRefund] = useState(null);
  useTitle(o ? `${o.orderNumber} · Admin` : "Order · Admin");

  const load = () => api(`/admin/orders/${id}`).then(x => { setO(x); setF({ courier: x.courier, trackingNumber: x.trackingNumber, trackingUrl: x.trackingUrl, adminNote: x.adminNote || "" }); }).catch(e => toast(e.message, "error"));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!o) return <PageLoader />;

  const save = async (patch) => {
    setSaving(true);
    try {
      const x = await api(`/admin/orders/${o.id}`, { method: "PATCH", body: { ...patch, notifyCustomer: notify } });
      setO(x); toast(patch.status ? `Marked as ${STATUS_LABEL[patch.status]}` : "Saved");
    } catch (e) { toast(e.message, "error"); }
    setSaving(false);
  };
  const setStatus = (status) => {
    if (status === "shipped" && !f.trackingNumber && !o.shipment.awb && !window.confirm("No tracking number added. Mark as shipped anyway?")) return;
    if (status === "cancelled" && !window.confirm(`Cancel order ${o.orderNumber}? Stock will be restored.${o.paymentStatus === "paid" ? "\n\nThis order was PAID — refund it with the 'Refund' button afterwards." : ""}${o.shipment.awb ? "\n\nIt already has an AWB — cancel the shipment in Shiprocket too." : ""}`)) return;
    save({ status, ...f });
  };
  const doRefund = async () => {
    try { setO(await api(`/admin/orders/${o.id}/refund`, { method: "POST", body: { amount: Number(refund) } })); toast("Refund initiated"); setRefund(null); }
    catch (e) { toast(e.message, "error"); }
  };
  const a = o.address;
  const addr = `${o.customer.name}\n${a.line1}${a.line2 ? ", " + a.line2 : ""}${a.landmark ? ", near " + a.landmark : ""}\n${a.city}, ${a.state} - ${a.pincode}\nPhone: ${o.customer.phone}`;
  const copy = async () => { await navigator.clipboard.writeText(addr); toast("Address copied"); };
  const wa = `https://wa.me/91${o.customer.phone}?text=${encodeURIComponent(`Hi ${o.customer.name.split(" ")[0]}, this is Berry Blush regarding your order ${o.orderNumber} 💖`)}`;
  const canRefund = o.razorpayPaymentId && ["paid", "refund_pending"].includes(o.paymentStatus);

  return (
    <div>
      <Link to="/admin/orders" className="inline-flex items-center gap-1 text-sm text-muted hover:text-berry mb-3"><ChevronLeft size={16} /> All orders</Link>
      <AdminTitle
        title={<span className="flex flex-wrap items-center gap-3">{o.orderNumber} <Badge className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</Badge> <Badge className={PAYMENT_STYLE[o.paymentStatus]}>{METHOD_LABEL[o.paymentMethod]} · {PAYMENT_LABEL[o.paymentStatus]}</Badge></span>}
        subtitle={`Placed ${fmtDate(o.createdAt, true)}${o.invoiceNumber ? ` · Invoice ${o.invoiceNumber}` : ""}`}
        action={
          <div className="flex flex-wrap gap-2">
            <a href={`/admin/print/invoice/${o.id}`} target="_blank" rel="noreferrer" className="btn btn-sm bg-white ring-1 ring-line"><FileText size={15} /> Print invoice</a>
            <a href={`/admin/print/packing-slip/${o.id}`} target="_blank" rel="noreferrer" className="btn btn-sm bg-white ring-1 ring-line"><Printer size={15} /> Print packing slip</a>
            {o.shipment.labelUrl ? <a href={o.shipment.labelUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-dark"><Truck size={15} /> Print shipping label</a>
              : <span className="btn btn-sm bg-white ring-1 ring-line opacity-50 cursor-not-allowed" title="Generate an AWB and label in the Shiprocket panel first"><Truck size={15} /> Shipping label</span>}
          </div>
        }
      />

      <div className="grid xl:grid-cols-[1.5fr_1fr] gap-6">
        <div className="space-y-6">
          <ReturnPanel o={o} reload={load} />
          {o.paymentStatus === "refund_pending" && <div className="rounded-xl bg-orange-50 ring-1 ring-orange-200 p-4 text-sm text-orange-800 flex items-center gap-2"><AlertTriangle size={16} /> Refund due on this order.</div>}
          <Card className="p-5">
            <p className="font-semibold mb-3">Items</p>
            <ul className="divide-y divide-line">
              {o.items.map(i => (
                <li key={i.id} className="flex items-center gap-3 py-3">
                  <img src={img(i.image)} alt="" className="w-14 h-14 rounded-lg object-cover" />
                  <div className="flex-1"><p className="font-medium text-sm">{i.name}</p><p className="text-xs text-muted">{i.sku && `SKU ${i.sku} · `}{inr(i.price)} × {i.qty}</p></div>
                  <p className="font-semibold text-sm">{inr(i.price * i.qty)}</p>
                </li>
              ))}
            </ul>
            <dl className="mt-3 pt-3 border-t border-line text-sm space-y-1.5 max-w-xs ml-auto">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{inr(o.subtotal)}</dd></div>
              {o.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount ({o.couponCode})</dt><dd className="text-success">− {inr(o.discount)}</dd></div>}
              {o.voucherDiscount > 0 && <div className="flex justify-between"><dt className="text-muted">Voucher ({o.voucherCode})</dt><dd className="text-success">− {inr(o.voucherDiscount)}</dd></div>}
              {o.giftWrap && <div className="flex justify-between"><dt className="text-muted">Gift packaging</dt><dd>{inr(o.giftFee)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd>{inr(o.shippingFee)}</dd></div>
              {o.codFee > 0 && <div className="flex justify-between"><dt className="text-muted">COD fee</dt><dd>{inr(o.codFee)}</dd></div>}
              <div className="flex justify-between font-bold text-base pt-1"><dt>{o.paymentMethod === "cod" ? "Collect on delivery" : "Total paid"}</dt><dd>{inr(o.total)}</dd></div>
            </dl>
            {o.giftWrap && <div className="mt-4 rounded-xl bg-ivory ring-1 ring-gold/40 p-3 text-sm"><b className="flex items-center gap-1.5"><Gift size={15} className="text-gold-dark" /> Gift packaging requested</b>{o.giftMessage ? <p className="mt-1 italic">“{o.giftMessage}”</p> : <p className="text-muted text-xs mt-1">No message</p>}</div>}
            {o.notes && <div className="mt-3 rounded-xl bg-amber-50 ring-1 ring-amber-200 p-3 text-sm"><b>Customer note:</b> {o.notes}</div>}
          </Card>

          <Card className="p-5">
            <p className="font-semibold mb-4">Update order</p>
            <div className="flex flex-wrap gap-2 mb-5">
              {NEXT[o.status] && <button disabled={saving} onClick={() => setStatus(NEXT[o.status])} className="btn btn-primary btn-sm">Mark as {STATUS_LABEL[NEXT[o.status]]}</button>}
              {["confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered"].filter(s => s !== o.status && s !== NEXT[o.status]).map(s => (
                <button key={s} disabled={saving} onClick={() => setStatus(s)} className="btn btn-sm bg-white ring-1 ring-line text-ink">{STATUS_LABEL[s]}</button>
              ))}
              {o.status !== "cancelled" && <button disabled={saving} onClick={() => setStatus("cancelled")} className="btn btn-sm text-rose-600 ring-1 ring-rose-200 bg-rose-50">Cancel order</button>}
            </div>
            <label className="flex items-center gap-2 text-sm mb-5"><input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} className="accent-berry w-4 h-4" /> Notify the customer when status changes</label>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="label">Courier (manual)</label><input className="input" list="couriers" value={f.courier || ""} onChange={e => setF({ ...f, courier: e.target.value })} placeholder="Filled automatically by Shiprocket" />
                <datalist id="couriers">{["Delhivery", "Blue Dart", "DTDC", "Ecom Express", "XpressBees", "India Post", "Ekart", "Shadowfax"].map(c => <option key={c} value={c} />)}</datalist></div>
              <div><label className="label">Tracking number (AWB)</label><input className="input" value={f.trackingNumber || ""} onChange={e => setF({ ...f, trackingNumber: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className="label">Tracking link (https)</label><input className="input" value={f.trackingUrl || ""} onChange={e => setF({ ...f, trackingUrl: e.target.value })} placeholder="https://…" /></div>
              <div className="sm:col-span-2"><label className="label">Private note (only admins see this)</label><textarea rows={2} className="input resize-none" value={f.adminNote || ""} onChange={e => setF({ ...f, adminNote: e.target.value })} /></div>
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              <button disabled={saving} onClick={() => save(f)} className="btn btn-dark btn-sm">{saving ? <Spinner size={14} /> : "Save details"}</button>
              {o.paymentMethod === "cod" && o.paymentStatus !== "paid" && o.status === "delivered" && <button onClick={() => save({ paymentStatus: "paid" })} className="btn btn-sm bg-emerald-600 text-white">Mark COD as collected</button>}
              {canRefund && <button onClick={() => setRefund(String(o.total))} className="btn btn-sm bg-white ring-1 ring-line"><IndianRupee size={14} /> Refund via Razorpay</button>}
              {!canRefund && o.paymentStatus === "refund_pending" && <button onClick={() => window.confirm("Confirm you've refunded this customer outside the website?") && save({ paymentStatus: "refunded" })} className="btn btn-sm bg-white ring-1 ring-line">Mark as refunded</button>}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-center justify-between mb-2"><p className="font-semibold">Ship to</p><button onClick={copy} className="text-xs text-berry flex items-center gap-1"><Copy size={13} /> Copy</button></div>
            <p className="text-sm whitespace-pre-line leading-relaxed">{addr}</p>
            <div className="flex flex-wrap gap-2 mt-4">
              <a href={`tel:+91${o.customer.phone}`} className="btn btn-sm bg-white ring-1 ring-line"><Phone size={14} /> Call</a>
              <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-sm bg-[#25D366] text-white"><MessageCircle size={14} /> WhatsApp</a>
              {o.customer.email && <a href={`mailto:${o.customer.email}?subject=Your Berry Blush order ${o.orderNumber}`} className="btn btn-sm bg-white ring-1 ring-line"><Mail size={14} /> Email</a>}
            </div>
            {o.customer.email && <p className="text-xs text-muted mt-3 break-all">{o.customer.email}</p>}
            {o.account && <p className="text-xs text-muted mt-1">Account #{o.account.id} · {o.account.email_verified ? "email ✓" : ""} {o.account.phone_verified ? "mobile ✓" : ""}</p>}
            {o.whatsappUpdates && <p className="text-xs text-success mt-1">Opted in to WhatsApp order updates</p>}
          </Card>
          <ShiprocketPanel o={o} setO={setO} />
          {(o.razorpayPaymentId || o.razorpayQrId) && <Card className="p-5 text-sm"><p className="font-semibold mb-1">Razorpay</p>{o.razorpayPaymentId && <p className="text-muted break-all">Payment: <span className="font-mono text-ink">{o.razorpayPaymentId}</span></p>}{o.razorpayOrderId && <p className="text-muted break-all">Order: <span className="font-mono text-ink">{o.razorpayOrderId}</span></p>}{o.razorpayQrId && <p className="text-muted break-all">QR: <span className="font-mono text-ink">{o.razorpayQrId}</span></p>}<a href={`https://dashboard.razorpay.com/app/payments/${o.razorpayPaymentId}`} target="_blank" rel="noopener noreferrer" className="text-berry text-xs inline-flex items-center gap-1 mt-1">Open in Razorpay <ExternalLink size={11} /></a></Card>}
          <Card className="p-5">
            <p className="font-semibold mb-3">Timeline</p>
            <ol className="relative border-l-2 border-line ml-1.5 space-y-4">
              {[...o.events].reverse().map((e, i) => (
                <li key={i} className="pl-4 relative">
                  <span className={`absolute -left-[7px] top-1 w-3 h-3 rounded-full ring-2 ring-white ${/fail|mismatch|duplicate|courier_/.test(e.status) ? "bg-rose-500" : "bg-berry"}`} />
                  <p className="text-sm font-medium capitalize">{STATUS_LABEL[e.status] || e.status.replace(/_/g, " ")}</p>
                  {e.note && <p className="text-xs text-muted">{e.note}</p>}
                  <p className="text-[11px] text-muted">{fmtDate(e.at, true)}{e.source && ` · ${e.source}`}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
      {refund != null && (
        <Modal title="Refund via Razorpay" onClose={() => setRefund(null)}>
          <p className="text-sm text-muted">The amount goes back to the customer's original payment method (usually 5–7 business days).</p>
          <label className="label mt-4" htmlFor="ra">Refund amount (₹)</label>
          <input id="ra" type="number" min="1" max={o.total} className="input" value={refund} onChange={e => setRefund(e.target.value)} />
          <button onClick={doRefund} className="btn btn-primary w-full mt-4">Refund {inr(refund)}</button>
        </Modal>
      )}
    </div>
  );
}

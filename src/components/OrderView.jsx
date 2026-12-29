import { Check, Package, Truck, Home, ClipboardCheck, XCircle, CreditCard, Cog, Bike, Undo2, Gift } from "lucide-react";
import { img } from "../lib/api";
import { inr, fmtDate, STATUS_LABEL, METHOD_LABEL, PAYMENT_LABEL } from "../lib/format";

const STEPS = [
  ["confirmed", "Order placed", ClipboardCheck],
  ["paid", "Payment confirmed", CreditCard],
  ["processing", "Processing", Cog],
  ["packed", "Packed", Package],
  ["shipped", "Shipped", Truck],
  ["out_for_delivery", "Out for delivery", Bike],
  ["delivered", "Delivered", Home],
];
const ORDER = ["confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered"];

export function OrderTimeline({ order }) {
  if (order.status === "cancelled") {
    return <div className="flex items-center gap-3 rounded-xl bg-rose-50 text-rose-700 p-4 text-sm"><XCircle size={20} className="shrink-0" /> <span>This order was cancelled{order.cancelReason ? ` — ${order.cancelReason}` : ""}.{order.paymentStatus === "refund_pending" && " Your refund is being processed."}{order.paymentStatus === "refunded" && " Refund issued."}</span></div>;
  }
  if (order.status === "pending") {
    return <div className="rounded-xl bg-amber-50 text-amber-800 p-4 text-sm">Awaiting payment confirmation. If money was deducted, this updates automatically within a few minutes.</div>;
  }
  if (order.status === "return_requested" || order.status === "returned") {
    const r = order.returnRequest;
    return (
      <div className="rounded-xl bg-orange-50 text-orange-800 p-4 text-sm flex gap-3">
        <Undo2 size={20} className="shrink-0" />
        <div>
          <p className="font-semibold">{order.status === "returned" ? "Returned — refund issued" : `Return ${r?.status === "approved" ? "approved — pickup will be arranged" : r?.status === "received" ? "received — refund in progress" : "requested — under review"}`}</p>
          {r?.reason && <p className="text-xs mt-1">Reason: {r.reason}</p>}
          {r?.admin_note && <p className="text-xs mt-1">Note from us: {r.admin_note}</p>}
          {r?.refund_amount ? <p className="text-xs mt-1">Refund: {inr(r.refund_amount)}</p> : null}
        </div>
      </div>
    );
  }
  const prepaid = order.paymentMethod !== "cod";
  const steps = STEPS.filter(s => s[0] !== "paid" || prepaid);
  const reached = ORDER.indexOf(order.status);
  const when = (st) => order.events?.find(e => e.status === st)?.at;
  const isDone = (key) => key === "paid" ? order.paymentStatus === "paid" || order.paymentStatus === "refunded" : ORDER.indexOf(key) <= reached;
  const doneCount = steps.filter(s => isDone(s[0])).length;
  return (
    <ol className="relative flex md:grid md:grid-flow-col md:auto-cols-fr flex-col gap-4 md:gap-0">
      <div className="max-md:hidden! absolute top-5 h-0.5 bg-line" style={{ left: `${50 / steps.length}%`, right: `${50 / steps.length}%` }} aria-hidden />
      <div className="max-md:hidden! absolute top-5 h-0.5 bg-success transition-all duration-700" style={{ left: `${50 / steps.length}%`, width: `${(Math.max(doneCount - 1, 0) / steps.length) * 100}%` }} aria-hidden />
      {steps.map(([key, label, Icon]) => {
        const done = isDone(key);
        const at = when(key === "paid" ? "paid" : key);
        return (
          <li key={key} className="relative flex md:flex-col items-center md:text-center gap-3 md:gap-0">
            <div className={`w-10 h-10 shrink-0 rounded-full grid place-items-center ring-4 ring-white transition ${done ? "bg-success text-white" : "bg-lavender text-muted"}`}>{done ? <Check size={18} /> : <Icon size={17} />}</div>
            <div>
              <p className={`text-xs sm:text-[13px] md:mt-2 font-medium ${done ? "text-ink" : "text-muted"}`}>{label}</p>
              {at && <p className="text-[10px] sm:text-[11px] text-muted">{fmtDate(at)}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function OrderDetails({ order, children }) {
  const a = order.address;
  return (
    <div className="grid md:grid-cols-[1fr_300px] gap-6">
      <div>
        <h3 className="font-semibold mb-3">Items</h3>
        <ul className="divide-y divide-line rounded-xl ring-1 ring-line bg-white">
          {order.items.map(i => (
            <li key={i.id} className="flex items-center gap-3 p-3">
              <img src={img(i.image)} alt="" className="w-14 h-16 rounded-lg object-cover bg-blush" />
              <div className="flex-1"><p className="text-sm font-medium">{i.name}</p><p className="text-xs text-muted">Qty {i.qty} × {inr(i.price)}</p></div>
              <p className="text-sm font-semibold">{inr(i.qty * i.price)}</p>
            </li>
          ))}
        </ul>
        {order.giftWrap && (
          <div className="mt-3 rounded-xl bg-ivory ring-1 ring-gold/40 p-3 text-sm flex gap-2"><Gift size={16} className="text-gold-dark shrink-0 mt-0.5" /><div><b>Gift packaging</b>{order.giftMessage && <p className="italic text-ink/80 mt-0.5">“{order.giftMessage}”</p>}</div></div>
        )}
        {children}
      </div>
      <div className="space-y-5">
        <div>
          <h3 className="font-semibold mb-2">Payment</h3>
          <dl className="text-sm space-y-1.5 rounded-xl bg-blush p-4">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{inr(order.subtotal)}</dd></div>
            {order.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount {order.couponCode && `(${order.couponCode})`}</dt><dd className="text-success">− {inr(order.discount)}</dd></div>}
            {order.voucherDiscount > 0 && <div className="flex justify-between"><dt className="text-muted">BerryClub voucher</dt><dd className="text-success">− {inr(order.voucherDiscount)}</dd></div>}
            {order.giftWrap && <div className="flex justify-between"><dt className="text-muted">Gift packaging</dt><dd>{order.giftFee ? inr(order.giftFee) : "FREE"}</dd></div>}
            <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd>{order.shippingFee ? inr(order.shippingFee) : "FREE"}</dd></div>
            {order.codFee > 0 && <div className="flex justify-between"><dt className="text-muted">COD charges</dt><dd>{inr(order.codFee)}</dd></div>}
            <div className="flex justify-between font-bold text-base pt-2 border-t border-line"><dt>Total</dt><dd>{inr(order.total)}</dd></div>
            <p className="text-xs text-muted pt-1">{METHOD_LABEL[order.paymentMethod] || order.paymentMethod}{order.paymentMethod !== "cod" && ` · ${PAYMENT_LABEL[order.paymentStatus] || order.paymentStatus}`}{order.paymentMethod === "cod" && order.paymentStatus === "paid" && " · collected"}</p>
          </dl>
        </div>
        {(a.line1 || a.city) && (
          <div>
            <h3 className="font-semibold mb-2">Delivering to</h3>
            <p className="text-sm leading-relaxed text-ink/80">
              <b className="text-ink">{order.customer.name}</b><br />
              {a.line1 && <>{a.line1}{a.line2 && <>, {a.line2}</>}{a.landmark && <>, near {a.landmark}</>}<br /></>}
              {a.city}, {a.state} – {a.pincode}<br />{order.customer.phone}
            </p>
          </div>
        )}
        {order.trackingNumber && (
          <div className="rounded-xl ring-1 ring-line p-4 text-sm">
            <p className="font-semibold mb-1">Shipment</p>
            <p>{order.courier || "Courier"} · <span className="font-mono">{order.trackingNumber}</span></p>
            {order.shipment?.status && <p className="text-xs text-muted mt-0.5">Latest: {order.shipment.status}</p>}
            {order.trackingUrl && <a href={order.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-berry underline text-sm">Track with courier →</a>}
          </div>
        )}
      </div>
    </div>
  );
}

export const statusText = (o) => STATUS_LABEL[o.status] || o.status;

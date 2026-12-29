export const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
export const parseDate = (d) => new Date(String(d).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(d)) ? "" : "Z"));
export const fmtDate = (d, withTime = false) => {
  if (!d) return "";
  return parseDate(d).toLocaleString("en-IN", withTime
    ? { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }
    : { day: "numeric", month: "short", year: "numeric" });
};
export const STATUS_LABEL = {
  pending: "Awaiting payment",
  confirmed: "Order placed",
  processing: "Processing",
  packed: "Packed",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  return_requested: "Return requested",
  returned: "Returned / Refunded",
};
export const STATUS_STYLE = {
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  confirmed: "bg-sky-50 text-sky-700 ring-sky-200",
  processing: "bg-sky-50 text-sky-700 ring-sky-200",
  packed: "bg-violet-50 text-violet-700 ring-violet-200",
  shipped: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  out_for_delivery: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cancelled: "bg-rose-50 text-rose-700 ring-rose-200",
  return_requested: "bg-orange-50 text-orange-700 ring-orange-200",
  returned: "bg-slate-100 text-slate-700 ring-slate-200",
};
export const PAYMENT_LABEL = { pending: "pending", paid: "paid", failed: "failed", refunded: "refunded", refund_pending: "refund due" };
export const PAYMENT_STYLE = {
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  failed: "bg-rose-50 text-rose-700 ring-rose-200",
  refunded: "bg-slate-100 text-slate-700 ring-slate-200",
  refund_pending: "bg-orange-50 text-orange-700 ring-orange-200",
};
export const METHOD_LABEL = { cod: "Cash on Delivery", online: "Paid online", upi_qr: "UPI QR" };

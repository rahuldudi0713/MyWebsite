import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, PackageX } from "lucide-react";
import { api } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { useStore } from "../context/StoreContext";
import { PageLoader, EmptyState } from "../components/ui";
import { OrderTimeline, OrderDetails } from "../components/OrderView";

export default function OrderSuccess() {
  useTitle("Order confirmed");
  const { orderNumber } = useParams();
  const [params] = useSearchParams();
  const token = params.get("token");
  const { settings: s } = useStore();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let tries = 0, stop = false;
    const load = async () => {
      try {
        let o = await api(`/orders/view/${orderNumber}?token=${encodeURIComponent(token || "")}`);
        // Online payment still pending? Ask the server to re-check with Razorpay (a few times)
        if (o.paymentMethod === "online" && o.paymentStatus !== "paid" && tries < 4) {
          o = await api(`/orders/${orderNumber}/refresh-payment`, { method: "POST" }).catch(() => o);
          if (o.paymentStatus !== "paid" && !stop) { tries++; setTimeout(load, 3000); }
        }
        if (!stop) setOrder(o);
      } catch { /* not found */ }
      if (!stop) setLoading(false);
    };
    load();
    return () => { stop = true; };
  }, [orderNumber, token]);

  if (loading) return <PageLoader />;
  if (!order) return <EmptyState icon={PackageX} title="Order not found" text="Use Track Order with your order number and email/phone." cta="Track an order" to="/track-order" />;

  const paidOk = order.status !== "pending";
  const contact = order.customer.email ? <>A confirmation has been sent to <b className="text-ink">{order.customer.email}</b>.</> : null;
  return (
    <div className="bg-blush/60">
      <div className="container-x max-w-4xl py-10 sm:py-14">
        <div className="bg-white rounded-3xl ring-1 ring-line p-6 sm:p-10 text-center">
          {paidOk ? <CheckCircle2 size={64} className="mx-auto text-success" strokeWidth={1.5} /> : <Clock size={64} className="mx-auto text-amber-500" strokeWidth={1.5} />}
          <h1 className="font-serif text-4xl font-bold text-plum mt-4">{paidOk ? `Thank you, ${order.customer.name.split(" ")[0]}!` : "Confirming your payment…"}</h1>
          <p className="text-muted mt-2">
            {paidOk ? <>Your order <b className="text-ink">{order.orderNumber}</b> is confirmed. {contact}</> : <>Order <b>{order.orderNumber}</b> — we're waiting for confirmation from the bank. This page will update automatically.</>}
          </p>
          {paidOk && <p className="text-sm text-muted mt-1">Ships within {s.dispatch_days} business days · Delivery in {s.delivery_days} days</p>}
          <div className="mt-8 max-w-xl mx-auto"><OrderTimeline order={order} /></div>
        </div>
        <div className="bg-white rounded-3xl ring-1 ring-line p-6 sm:p-8 mt-6"><OrderDetails order={order} /></div>
        <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
          <Link to="/shop" className="btn btn-primary">Continue shopping</Link>
          <Link to={`/account?tab=orders&order=${order.orderNumber}`} className="btn btn-outline">Track & manage order</Link>
        </div>
      </div>
    </div>
  );
}

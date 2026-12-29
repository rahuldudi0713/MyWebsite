import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PackageSearch } from "lucide-react";
import { api } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { fmtDate, STATUS_LABEL } from "../lib/format";
import { ErrorBox, Spinner } from "../components/ui";
import { OrderTimeline, OrderDetails } from "../components/OrderView";

export default function TrackOrder() {
  useTitle("Track your order");
  const [params, setParams] = useSearchParams();
  const [order, setOrder] = useState(null);
  const [num, setNum] = useState(params.get("order") || "");
  const [contact, setContact] = useState(params.get("contact") || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const lookup = async (n = num, c = contact) => {
    setBusy(true); setError(""); setOrder(null);
    try {
      const o = await api(`/orders/track?order=${encodeURIComponent(n.trim())}&contact=${encodeURIComponent(c.trim())}`, { auth: false });
      setOrder(o);
      setParams({ order: n.trim().toUpperCase(), contact: c.trim() }, { replace: true });
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  useEffect(() => { if (params.get("order") && params.get("contact")) lookup(params.get("order"), params.get("contact")); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="bg-blush/60 min-h-[70vh]">
      <div className="container-x max-w-4xl py-12">
        <div className="text-center mb-8">
          <PackageSearch size={44} className="mx-auto text-berry" strokeWidth={1.5} />
          <h1 className="font-serif text-4xl font-bold text-plum mt-3">Track your order</h1>
          <p className="text-muted mt-2">Enter your order number (e.g. BB10023) and the email or phone used at checkout.</p>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); lookup(); }} className="bg-white rounded-2xl ring-1 ring-line p-5 sm:p-6 grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div><label className="label" htmlFor="on">Order number</label><input id="on" required value={num} onChange={e => setNum(e.target.value.toUpperCase())} className="input uppercase" placeholder="BB10023" /></div>
          <div><label className="label" htmlFor="oc">Email or phone</label><input id="oc" required value={contact} onChange={e => setContact(e.target.value)} className="input" placeholder="you@example.com" /></div>
          <button className="btn btn-primary h-[46px]" disabled={busy}>{busy ? <Spinner size={16} /> : "Track"}</button>
        </form>
        <div className="mt-4"><ErrorBox>{error}</ErrorBox></div>
        {order && (
          <div className="mt-6 bg-white rounded-3xl ring-1 ring-line p-6 sm:p-8 space-y-8 animate-fade-up">
            <div className="flex flex-wrap justify-between gap-2">
              <div><p className="text-xs text-muted">Order</p><p className="font-semibold text-lg">{order.orderNumber}</p></div>
              <div className="text-right"><p className="text-xs text-muted">Placed on</p><p className="font-medium">{fmtDate(order.createdAt)}</p></div>
              <div className="w-full sm:w-auto sm:text-right"><p className="text-xs text-muted">Status</p><p className="font-semibold text-berry">{STATUS_LABEL[order.status]}</p></div>
            </div>
            <OrderTimeline order={order} />
            <OrderDetails order={order} />
          </div>
        )}
      </div>
    </div>
  );
}

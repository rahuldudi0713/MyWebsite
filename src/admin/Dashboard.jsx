import { useState } from "react";
import { Link } from "react-router-dom";
import { IndianRupee, ShoppingCart, Truck, Users, AlertTriangle, CheckCircle2, XCircle, PackageOpen, Mail } from "lucide-react";
import { useApi, useTitle } from "../lib/hooks";
import { inr, fmtDate, STATUS_LABEL, STATUS_STYLE } from "../lib/format";
import { img } from "../lib/api";
import { Badge, PageLoader } from "../components/ui";
import { AdminTitle, Card } from "./ui";

function RevenueChart({ series }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...series.map(s => s.revenue));
  const W = 700, H = 200, pad = 28, bw = (W - pad) / series.length;
  const ticks = [0, 0.5, 1].map(t => Math.round(max * t));
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full h-auto" role="img" aria-label="Revenue over the last 14 days">
        {ticks.map((t, i) => {
          const y = H - (t / max) * (H - 10);
          return <g key={i}><line x1={pad} x2={W} y1={y} y2={y} stroke="#eee6ec" strokeWidth="1" /><text x={pad - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#9a8a98">{t >= 1000 ? `${Math.round(t / 100) / 10}k` : t}</text></g>;
        })}
        {series.map((s, i) => {
          const h = Math.max(s.revenue ? 3 : 0, (s.revenue / max) * (H - 10));
          const x = pad + i * bw + bw * 0.22, w = bw * 0.56;
          return (
            <g key={s.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad + i * bw} y={0} width={bw} height={H} fill="transparent" />
              <path d={h ? `M${x},${H} v${-(h - 4)} q0,-4 4,-4 h${w - 8} q4,0 4,4 v${h - 4} z` : ""} fill={hover === i ? "#8e1f53" : "#b0306a"} />
              {i % 2 === 0 && <text x={x + w / 2} y={H + 16} textAnchor="middle" fontSize="9" fill="#9a8a98">{new Date(s.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</text>}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="absolute top-0 pointer-events-none bg-ink text-white text-xs rounded-lg px-3 py-2 shadow-lg" style={{ left: `${((hover + 0.5) / series.length) * 100}%`, transform: "translateX(-50%)" }}>
          <p className="font-semibold">{new Date(series[hover].date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p>
          <p>{inr(series[hover].revenue)} · {series[hover].orders} order{series[hover].orders === 1 ? "" : "s"}</p>
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  useTitle("Admin Dashboard");
  const { data, loading } = useApi("/admin/stats");
  if (loading || !data) return <PageLoader />;
  const { stats: s, series, recent, lowStock, topProducts, setup } = data;
  const tiles = [
    [IndianRupee, "Revenue (this month)", inr(s.revenueMonth), `${inr(s.revenueTotal)} all time`],
    [ShoppingCart, "Orders today", s.ordersToday, `${s.ordersTotal} total · avg ${inr(s.avgOrder)}`],
    [Truck, "To ship", s.toShip, "Placed, processing & packed", "/admin/shipments"],
    [Users, "Registered customers", s.customers, `${s.products} active products`, "/admin/customers"],
  ];
  const checks = [
    [setup.razorpay, "Razorpay online payments", "Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in backend/.env"],
    [setup.webhook, "Razorpay webhook", "Add RAZORPAY_WEBHOOK_SECRET (catches payments if a customer closes the browser)"],
    [setup.email, "Order emails (SMTP)", "Add SMTP_* settings so you and customers get order emails"],
    [setup.telegram, "Telegram instant alerts", "Optional: get every order on your phone instantly"],
    [setup.upiQr, "UPI QR payments", "Ask Razorpay support to enable QR Codes, then set RAZORPAY_QR_ENABLED=true"],
    [setup.sms, "Mobile OTP (SMS)", "Add an SMS provider (MSG91 / Fast2SMS / Twilio) so customers can log in with their mobile number"],
    [setup.shiprocket, "Shiprocket", "Add SHIPROCKET_EMAIL & SHIPROCKET_PASSWORD (API user) to send orders automatically"],
    [setup.shiprocketWebhook, "Shiprocket tracking webhook", "Add SHIPROCKET_WEBHOOK_TOKEN and set the webhook URL in Shiprocket"],
    [setup.whatsapp, "WhatsApp Business", "Optional: order updates & campaigns on WhatsApp"],
    [setup.https, "HTTPS site address", "SITE_URL should start with https:// in production"],
    [!setup.defaultAdminPassword, "Admin password changed", "You're still using the default password — change it in Settings"],
  ];
  const alerts = [
    [s.openReturns, "open return request", "/admin/returns"],
    [s.refundsDue, "order awaiting refund", "/admin/orders?status=refund_pending"],
    [s.syncFailed, "Shiprocket sync failure", "/admin/shipments?ship=sync_failed"],
    [s.pendingReviews, "review waiting for approval", "/admin/reviews"],
    [s.unreadMessages, "unread customer message", "/admin/messages"],
  ].filter(([n]) => n > 0);
  const pendingSetup = checks.filter(c => !c[0]);
  return (
    <div>
      <AdminTitle title="Dashboard" subtitle={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })} />

      {pendingSetup.length > 0 && (
        <Card className="p-5 mb-6 !ring-amber-200 bg-amber-50/50">
          <p className="font-semibold flex items-center gap-2 text-amber-800"><AlertTriangle size={18} /> Finish store setup ({checks.length - pendingSetup.length}/{checks.length})</p>
          <ul className="mt-3 grid sm:grid-cols-2 gap-2 text-sm">
            {checks.map(([ok, t, hint]) => (
              <li key={t} className="flex gap-2">{ok ? <CheckCircle2 size={17} className="text-success shrink-0 mt-0.5" /> : <XCircle size={17} className="text-amber-600 shrink-0 mt-0.5" />}<span><b className="font-medium">{t}</b>{!ok && <span className="block text-xs text-muted">{hint}</span>}</span></li>
            ))}
          </ul>
        </Card>
      )}

      {alerts.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          {alerts.map(([n, t, to]) => <Link key={t} to={to} className="btn btn-sm bg-white ring-1 ring-berry/30 text-berry"><AlertTriangle size={14} /> {n} {t}{n > 1 ? "s" : ""}</Link>)}
        </div>
      )}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {tiles.map(([Icon, label, value, sub, to]) => {
          const inner = (
            <Card className="p-5 h-full hover:ring-berry/30 transition">
              <div className="flex items-center justify-between"><p className="text-xs sm:text-sm text-muted">{label}</p><Icon size={18} className="text-berry" /></div>
              <p className="text-2xl sm:text-3xl font-bold mt-2 text-ink">{value}</p>
              <p className="text-xs text-muted mt-1">{sub}</p>
            </Card>
          );
          return to ? <Link key={label} to={to}>{inner}</Link> : <div key={label}>{inner}</div>;
        })}
      </div>

      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-6">
        <Card className="p-5">
          <p className="font-semibold">Revenue — last 14 days</p>
          <p className="text-xs text-muted mb-4">Confirmed orders (excludes cancelled & unpaid)</p>
          <RevenueChart series={series} />
        </Card>
        <Card className="p-5">
          <p className="font-semibold mb-3">Top sellers</p>
          {topProducts.length ? (
            <ul className="divide-y divide-line">
              {topProducts.map(t => <li key={t.name} className="flex justify-between py-2.5 text-sm"><span className="truncate pr-3">{t.name}</span><span className="text-muted shrink-0">{t.qty} sold · {inr(t.revenue)}</span></li>)}
            </ul>
          ) : <p className="text-sm text-muted">No sales yet — your first order will show up here.</p>}
          {s.unreadMessages > 0 && <Link to="/admin/messages" className="mt-4 flex items-center gap-2 text-sm text-berry font-medium"><Mail size={16} /> {s.unreadMessages} unread message{s.unreadMessages > 1 ? "s" : ""}</Link>}
        </Card>
      </div>

      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-6 mt-6">
        <Card className="overflow-hidden">
          <div className="flex justify-between items-center p-5 pb-3"><p className="font-semibold">Recent orders</p><Link to="/admin/orders" className="text-sm text-berry">View all</Link></div>
          {recent.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody>
                  {recent.map(o => (
                    <tr key={o.id} className="border-t border-line hover:bg-blush/50">
                      <td className="px-5 py-3"><Link to={`/admin/orders/${o.id}`} className="font-semibold text-plum hover:text-berry">{o.orderNumber}</Link><p className="text-xs text-muted">{fmtDate(o.createdAt, true)}</p></td>
                      <td className="px-3 py-3"><p>{o.customer.name}</p><p className="text-xs text-muted">{o.address.city}</p></td>
                      <td className="px-3 py-3 font-medium">{inr(o.total)}<p className="text-xs text-muted font-normal">{o.paymentMethod === "cod" ? "COD" : "Prepaid"}</p></td>
                      <td className="px-5 py-3 text-right"><Badge className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="px-5 pb-6 text-sm text-muted">No orders yet. Share your store link to get your first sale! 🎉</p>}
        </Card>
        <Card className="p-5">
          <p className="font-semibold mb-3 flex items-center gap-2"><PackageOpen size={17} className="text-berry" /> Low stock</p>
          {lowStock.length ? (
            <ul className="space-y-3">
              {lowStock.map(p => (
                <li key={p.id} className="flex items-center gap-3">
                  <img src={img(p.image)} alt="" className="w-10 h-10 rounded-lg object-cover" />
                  <Link to={`/admin/products/${p.id}`} className="text-sm flex-1 truncate hover:text-berry">{p.name}</Link>
                  <Badge className={p.stock === 0 ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-amber-50 text-amber-700 ring-amber-200"}>{p.stock === 0 ? "Out" : `${p.stock} left`}</Badge>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">All products are well stocked.</p>}
        </Card>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Routes, Route, NavLink, Link, Navigate, useLocation } from "react-router-dom";
import { LayoutDashboard, ShoppingCart, Package, FolderTree, TicketPercent, Users, Mail, Settings, LogOut, Menu, X, ExternalLink, Newspaper, Truck, Undo2, Star, PartyPopper, Clapperboard, UsersRound, Megaphone, ScrollText } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTitle } from "../lib/hooks";
import { ErrorBox, Spinner, PageLoader } from "../components/ui";
import Dashboard from "./Dashboard";
import { OrdersList, OrderDetail } from "./Orders";
import { ProductsList, ProductForm } from "./Products";
import { Categories, Coupons, Customers, Messages, Subscribers, SettingsPage, AuditLog } from "./Misc";
import { Campaigns } from "./Campaigns";
import { PromoContent, TeamAdmin } from "./Content";
import { ReviewsAdmin, ReturnsAdmin } from "./Moderation";
import { Marketing } from "./Marketing";
import PrintDoc from "./Print";

function AdminLogin() {
  useTitle("Admin login");
  const { login, logout, user } = useAuth();
  const [f, setF] = useState({ email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const u = await login(f.email, f.password);
      if (u.role !== "admin") { await logout(); setErr("This account doesn't have admin access."); }
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  return (
    <div className="min-h-screen grid place-items-center bg-gradient-to-br from-plum-dark via-plum to-berry-dark px-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-3xl p-8 shadow-2xl animate-fade-up">
        <img src="/images/brand/logo-wide.webp" alt="Berry Blush" className="h-14 mx-auto" />
        <h1 className="text-center font-semibold mt-4">Store Admin</h1>
        <p className="text-center text-sm text-muted mb-6">Sign in to manage orders & products</p>
        {user && user.role !== "admin" && <p className="text-xs text-center text-muted mb-3">Signed in as {user.email || user.phone} (customer)</p>}
        <div className="space-y-3">
          <input className="input" type="email" placeholder="Admin email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} autoComplete="username" />
          <input className="input" type="password" placeholder="Password" required value={f.password} onChange={e => setF({ ...f, password: e.target.value })} autoComplete="current-password" />
          <ErrorBox>{err}</ErrorBox>
          <button className="btn btn-dark w-full py-3" disabled={busy}>{busy ? <Spinner size={18} /> : "Sign in"}</button>
        </div>
        <Link to="/" className="block text-center text-xs text-muted mt-6 hover:text-berry">← Back to store</Link>
      </form>
    </div>
  );
}

const NAV = [
  ["Store", [
    ["/admin", "Dashboard", LayoutDashboard, true],
    ["/admin/orders", "Orders", ShoppingCart],
    ["/admin/shipments", "Shipments", Truck],
    ["/admin/returns", "Returns", Undo2],
    ["/admin/products", "Products", Package],
    ["/admin/categories", "Categories", FolderTree],
    ["/admin/coupons", "Coupons", TicketPercent],
  ]],
  ["Customers", [
    ["/admin/customers", "Customers", Users],
    ["/admin/messages", "Messages", Mail],
    ["/admin/reviews", "Reviews", Star],
    ["/admin/marketing", "Email & WhatsApp", Megaphone],
    ["/admin/subscribers", "Subscribers", Newspaper],
  ]],
  ["Website", [
    ["/admin/campaigns", "Festivals & Campaigns", PartyPopper],
    ["/admin/promo", "Promo videos", Clapperboard],
    ["/admin/team", "Our Story team", UsersRound],
    ["/admin/settings", "Settings", Settings],
    ["/admin/audit", "Activity log", ScrollText],
  ]],
];

export default function AdminApp() {
  const { user, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const m = document.querySelector('meta[name="robots"]') || Object.assign(document.createElement("meta"), { name: "robots" });
    m.content = "noindex"; document.head.appendChild(m);
  }, []);
  if (loading) return <PageLoader />;
  if (!user || user.role !== "admin") return <AdminLogin />;

  // Printable documents render without the admin chrome
  if (/^\/admin\/print\//.test(loc.pathname)) return <Routes><Route path="print/:kind/:id" element={<PrintDoc />} /></Routes>;

  const Side = (
    <nav className="flex flex-col gap-4 p-3">
      {NAV.map(([group, items]) => (
        <div key={group}>
          <p className="px-3 mb-1 text-[10px] uppercase tracking-[.2em] text-white/40">{group}</p>
          {items.map(([to, label, Icon, end]) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${isActive ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>
              <Icon size={17} /> {label}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#f7f4f8] lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="flex max-lg:hidden! flex-col bg-plum-dark sticky top-0 h-screen">
        <div className="px-6 py-5"><p className="font-script text-4xl text-berry-light leading-none">Berry Blush</p><p className="text-[11px] uppercase tracking-[.2em] text-white/50 mt-1">Admin</p></div>
        <div className="flex-1 overflow-y-auto">{Side}</div>
        <div className="p-4 border-t border-white/10 text-white/70 text-xs space-y-2">
          <a href="/" target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:text-white"><ExternalLink size={14} /> View store</a>
          <button onClick={logout} className="flex items-center gap-2 hover:text-white"><LogOut size={14} /> Log out ({user.email})</button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="lg:hidden! sticky top-0 z-40 bg-plum-dark text-white flex items-center justify-between px-4 h-14">
          <button onClick={() => setOpen(true)} aria-label="Menu"><Menu size={22} /></button>
          <p className="font-script text-3xl text-berry-light">Berry Blush</p>
          <a href="/" target="_blank" rel="noreferrer" aria-label="View store"><ExternalLink size={18} /></a>
        </header>
        {open && (
          <div className="lg:hidden! fixed inset-0 z-50">
            <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
            <aside className="absolute left-0 top-0 h-full w-64 bg-plum-dark flex flex-col animate-fade-in">
              <div className="flex justify-between items-center px-5 h-14 text-white"><span className="font-semibold">Admin</span><button onClick={() => setOpen(false)} aria-label="Close"><X size={20} /></button></div>
              <div className="flex-1 overflow-y-auto">{Side}</div>
              <button onClick={logout} className="m-4 btn btn-sm bg-white/10 text-white"><LogOut size={14} /> Log out</button>
            </aside>
          </div>
        )}
        <main className="p-4 sm:p-6 lg:p-8 max-w-[1400px] page-enter" key={loc.pathname.split("/")[2] || "home"}>
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="orders" element={<OrdersList />} />
            <Route path="orders/:id" element={<OrderDetail />} />
            <Route path="shipments" element={<OrdersList shipments />} />
            <Route path="returns" element={<ReturnsAdmin />} />
            <Route path="products" element={<ProductsList />} />
            <Route path="products/new" element={<ProductForm />} />
            <Route path="products/:id" element={<ProductForm />} />
            <Route path="categories" element={<Categories />} />
            <Route path="coupons" element={<Coupons />} />
            <Route path="customers" element={<Customers />} />
            <Route path="messages" element={<Messages />} />
            <Route path="reviews" element={<ReviewsAdmin />} />
            <Route path="marketing" element={<Marketing />} />
            <Route path="subscribers" element={<Subscribers />} />
            <Route path="campaigns" element={<Campaigns />} />
            <Route path="promo" element={<PromoContent />} />
            <Route path="team" element={<TeamAdmin />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="audit" element={<AuditLog />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

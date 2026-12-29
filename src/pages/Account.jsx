import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LogOut, Package, UserRound, KeyRound, ChevronRight, ShoppingBag, Mail, Smartphone, ArrowLeft, Crown, MapPin, Heart, Copy, Check, Star, Trash2, Pencil, Plus, ShieldCheck, Undo2, XCircle, Camera, X, BadgeCheck, Ticket } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useStore } from "../context/StoreContext";
import { useToast } from "../context/ToastContext";
import { useApi, useTitle, useInterval } from "../lib/hooks";
import { api, img, safeNext } from "../lib/api";
import { inr, fmtDate, STATUS_LABEL, STATUS_STYLE } from "../lib/format";
import { ErrorBox, Spinner, PageLoader, Badge, EmptyState, Modal } from "../components/ui";
import { OrderTimeline, OrderDetails } from "../components/OrderView";
import { AddressForm, validateAddress } from "./Checkout";

// ─── Login / sign-up (OTP first, password optional) ─────────────────
function OtpInput({ value, onChange, autoFocus }) {
  return (
    <input value={value} onChange={e => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} autoFocus={autoFocus}
      inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="6-digit code"
      className="input text-center text-2xl tracking-[.6em] font-semibold" placeholder="••••••" />
  );
}

function AuthForms() {
  const { methods, sendOtp, verifyOtp, completeSignup, loginPassword } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const signupMode = params.get("mode") === "signup";
  const fromCheckout = params.get("reason") === "checkout";
  const [avail, setAvail] = useState({ email: true, phone: true });
  const [channel, setChannel] = useState("email");
  const [step, setStep] = useState("id"); // id | code | profile | password
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [ticket, setTicket] = useState("");
  const [profile, setProfile] = useState({ name: "", password: "", other: "", marketingEmail: false, marketingWhatsapp: false });
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState("");

  useEffect(() => { methods().then(m => { setAvail(m); if (!m.email && m.phone) setChannel("phone"); }).catch(() => {}); }, [methods]);
  useInterval(() => setCooldown(c => Math.max(0, c - 1)), 1000, cooldown > 0);

  const done = (u) => {
    const next = safeNext(params.get("next"));
    if (next) nav(next, { replace: true });
    else if (u?.role === "admin") nav("/admin");
    else nav("/account", { replace: true });
  };
  const run = async (fn) => { setErr(""); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); if (e.data?.retryAfter) setCooldown(e.data.retryAfter); } setBusy(false); };

  const send = () => run(async () => {
    const r = await sendOtp(identifier, channel);
    setSentTo(r.sentTo); setStep("code"); setCode(""); setCooldown(30); setDev(r.devCode || "");
  });
  const verify = () => run(async () => {
    const r = await verifyOtp(identifier, code, channel);
    if (r.user) return done(r.user);
    setTicket(r.signupToken); setStep("profile");
  });
  const signup = () => run(async () => {
    if (profile.name.trim().length < 2) throw new Error("Please enter your name");
    const extra = channel === "email" ? { phone: profile.other } : { email: profile.other };
    const u = await completeSignup({ signupToken: ticket, name: profile.name, password: profile.password, marketingEmail: profile.marketingEmail, marketingWhatsapp: profile.marketingWhatsapp, ...extra });
    done(u);
  });
  const pwLogin = () => run(async () => done(await loginPassword(identifier, password)));

  const heading = step === "profile" ? "Almost there!" : signupMode ? "Join BerryClub" : "Welcome to Berry Blush";
  return (
    <div className="min-h-[75vh] grid lg:grid-cols-2">
      <div className="block max-lg:hidden! relative bg-lavender">
        <img src="/images/banners/banner8.webp" alt="" className="absolute inset-0 w-full h-full object-cover object-left" />
        <div className="absolute inset-0 bg-gradient-to-t from-plum-dark/75 via-transparent to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="font-script text-5xl">Welcome to the club</p>
          <p className="mt-2 text-white/85">Collect BerryClub stamps, track orders, save addresses and check out faster.</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md animate-fade-up">
          {fromCheckout && <div className="mb-5 rounded-xl bg-blush ring-1 ring-berry/20 p-3 text-sm text-plum flex gap-2"><ShoppingBag size={16} className="shrink-0 mt-0.5 text-berry" /> Please log in or create an account to place your order. Your bag is saved.</div>}
          <h1 className="font-serif text-4xl font-bold text-plum">{heading}</h1>

          {step === "id" && (
            <>
              <p className="text-muted mt-1 mb-6 text-sm">{signupMode ? "Create your account in seconds — we'll send a one-time code to verify it." : "Log in or sign up with a one-time code. No password needed."}</p>
              <div className="flex bg-lavender rounded-full p-1 mb-5" role="tablist">
                {[["email", "Email", Mail], ["phone", "Mobile", Smartphone]].map(([k, l, Icon]) => (
                  <button key={k} role="tab" aria-selected={channel === k} disabled={!avail[k]} onClick={() => { setChannel(k); setIdentifier(""); setErr(""); }} className={`flex-1 rounded-full py-2.5 text-sm font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-40 ${channel === k ? "bg-white text-plum shadow-sm" : "text-muted"}`}><Icon size={15} />{l}</button>
                ))}
              </div>
              <form onSubmit={(e) => { e.preventDefault(); send(); }} className="space-y-4">
                <div>
                  <label className="label" htmlFor="ident">{channel === "email" ? "Email address" : "Mobile number"}</label>
                  {channel === "email"
                    ? <input id="ident" type="email" required value={identifier} onChange={e => setIdentifier(e.target.value)} className="input" autoComplete="email" placeholder="you@example.com" />
                    : <div className="flex"><span className="input !w-auto !rounded-r-none bg-blush text-muted">+91</span><input id="ident" type="tel" required inputMode="numeric" maxLength={10} value={identifier} onChange={e => setIdentifier(e.target.value.replace(/\D/g, ""))} className="input !rounded-l-none -ml-px" autoComplete="tel-national" placeholder="10-digit mobile" /></div>}
                </div>
                <ErrorBox>{err}</ErrorBox>
                <button className="btn btn-primary w-full py-3.5" disabled={busy || cooldown > 0}>{busy ? <Spinner size={18} /> : cooldown > 0 ? `Try again in ${cooldown}s` : "Send one-time code"}</button>
              </form>
              <button onClick={() => { setStep("password"); setErr(""); }} className="text-sm text-berry mt-5 w-full text-center hover:underline">Log in with password instead</button>
            </>
          )}

          {step === "code" && (
            <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="space-y-4 mt-2">
              <p className="text-muted text-sm">Enter the 6-digit code we sent to <b className="text-ink">{sentTo}</b>. It's valid for 10 minutes.</p>
              {dev && <p className="text-xs rounded-lg bg-amber-50 text-amber-800 px-3 py-2">Development mode — your code is <b>{dev}</b></p>}
              <OtpInput value={code} onChange={setCode} autoFocus />
              <ErrorBox>{err}</ErrorBox>
              <button className="btn btn-primary w-full py-3.5" disabled={busy || code.length !== 6}>{busy ? <Spinner size={18} /> : "Verify & continue"}</button>
              <div className="flex justify-between text-sm">
                <button type="button" onClick={() => { setStep("id"); setErr(""); }} className="text-muted hover:text-berry flex items-center gap-1"><ArrowLeft size={14} /> Change {channel === "email" ? "email" : "number"}</button>
                <button type="button" onClick={send} disabled={cooldown > 0 || busy} className="text-berry disabled:text-muted">{cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}</button>
              </div>
            </form>
          )}

          {step === "profile" && (
            <form onSubmit={(e) => { e.preventDefault(); signup(); }} className="space-y-4 mt-2">
              <p className="text-muted text-sm flex items-center gap-1.5"><BadgeCheck size={16} className="text-success" /> {channel === "email" ? "Email" : "Mobile"} verified. Tell us a little about you.</p>
              <div><label className="label" htmlFor="nm">Full name</label><input id="nm" required value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} className="input" autoComplete="name" autoFocus /></div>
              <div><label className="label" htmlFor="ot">{channel === "email" ? "Mobile number (optional)" : "Email (optional)"}</label><input id="ot" value={profile.other} onChange={e => setProfile({ ...profile, other: e.target.value })} className="input" type={channel === "email" ? "tel" : "email"} placeholder={channel === "email" ? "For delivery updates" : "For order emails"} /><p className="text-[11px] text-muted mt-1">You can verify it later from your profile.</p></div>
              <div><label className="label" htmlFor="pw">Password (optional)</label><input id="pw" type="password" minLength={8} value={profile.password} onChange={e => setProfile({ ...profile, password: e.target.value })} className="input" autoComplete="new-password" placeholder="Min 8 characters — or always log in with OTP" /></div>
              <label className="flex items-start gap-2 text-sm text-ink/80"><input type="checkbox" className="accent-berry w-4 h-4 mt-0.5" checked={profile.marketingEmail} onChange={e => setProfile({ ...profile, marketingEmail: e.target.checked })} /> Email me new drops, festive sales & BerryClub offers</label>
              <label className="flex items-start gap-2 text-sm text-ink/80"><input type="checkbox" className="accent-berry w-4 h-4 mt-0.5" checked={profile.marketingWhatsapp} onChange={e => setProfile({ ...profile, marketingWhatsapp: e.target.checked })} /> Send me offers on WhatsApp</label>
              <ErrorBox>{err}</ErrorBox>
              <button className="btn btn-primary w-full py-3.5" disabled={busy}>{busy ? <Spinner size={18} /> : "Create my account"}</button>
              <p className="text-[11px] text-muted text-center">By continuing you agree to our <Link to="/terms" className="underline">Terms</Link> and <Link to="/privacy-policy" className="underline">Privacy Policy</Link>. You can unsubscribe any time.</p>
            </form>
          )}

          {step === "password" && (
            <form onSubmit={(e) => { e.preventDefault(); pwLogin(); }} className="space-y-4 mt-4">
              <div><label className="label" htmlFor="pi">Email or mobile number</label><input id="pi" required value={identifier} onChange={e => setIdentifier(e.target.value)} className="input" autoComplete="username" /></div>
              <div><label className="label" htmlFor="pp">Password</label><input id="pp" type="password" required value={password} onChange={e => setPassword(e.target.value)} className="input" autoComplete="current-password" /></div>
              <ErrorBox>{err}</ErrorBox>
              <button className="btn btn-primary w-full py-3.5" disabled={busy}>{busy ? <Spinner size={18} /> : "Log in"}</button>
              <p className="text-xs text-muted text-center">Forgot your password? <button type="button" onClick={() => { setStep("id"); setErr(""); }} className="text-berry underline">Log in with a one-time code</button> — then set a new one in your profile.</p>
            </form>
          )}
          <p className="text-xs text-muted mt-8 text-center">Browse and fill your bag without an account — you'll only need to log in to place the order.</p>
        </div>
      </div>
    </div>
  );
}

// ─── Orders ──────────────────────────────────────────────────────────
const RETURN_REASONS = ["Item damaged", "Defective / not working", "Wrong item received", "Item missing from package", "Looks different from photos", "Size/fit issue", "Other"];

function ReturnForm({ order, onDone, onClose }) {
  const [reason, setReason] = useState("");
  const [comments, setComments] = useState("");
  const [files, setFiles] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef();
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    if (!reason) return setErr("Please choose a reason");
    const fd = new FormData(); fd.append("reason", reason); fd.append("comments", comments); files.forEach(f => fd.append("images", f));
    setBusy(true);
    try { onDone(await api(`/account/orders/${order.orderNumber}/return`, { method: "POST", body: fd })); } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  return (
    <Modal title="Request a return" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div><label className="label" htmlFor="rr">Reason</label><select id="rr" className="input" value={reason} onChange={e => setReason(e.target.value)}><option value="">Choose a reason</option>{RETURN_REASONS.map(r => <option key={r}>{r}</option>)}</select></div>
        <div><label className="label" htmlFor="rcm">Comments</label><textarea id="rcm" rows={3} maxLength={1000} className="input resize-none" value={comments} onChange={e => setComments(e.target.value)} placeholder="Tell us what went wrong" /></div>
        <div>
          <p className="label">Photos (helps us approve faster, up to 4)</p>
          <div className="flex flex-wrap gap-2">
            {files.map((f, i) => <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden ring-1 ring-line"><img src={URL.createObjectURL(f)} alt="" className="w-full h-full object-cover" /><button type="button" onClick={() => setFiles(x => x.filter((_, j) => j !== i))} className="absolute top-0.5 right-0.5 bg-white rounded-full p-0.5" aria-label="Remove"><X size={12} /></button></div>)}
            {files.length < 4 && <button type="button" onClick={() => ref.current?.click()} className="w-16 h-16 rounded-lg border-2 border-dashed border-lavender-dark grid place-items-center text-muted hover:text-berry" aria-label="Add photos"><Camera size={20} /></button>}
            <input ref={ref} type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={e => { setFiles(f => [...f, ...[...e.target.files].filter(x => x.size <= 5 * 1048576)].slice(0, 4)); e.target.value = ""; }} />
          </div>
        </div>
        <ErrorBox>{err}</ErrorBox>
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? <Spinner size={16} /> : "Submit return request"}</button>
      </form>
    </Modal>
  );
}

function OrderPanel({ number, onBack }) {
  const { data: o, setData, loading } = useApi(`/account/orders/${number}`);
  const toast = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [ret, setRet] = useState(false);
  if (loading) return <div className="py-10 grid place-items-center"><Spinner className="text-berry" /></div>;
  if (!o) return <EmptyState icon={Package} title="Order not found" />;
  const cancel = async () => {
    setBusy(true);
    try { setData(await api(`/account/orders/${o.orderNumber}/cancel`, { method: "POST", body: { reason } })); toast("Order cancelled"); setConfirmCancel(false); }
    catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <div className="space-y-5 animate-fade-up">
      <button onClick={onBack} className="text-sm text-muted hover:text-berry flex items-center gap-1"><ArrowLeft size={15} /> All orders</button>
      <div className="rounded-2xl ring-1 ring-line bg-white p-5 sm:p-6">
        <div className="flex flex-wrap justify-between gap-3 mb-6">
          <div><p className="text-xs text-muted">Order</p><p className="font-semibold text-lg">{o.orderNumber}</p><p className="text-xs text-muted">Placed {fmtDate(o.createdAt, true)}</p></div>
          <Badge className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
        </div>
        <OrderTimeline order={o} />
        <div className="flex flex-wrap gap-2 mt-6">
          {o.canCancel && <button onClick={() => setConfirmCancel(true)} className="btn btn-sm text-rose-600 ring-1 ring-rose-200 bg-rose-50"><XCircle size={15} /> Cancel order</button>}
          {o.canReturn && <button onClick={() => setRet(true)} className="btn btn-sm btn-outline"><Undo2 size={15} /> Request return</button>}
          {!o.canCancel && !o.canReturn && o.status !== "cancelled" && (o.cancelBlockedReason || o.returnBlockedReason) && <p className="text-xs text-muted">{o.status === "delivered" ? o.returnBlockedReason : o.cancelBlockedReason}</p>}
        </div>
      </div>
      <div className="rounded-2xl ring-1 ring-line bg-white p-5 sm:p-6">
        <OrderDetails order={o}>
          {["delivered", "return_requested", "returned"].includes(o.status) && (
            <div className="mt-4">
              <p className="text-sm font-semibold mb-2">Share your thoughts</p>
              <div className="flex flex-wrap gap-2">
                {o.items.filter(i => i.productId).map(i => o.reviewedProductIds?.includes(i.productId)
                  ? <span key={i.id} className="text-xs text-success flex items-center gap-1"><Check size={13} /> Reviewed: {i.name}</span>
                  : <Link key={i.id} to={`/product/${i.productId}#reviews`} className="btn btn-xs bg-white ring-1 ring-line text-ink"><Star size={13} className="text-amber-400" /> Review {i.name.slice(0, 24)}</Link>)}
              </div>
            </div>
          )}
        </OrderDetails>
      </div>
      {confirmCancel && (
        <Modal title="Cancel this order?" onClose={() => setConfirmCancel(false)}>
          <p className="text-sm text-muted">{o.paymentStatus === "paid" ? "Your payment will be refunded to the original method in 5–7 business days." : "Nothing will be charged."}</p>
          <select className="input mt-4" value={reason} onChange={e => setReason(e.target.value)} aria-label="Reason">
            <option value="">Reason (optional)</option>{["Ordered by mistake", "Found a better price", "Delivery is too slow", "Want to change items/address", "Other"].map(r => <option key={r}>{r}</option>)}
          </select>
          <div className="flex gap-2 mt-5"><button onClick={cancel} disabled={busy} className="btn btn-primary flex-1">{busy ? <Spinner size={16} /> : "Yes, cancel order"}</button><button onClick={() => setConfirmCancel(false)} className="btn btn-ghost">Keep order</button></div>
        </Modal>
      )}
      {ret && <ReturnForm order={o} onClose={() => setRet(false)} onDone={(x) => { setData(x); setRet(false); toast("Return requested — we'll review it shortly"); }} />}
    </div>
  );
}

function Orders() {
  const [params, setParams] = useSearchParams();
  const open = params.get("order");
  const { data, loading } = useApi(open ? null : "/account/orders");
  const select = (n) => { const p = new URLSearchParams(params); n ? p.set("order", n) : p.delete("order"); setParams(p); window.scrollTo({ top: 0, behavior: "smooth" }); };
  if (open) return <OrderPanel number={open} onBack={() => select(null)} />;
  if (loading) return <div className="py-10 grid place-items-center"><Spinner className="text-berry" /></div>;
  if (!data?.length) return <EmptyState icon={ShoppingBag} title="No orders yet" text="When you place an order, it'll show up here." cta="Start shopping" />;
  return (
    <ul className="space-y-3">
      {data.map(o => (
        <li key={o.id}>
          <button onClick={() => select(o.orderNumber)} className="w-full text-left rounded-2xl ring-1 ring-line bg-white p-4 sm:p-5 hover:ring-berry/50 hover:shadow-card transition">
            <div className="flex flex-wrap items-center gap-3 justify-between">
              <div><p className="font-semibold">{o.orderNumber}</p><p className="text-xs text-muted">{fmtDate(o.createdAt)} · {inr(o.total)} · {o.paymentMethod === "cod" ? "COD" : "Prepaid"}</p></div>
              <Badge className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
            </div>
            <div className="flex items-center gap-2 mt-3">
              <div className="flex gap-2 overflow-hidden flex-1">{o.items.slice(0, 5).map(i => <img key={i.id} src={img(i.image)} alt={i.name} className="w-12 h-14 rounded-lg object-cover bg-blush shrink-0" />)}</div>
              <span className="text-sm text-berry font-medium flex items-center">Track & manage <ChevronRight size={16} /></span>
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

// ─── BerryClub ───────────────────────────────────────────────────────
function Rewards() {
  const { data, loading } = useApi("/account/rewards");
  const toast = useToast();
  if (loading || !data) return <div className="py-10 grid place-items-center"><Spinner className="text-berry" /></div>;
  const r = data.rules;
  const copy = async (c) => { try { await navigator.clipboard.writeText(c); toast("Voucher code copied"); } catch { /* ignore */ } };
  const val = (v) => v.type === "flat" ? `${inr(v.value)} OFF` : `${v.value}% OFF${v.max_discount ? ` (up to ${inr(v.max_discount)})` : ""}`;
  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-gradient-to-br from-plum-dark via-plum to-berry-dark text-white p-6 sm:p-8 shadow-lift relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-gold/20 blur-2xl" aria-hidden />
        <p className="flex items-center gap-2 font-semibold"><Crown size={18} className="text-gold" /> BerryClub stamp card</p>
        <div className="grid grid-cols-5 gap-2 sm:gap-4 mt-5 max-w-md" aria-label={`${data.stampsInCard} of ${r.stampsNeeded} stamps collected`}>
          {Array.from({ length: r.stampsNeeded }).map((_, i) => {
            const on = i < data.stampsInCard;
            return (
              <div key={i} className={`aspect-square rounded-full grid place-items-center border-2 border-dashed transition duration-500 ${on ? "bg-gold border-gold text-plum-dark animate-pop" : "border-white/40 text-white/40"}`} style={{ animationDelay: `${i * 0.08}s` }}>
                {on ? <span className="font-script text-xl sm:text-2xl leading-none">BB</span> : <span className="text-xs">{i + 1}</span>}
              </div>
            );
          })}
        </div>
        <div className="mt-6 max-w-md">
          <div className="h-2 rounded-full bg-white/20 overflow-hidden"><div className="h-full bg-gold rounded-full transition-all duration-700" style={{ width: `${(data.stampsInCard / r.stampsNeeded) * 100}%` }} /></div>
          <p className="text-sm text-white/85 mt-2">{data.toNextReward === r.stampsNeeded && data.totalStamps > 0 ? "Card complete — voucher unlocked! " : ""}{data.toNextReward} more qualifying order{data.toNextReward > 1 ? "s" : ""} to unlock {r.voucherType === "flat" ? `${inr(r.voucherValue)}` : `${r.voucherValue}%`} OFF</p>
        </div>
        <div className="grid grid-cols-3 gap-3 mt-6 max-w-md text-center">
          {[["Total stamps", data.totalStamps], ["Qualifying orders", data.qualifyingOrders], ["Vouchers ready", data.available.length]].map(([l, v]) => <div key={l} className="rounded-xl bg-white/10 p-3"><p className="text-2xl font-bold">{v}</p><p className="text-[11px] text-white/75">{l}</p></div>)}
        </div>
      </div>
      <p className="text-xs text-muted">Earn 1 stamp when an order worth {inr(r.minOrder)}+ (after discounts) is delivered. Every {r.stampsNeeded} stamps unlock a voucher valid on orders above {inr(r.voucherMinOrder)} for {r.validityDays} days. Cancelled, failed, returned or refunded orders don't count.</p>

      {[["Available vouchers", data.available, true], ["Used vouchers", data.used], ["Expired", data.expired]].map(([title, list, live]) => list.length > 0 && (
        <div key={title}>
          <h3 className="font-semibold mb-3">{title}</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {list.map(v => (
              <div key={v.code} className={`relative rounded-2xl p-4 ring-1 ${live ? "ring-gold bg-ivory" : "ring-line bg-white opacity-75"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-bold text-lg text-plum">{val(v)}</p><p className="text-xs text-muted">On orders above {inr(v.min_order)}</p></div>
                  <Ticket className={live ? "text-gold-dark" : "text-muted"} />
                </div>
                <div className="flex items-center justify-between mt-3">
                  <button onClick={() => live && copy(v.code)} className={`font-mono text-sm font-bold rounded-lg border border-dashed px-2 py-1 ${live ? "border-berry text-berry hover:bg-berry-light" : "border-line text-muted"}`} disabled={!live}>{v.code}{live && <Copy size={12} className="inline ml-1" />}</button>
                  <p className="text-[11px] text-muted">{v.status === "used" ? `Used ${fmtDate(v.used_at)}` : v.status === "reserved" ? "In use on a pending order" : v.status === "revoked" ? "Revoked" : `${v.status === "expired" ? "Expired" : "Valid till"} ${v.expires_at}`}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      {data.stamps.length > 0 && (
        <div>
          <h3 className="font-semibold mb-2">Stamp history</h3>
          <ul className="text-sm divide-y divide-line rounded-xl ring-1 ring-line bg-white">
            {data.history.map((h, i) => <li key={i} className="px-4 py-2.5 flex justify-between gap-3"><span>{{ stamp_earned: "⭐ Stamp earned", stamp_revoked: "↩️ Stamp removed", stamp_restored: "⭐ Stamp restored", voucher_issued: "🎟️ Voucher unlocked", voucher_used: "✅ Voucher used", voucher_returned: "↩️ Voucher returned", voucher_revoked: "Voucher revoked", voucher_restored: "🎟️ Voucher restored" }[h.kind] || h.kind} <span className="text-muted">· {h.note}</span></span><span className="text-xs text-muted shrink-0">{fmtDate(h.created_at)}</span></li>)}
          </ul>
        </div>
      )}
      <Link to="/shop" className="btn btn-primary">Shop & collect stamps</Link>
    </div>
  );
}

// ─── Address book ────────────────────────────────────────────────────
function Addresses() {
  const { data, setData, loading } = useApi("/account/addresses");
  const { states } = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [edit, setEdit] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  if (loading) return <div className="py-10 grid place-items-center"><Spinner className="text-berry" /></div>;
  const save = async (e) => {
    e.preventDefault();
    const er = validateAddress(edit); setErrors(er); if (Object.keys(er).length) return;
    setBusy(true);
    try { setData(await api(edit.id ? `/account/addresses/${edit.id}` : "/account/addresses", { method: edit.id ? "PUT" : "POST", body: edit })); setEdit(null); toast("Address saved"); }
    catch (e2) { toast(e2.message, "error"); }
    setBusy(false);
  };
  const act = async (path, method) => { try { setData(await api(path, { method })); } catch (e) { toast(e.message, "error"); } };
  return (
    <div>
      <div className="grid sm:grid-cols-2 gap-3">
        {data.map(a => (
          <div key={a.id} className={`rounded-2xl p-4 bg-white ring-1 ${a.isDefault ? "ring-berry" : "ring-line"}`}>
            <p className="font-semibold flex items-center gap-2">{a.name}{a.isDefault && <Badge className="bg-berry-light text-berry ring-berry/20">Default</Badge>}</p>
            <p className="text-sm text-ink/80 mt-1 leading-relaxed">{a.house}, {a.street}{a.landmark && `, near ${a.landmark}`}<br />{a.city}, {a.state} – {a.pincode}<br />{a.phone || <span className="text-rose-600">Mobile number missing</span>}</p>
            <div className="flex gap-3 mt-3 text-xs">
              <button onClick={() => { setEdit({ ...a }); setErrors({}); }} className="text-berry flex items-center gap-1"><Pencil size={13} /> Edit</button>
              {!a.isDefault && <button onClick={() => act(`/account/addresses/${a.id}/default`, "POST")} className="text-plum">Make default</button>}
              <button onClick={() => window.confirm("Delete this address?") && act(`/account/addresses/${a.id}`, "DELETE")} className="text-rose-600 flex items-center gap-1 ml-auto"><Trash2 size={13} /> Delete</button>
            </div>
          </div>
        ))}
        <button onClick={() => { setEdit({ name: user.name, phone: user.phone || "", house: "", street: "", landmark: "", city: "", state: "", pincode: "" }); setErrors({}); }} className="rounded-2xl border-2 border-dashed border-lavender-dark p-6 text-muted hover:text-berry hover:border-berry flex flex-col items-center justify-center gap-2 min-h-32"><Plus /> Add a new address</button>
      </div>
      {edit && (
        <Modal title={edit.id ? "Edit address" : "New address"} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-4">
            <AddressForm value={edit} onChange={(v) => { setEdit({ ...edit, ...v }); setErrors({}); }} errors={errors} states={states} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry w-4 h-4" checked={!!edit.isDefault} onChange={e => setEdit({ ...edit, isDefault: e.target.checked })} /> Make this my default address</label>
            <button className="btn btn-primary w-full" disabled={busy}>{busy ? <Spinner size={16} /> : "Save address"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ─── Profile & security ──────────────────────────────────────────────
function ContactRow({ channel, value, verified, onUpdated }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(value || "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [dev, setDev] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setErr(""); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };
  const Icon = channel === "email" ? Mail : Smartphone;
  return (
    <div className="flex flex-wrap items-center gap-3 py-3 border-b border-line last:border-0">
      <Icon size={18} className="text-berry" />
      <div className="flex-1 min-w-0"><p className="text-sm font-medium truncate">{value || <span className="text-muted">No {channel === "email" ? "email" : "mobile"} added</span>}</p>{value && <p className={`text-[11px] ${verified ? "text-success" : "text-amber-600"}`}>{verified ? "Verified" : "Not verified"}</p>}</div>
      <button onClick={() => { setOpen(true); setV(value || ""); setSent(false); setCode(""); setErr(""); }} className="btn btn-xs bg-white ring-1 ring-line text-ink">{!value ? "Add" : verified ? "Change" : "Verify"}</button>
      {open && (
        <Modal title={`${value ? (verified ? "Change" : "Verify") : "Add"} ${channel === "email" ? "email" : "mobile number"}`} onClose={() => setOpen(false)}>
          {!sent ? (
            <form onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await api("/auth/contact/send", { method: "POST", body: { channel, value: v } }); setSent(true); setDev(r.devCode || ""); }); }} className="space-y-4">
              <input className="input" value={v} onChange={e => setV(e.target.value)} type={channel === "email" ? "email" : "tel"} required autoFocus placeholder={channel === "email" ? "you@example.com" : "10-digit mobile"} />
              <ErrorBox>{err}</ErrorBox>
              <button className="btn btn-primary w-full" disabled={busy}>{busy ? <Spinner size={16} /> : "Send verification code"}</button>
            </form>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); run(async () => { const u = await api("/auth/contact/verify", { method: "POST", body: { channel, value: v, code } }); onUpdated(u); setOpen(false); toast("Verified ✓"); }); }} className="space-y-4">
              <p className="text-sm text-muted">Enter the code sent to <b>{v}</b></p>
              {dev && <p className="text-xs rounded-lg bg-amber-50 text-amber-800 px-3 py-2">Development mode — code <b>{dev}</b></p>}
              <OtpInput value={code} onChange={setCode} autoFocus />
              <ErrorBox>{err}</ErrorBox>
              <button className="btn btn-primary w-full" disabled={busy || code.length !== 6}>{busy ? <Spinner size={16} /> : "Verify"}</button>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}

function Profile() {
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [prefs, setPrefs] = useState({ marketingEmail: user.marketingEmail, marketingWhatsapp: user.marketingWhatsapp });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { setUser(await api("/auth/me", { method: "PUT", body: { name, ...prefs } })); toast("Profile saved"); } catch (e2) { toast(e2.message, "error"); }
    setBusy(false);
  };
  const changePw = async (e) => {
    e.preventDefault();
    try { await api("/auth/password", { method: "PUT", body: pw }); toast("Password saved. Other devices were signed out."); setPw({ currentPassword: "", newPassword: "" }); setUser({ ...user, hasPassword: true }); }
    catch (e2) { toast(e2.message, "error"); }
  };
  const logoutAll = async () => { if (!window.confirm("Sign out from all devices, including this one?")) return; try { await api("/auth/logout-all", { method: "POST" }); } catch { /* ignore */ } logout(); };
  return (
    <div className="space-y-5">
      <form onSubmit={save} className="rounded-2xl ring-1 ring-line bg-white p-5 sm:p-6 space-y-4">
        <h3 className="font-semibold flex items-center gap-2"><UserRound size={18} className="text-berry" /> Personal details</h3>
        <div><label className="label" htmlFor="pn">Name</label><input id="pn" className="input" value={name} onChange={e => setName(e.target.value)} required /></div>
        <div className="rounded-xl ring-1 ring-line px-4">
          <ContactRow channel="email" value={user.email} verified={user.emailVerified} onUpdated={setUser} />
          <ContactRow channel="phone" value={user.phone} verified={user.phoneVerified} onUpdated={setUser} />
        </div>
        <fieldset className="space-y-2">
          <legend className="label">Offers & updates</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry w-4 h-4" checked={prefs.marketingEmail} onChange={e => setPrefs({ ...prefs, marketingEmail: e.target.checked })} /> Promotional emails</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry w-4 h-4" checked={prefs.marketingWhatsapp} onChange={e => setPrefs({ ...prefs, marketingWhatsapp: e.target.checked })} /> Offers on WhatsApp</label>
        </fieldset>
        <button className="btn btn-dark" disabled={busy}>Save changes</button>
      </form>
      <form onSubmit={changePw} className="rounded-2xl ring-1 ring-line bg-white p-5 sm:p-6 grid sm:grid-cols-2 gap-4">
        <h3 className="sm:col-span-2 font-semibold flex items-center gap-2"><KeyRound size={18} className="text-berry" /> {user.hasPassword ? "Change password" : "Set a password (optional)"}</h3>
        {user.hasPassword && <input type="password" className="input" placeholder="Current password" autoComplete="current-password" value={pw.currentPassword} onChange={e => setPw({ ...pw, currentPassword: e.target.value })} required />}
        <input type="password" className="input" placeholder="New password (min 8)" autoComplete="new-password" value={pw.newPassword} onChange={e => setPw({ ...pw, newPassword: e.target.value })} required minLength={8} />
        <div className="sm:col-span-2"><button className="btn btn-outline">{user.hasPassword ? "Update password" : "Set password"}</button></div>
      </form>
      <div className="rounded-2xl ring-1 ring-line bg-white p-5 sm:p-6 flex flex-wrap items-center gap-3 justify-between">
        <p className="text-sm flex items-center gap-2"><ShieldCheck size={18} className="text-success" /> Signed in on a shared or lost device?</p>
        <button onClick={logoutAll} className="btn btn-sm text-rose-600 ring-1 ring-rose-200 bg-rose-50">Sign out everywhere</button>
      </div>
    </div>
  );
}

const TABS = [["orders", "My orders", Package], ["rewards", "BerryClub", Crown], ["addresses", "Addresses", MapPin], ["profile", "Profile", UserRound]];

export default function Account() {
  const { user, loading, logout } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(t => t[0] === params.get("tab")) ? params.get("tab") : "orders";
  useTitle(user ? "My Account" : "Log in");
  if (loading) return <PageLoader />;
  if (!user) return <AuthForms />;
  const go = (t) => setParams({ tab: t });
  return (
    <div className="bg-blush/60 min-h-[70vh] page-enter">
      <div className="container-x max-w-5xl py-8 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <p className="font-script text-4xl text-berry leading-none">Hello,</p>
            <h1 className="font-serif text-4xl font-bold text-plum">{user.name}</h1>
          </div>
          <div className="flex gap-2">
            <Link to="/wishlist" className="btn btn-sm bg-white ring-1 ring-line text-ink"><Heart size={15} /> Wishlist</Link>
            {user.role === "admin" && <Link to="/admin" className="btn btn-dark btn-sm">Admin panel</Link>}
            <button onClick={logout} className="btn btn-outline btn-sm"><LogOut size={15} /> Log out</button>
          </div>
        </div>
        <div className="flex gap-2 mb-6 overflow-x-auto scrollbar-hide" role="tablist">
          {TABS.map(([k, l, Icon]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => go(k)} className={`btn btn-sm shrink-0 ${tab === k ? "btn-dark" : "bg-white ring-1 ring-line text-ink"}`}><Icon size={15} /> {l}</button>
          ))}
        </div>
        <div key={tab} className="page-enter">
          {tab === "orders" && <Orders />}
          {tab === "rewards" && <Rewards />}
          {tab === "addresses" && <Addresses />}
          {tab === "profile" && <Profile />}
        </div>
      </div>
    </div>
  );
}

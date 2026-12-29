import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Lock, Tag, X, Smartphone, HandCoins, ShieldCheck, ChevronLeft, Truck, AlertCircle, ShoppingBag, QrCode, Gift, MapPin, Plus, Check, Pencil, Clock, RefreshCw, Crown, MessageCircle } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useStore } from "../context/StoreContext";
import { useAuth } from "../context/AuthContext";
import { useTitle, loadScript, useInterval } from "../lib/hooks";
import { api, img, uuid } from "../lib/api";
import { inr } from "../lib/format";
import { Spinner, ErrorBox, EmptyState, PageLoader, Modal } from "../components/ui";

const BLANK = { name: "", phone: "", house: "", street: "", landmark: "", city: "", state: "", pincode: "" };

export function AddressForm({ value, onChange, errors = {}, states }) {
  const set = (k) => (e) => onChange({ ...value, [k]: k === "pincode" || k === "phone" ? e.target.value.replace(/[^\d+ ]/g, "") : e.target.value });
  const f = (k, label, props = {}, cls = "") => (
    <div className={cls}>
      <label className="label !mb-1" htmlFor={`a-${k}`}>{label}</label>
      <input id={`a-${k}`} name={k} value={value[k]} onChange={set(k)} className={`input input-sm ${errors[k] ? "!border-rose-400" : ""}`} aria-invalid={!!errors[k]} {...props} />
      {errors[k] && <p className="text-[11px] text-rose-600 mt-0.5">{errors[k]}</p>}
    </div>
  );
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2.5">
      {f("name", "Full name", { autoComplete: "name" })}
      {f("phone", "Mobile number", { type: "tel", inputMode: "numeric", autoComplete: "tel", maxLength: 14, placeholder: "10-digit mobile" })}
      {f("house", "House / Flat no.", { autoComplete: "address-line1", placeholder: "Flat 4B, Rose Apartments" })}
      {f("street", "Street / Locality", { autoComplete: "address-line2", placeholder: "MG Road, Sector 18" })}
      {f("landmark", "Landmark (optional)", { placeholder: "Near City Mall" })}
      {f("pincode", "PIN code", { inputMode: "numeric", maxLength: 6, autoComplete: "postal-code" })}
      {f("city", "City", { autoComplete: "address-level2" })}
      <div>
        <label className="label !mb-1" htmlFor="a-state">State</label>
        <select id="a-state" name="state" value={value.state} onChange={set("state")} className={`input input-sm ${errors.state ? "!border-rose-400" : ""}`} autoComplete="address-level1">
          <option value="">Select state</option>
          {states.map(st => <option key={st}>{st}</option>)}
        </select>
        {errors.state && <p className="text-[11px] text-rose-600 mt-0.5">{errors.state}</p>}
      </div>
    </div>
  );
}

export function validateAddress(a) {
  const e = {};
  if (!a.name.trim()) e.name = "Enter the full name";
  if (!/^[6-9]\d{9}$/.test(a.phone.replace(/\D/g, "").slice(-10))) e.phone = "Enter a valid 10-digit mobile";
  if (!a.house.trim()) e.house = "Enter house / flat no.";
  if (!a.street.trim()) e.street = "Enter street / locality";
  if (!a.city.trim()) e.city = "Enter the city";
  if (!a.state) e.state = "Select the state";
  if (!/^[1-9]\d{5}$/.test(a.pincode)) e.pincode = "Enter a valid 6-digit PIN";
  return e;
}

function QrPayment({ order, onPaid, onClose }) {
  const [qr, setQr] = useState(order.qr);
  const [now, setNow] = useState(() => Date.now());
  const [err, setErr] = useState("");
  const [regen, setRegen] = useState(false);
  const left = Math.max(0, Math.floor((qr.expiresAt - now) / 1000));
  useInterval(() => setNow(Date.now()), 1000);
  useInterval(async () => {
    try {
      const s = await api(`/orders/${order.orderNumber}/payment-status`);
      if (s.paid) onPaid(s.accessToken);
    } catch { /* keep polling */ }
  }, 4000);
  const newQr = async () => {
    setRegen(true); setErr("");
    try { const r = await api(`/orders/${order.orderNumber}/regenerate-qr`, { method: "POST" }); if (r.paid) return; setQr(r.qr); }
    catch (e) { setErr(e.message); }
    setRegen(false);
  };
  return (
    <Modal title="Scan & pay with UPI" onClose={onClose}>
      <div className="text-center">
        <p className="text-sm text-muted">Order <b className="text-ink">{order.orderNumber}</b></p>
        <p className="text-3xl font-bold text-plum mt-1">{inr(qr.amount)}</p>
        <div className="relative mx-auto mt-4 w-64 h-64 rounded-2xl ring-1 ring-line overflow-hidden bg-white grid place-items-center">
          {left > 0 ? <img src={qr.imageUrl} alt={`UPI QR code to pay ${inr(qr.amount)}`} className="w-full h-full object-contain" />
            : <div className="p-6 text-sm text-muted"><Clock className="mx-auto mb-2 text-berry" />This QR has expired.</div>}
        </div>
        {left > 0 ? <p className="text-xs text-muted mt-3">Open GPay, PhonePe, Paytm or any UPI app and scan. Expires in <b className="text-ink">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</b></p>
          : <button onClick={newQr} disabled={regen} className="btn btn-primary btn-sm mt-3">{regen ? <Spinner size={14} /> : <><RefreshCw size={14} /> Generate new QR</>}</button>}
        <div className="mt-4 flex items-center justify-center gap-2 text-sm text-success font-medium"><Spinner size={15} /> Waiting for payment confirmation…</div>
        <p className="text-[11px] text-muted mt-3">We confirm your payment directly with the bank — no need to upload a screenshot. Please don't pay twice.</p>
        <ErrorBox>{err}</ErrorBox>
        <button onClick={onClose} className="btn btn-ghost btn-sm mt-3">Cancel and choose another method</button>
      </div>
    </Modal>
  );
}

export default function Checkout() {
  useTitle("Checkout");
  const { cart, ready: cartReady, reloadCart } = useCart();
  const { settings: s, payments, states } = useStore();
  const { user, loading: authLoading } = useAuth();
  const nav = useNavigate();

  const [addresses, setAddresses] = useState(null);
  const [addressId, setAddressId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newAddr, setNewAddr] = useState(BLANK);
  const [saveAddr, setSaveAddr] = useState(true);
  const [addrErrors, setAddrErrors] = useState({});
  const [email, setEmail] = useState("");
  const [waUpdates, setWaUpdates] = useState(false);
  const [notes, setNotes] = useState("");

  const [payment, setPayment] = useState("");
  const [giftWrap, setGiftWrap] = useState(false);
  const [giftMessage, setGiftMessage] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState("");
  const [couponError, setCouponError] = useState("");
  const [vouchers, setVouchers] = useState([]);
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const [qrOrder, setQrOrder] = useState(null);
  const idem = useRef(uuid());
  const reqId = useRef(0);

  // Load this customer's address book & vouchers
  useEffect(() => {
    if (!user) return;
    setEmail(user.email || "");
    api("/account/addresses").then(list => {
      setAddresses(list);
      const def = list.find(a => a.isDefault) || list[0];
      if (def) setAddressId(def.id); else { setAdding(true); setNewAddr({ ...BLANK, name: user.name || "", phone: user.phone || "" }); }
    }).catch(() => setAddresses([]));
    api("/account/rewards").then(r => setVouchers(r.available.filter(v => v.status === "active"))).catch(() => {});
  }, [user]);

  // Default payment method once options are known
  useEffect(() => {
    if (payment || !quote) return;
    setPayment(quote.qrAvailable ? "upi_qr" : quote.onlineAvailable ? "online" : "cod");
  }, [quote, payment]);

  // Live pricing from the server (from this customer's saved cart)
  const itemsKey = JSON.stringify(cart.map(i => [i.id, i.qty]));
  const refreshQuote = useCallback(() => {
    if (!user || !cart.length) return;
    const id = ++reqId.current;
    setQuoting(true);
    api("/orders/quote", { method: "POST", body: { couponCode: coupon, paymentMethod: payment || "online", giftWrap } })
      .then(q => { if (id !== reqId.current) return; setQuote(q); setQuoteError(""); setCouponError(""); })
      .catch(e => {
        if (id !== reqId.current) return;
        if (coupon && /coupon|code|voucher|first order|Add items|already used|log in/i.test(e.message)) { setCouponError(e.message); setCoupon(""); }
        else setQuoteError(e.message);
      })
      .finally(() => id === reqId.current && setQuoting(false));
  }, [user, cart.length, coupon, payment, giftWrap]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(refreshQuote, 200); return () => clearTimeout(t); }, [refreshQuote, itemsKey]);
  useEffect(() => { if (quote && payment === "cod" && !quote.codAvailable) setPayment(quote.qrAvailable ? "upi_qr" : "online"); }, [quote, payment]);

  if (authLoading || (user && !cartReady)) return <PageLoader />;
  // Login is required to place an order. The bag is kept and merged into the account after login.
  if (!user) return <Navigate to="/account?next=/checkout&reason=checkout" replace />;
  if (!cart.length) return <EmptyState icon={ShoppingBag} title="Your bag is empty" text="Add something you love, then come back to checkout." cta="Continue shopping" />;
  if (!addresses) return <PageLoader />;

  const finish = (orderNumber, token) => { reloadCart(); nav(`/order/${orderNumber}?token=${token}`, { replace: true }); };

  const placeOrder = async () => {
    setError("");
    let body = { paymentMethod: payment, couponCode: coupon, giftWrap, giftMessage: giftWrap ? giftMessage : "", notes, email, whatsappUpdates: waUpdates, idempotencyKey: idem.current, expectedTotal: quote?.total };
    if (adding || !addressId) {
      const e = validateAddress(newAddr);
      setAddrErrors(e);
      if (Object.keys(e).length) { document.querySelector(`[name="${Object.keys(e)[0]}"]`)?.focus(); return; }
      body = { ...body, address: newAddr, saveAddress: saveAddr };
    } else body.addressId = addressId;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setError("Please enter a valid email address or leave it empty."); return; }
    setPlacing(true);
    try {
      const r = await api("/orders", { method: "POST", body });
      if (r.paymentMethod === "cod" || (r.existing && !r.razorpay && !r.qr)) return finish(r.orderNumber, r.accessToken);
      if (r.qr) { setQrOrder(r); setPlacing(false); return; }
      const ok = await loadScript("https://checkout.razorpay.com/v1/checkout.js");
      if (!ok || !window.Razorpay) throw new Error("Couldn't load the payment window. Please check your connection and try again.");
      const rz = r.razorpay;
      const rzp = new window.Razorpay({
        key: rz.key, amount: rz.amount, currency: rz.currency, name: rz.name, description: rz.description,
        image: window.location.origin + "/apple-touch-icon.png",
        order_id: rz.orderId, prefill: rz.prefill, notes: { order_number: r.orderNumber },
        theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--color-berry").trim() || "#b0306a" },
        handler: async (resp) => {
          try { await api("/orders/verify-payment", { method: "POST", body: { orderNumber: r.orderNumber, ...resp } }); } catch (e) { console.error(e); }
          finish(r.orderNumber, r.accessToken);
        },
        modal: {
          ondismiss: () => {
            api("/orders/payment-failed", { method: "POST", body: { orderNumber: r.orderNumber, reason: "Checkout closed by customer" } }).catch(() => {});
            idem.current = uuid();
            setPlacing(false);
            setError("Payment was not completed. You can try again or choose another payment method.");
          },
        },
      });
      rzp.open();
    } catch (e) {
      if (e.status === 409 && e.data?.quote) setQuote(e.data.quote);
      if (e.status === 409 && e.data?.retry) idem.current = uuid();
      setError(e.message);
      setPlacing(false);
    }
  };

  const closeQr = () => {
    api("/orders/payment-failed", { method: "POST", body: { orderNumber: qrOrder.orderNumber, reason: "QR closed by customer" } }).catch(() => {});
    idem.current = uuid();
    setQrOrder(null);
    setError("UPI payment was not completed. If money was deducted, it will be confirmed automatically within a few minutes — check My Account → Orders before paying again.");
  };

  const q = quote;
  const giftOn = s.gift_wrap_enabled === "true";
  const giftFee = Number(s.gift_wrap_fee) || 0;
  const methods = [
    (payments.upiQr && q?.qrAvailable) && ["upi_qr", QrCode, "UPI QR — scan & pay", "Pay instantly by scanning a QR with GPay, PhonePe, Paytm or any UPI app", "Fastest"],
    (payments.online && q?.onlineAvailable) && ["online", Smartphone, "Pay online", "UPI, debit/credit cards, netbanking & wallets — secured by Razorpay", ""],
    ["cod", HandCoins, "Cash on Delivery", q && !q.codAvailable ? "Not available for this order" : `Pay when it arrives. ₹${s.cod_fee} COD handling charge applies.`, ""],
  ].filter(Boolean);
  const step = (n, t, extra) => <h2 className="font-semibold text-base sm:text-lg flex items-center gap-2 mb-4"><span className="w-7 h-7 rounded-full bg-plum text-white text-sm grid place-items-center">{n}</span>{t}{extra}</h2>;

  return (
    <div className="bg-blush/60 min-h-screen page-enter">
      <div className="container-x max-w-6xl py-6 sm:py-8">
        <Link to="/cart" className="inline-flex items-center gap-1 text-sm text-muted hover:text-berry mb-3"><ChevronLeft size={16} /> Back to bag</Link>
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-plum mb-6 flex items-center gap-3">Checkout <Lock size={20} className="text-success" /></h1>

        <div className="grid lg:grid-cols-[1fr_400px] gap-6 items-start">
          <div className="space-y-5">
            <section className="bg-white rounded-2xl ring-1 ring-line p-4 sm:p-6">
              {step(1, "Delivery address", !adding && addresses.length > 0 && <button onClick={() => { setAdding(true); setNewAddr({ ...BLANK, name: user.name || "", phone: user.phone || "" }); }} className="ml-auto text-sm text-berry font-medium flex items-center gap-1"><Plus size={15} /> New address</button>)}
              {!adding && addresses.length > 0 ? (
                <div className="grid sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Saved addresses">
                  {addresses.map(a => (
                    <label key={a.id} className={`relative flex gap-3 p-3 rounded-xl ring-1 cursor-pointer transition text-sm ${addressId === a.id ? "ring-2 ring-berry bg-blush" : "ring-line hover:ring-plum"}`}>
                      <input type="radio" name="addr" className="accent-berry mt-1" checked={addressId === a.id} onChange={() => setAddressId(a.id)} />
                      <span className="leading-snug"><b>{a.name}</b>{a.isDefault && <span className="ml-2 text-[10px] font-bold uppercase text-success">Default</span>}<br />{a.house}, {a.street}{a.landmark && `, near ${a.landmark}`}<br />{a.city}, {a.state} – {a.pincode}<br /><span className="text-muted">{a.phone || <span className="text-rose-600">Add mobile number</span>}</span></span>
                      <Link to="/account?tab=addresses" className="absolute top-2 right-2 p-1 text-muted hover:text-berry" aria-label="Edit addresses"><Pencil size={13} /></Link>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="animate-fade-up">
                  <AddressForm value={newAddr} onChange={(v) => { setNewAddr(v); setAddrErrors({}); }} errors={addrErrors} states={states} />
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-berry w-4 h-4" checked={saveAddr} onChange={e => setSaveAddr(e.target.checked)} /> Save to my address book</label>
                    {addresses.length > 0 && <button onClick={() => setAdding(false)} className="text-sm text-muted hover:text-berry">Use a saved address</button>}
                  </div>
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-line">
                <div>
                  <label className="label !mb-1" htmlFor="email">Email for order updates {user.phone && !user.email ? "(optional)" : ""}</label>
                  <input id="email" type="email" className="input input-sm" value={email} onChange={e => setEmail(e.target.value.trim())} autoComplete="email" placeholder="you@example.com" />
                </div>
                <div>
                  <label className="label !mb-1" htmlFor="notes">Delivery note (optional)</label>
                  <input id="notes" className="input input-sm" value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} placeholder="E.g. call before delivery" />
                </div>
                <label className="sm:col-span-2 flex items-start gap-2 text-sm text-ink/80"><input type="checkbox" className="accent-berry w-4 h-4 mt-0.5" checked={waUpdates} onChange={e => setWaUpdates(e.target.checked)} /> <span><MessageCircle size={14} className="inline text-[#25D366] -mt-0.5" /> Send me order updates on WhatsApp</span></label>
              </div>
            </section>

            <section className="bg-white rounded-2xl ring-1 ring-line p-4 sm:p-6">
              {step(2, "Payment")}
              <div className="space-y-2.5" role="radiogroup" aria-label="Payment method">
                {methods.map(([key, Icon, title, text, tag]) => {
                  const disabled = key === "cod" && q && !q.codAvailable;
                  return (
                    <label key={key} className={`flex gap-3 p-3.5 rounded-xl ring-1 transition ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"} ${payment === key ? "ring-2 ring-berry bg-blush" : "ring-line hover:ring-plum"}`}>
                      <input type="radio" name="payment" disabled={disabled} checked={payment === key} onChange={() => setPayment(key)} className="accent-berry w-4 h-4 mt-1" />
                      <div className="flex-1">
                        <p className="font-semibold flex items-center gap-2 text-sm sm:text-base"><Icon size={17} className="text-berry" /> {title} {tag && <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-700 rounded px-1.5 py-0.5">{tag}</span>}</p>
                        <p className="text-xs text-muted mt-1">{text}</p>
                      </div>
                    </label>
                  );
                })}
                {!payments.online && !payments.upiQr && <p className="text-xs text-muted">Online payments aren't set up yet — Cash on Delivery is available.</p>}
              </div>
            </section>
          </div>

          <aside className="bg-white rounded-2xl ring-1 ring-line p-4 sm:p-6 lg:sticky lg:top-28">
            <h2 className="font-serif text-2xl font-bold text-plum mb-3">Order summary</h2>
            <ul className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {cart.map(i => (
                <li key={i.id} className="flex gap-3 items-center">
                  <div className="relative shrink-0">
                    <img src={img(i.image)} alt="" className="w-12 h-14 rounded-lg object-cover bg-blush" />
                    <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-plum text-white text-[10px] font-bold grid place-items-center">{i.qty}</span>
                  </div>
                  <p className="text-sm flex-1 line-clamp-2">{i.name}</p>
                  <p className="text-sm font-medium">{inr(i.price * i.qty)}</p>
                </li>
              ))}
            </ul>

            {giftOn && (
              <div className={`mt-4 rounded-xl ring-1 p-3 transition ${giftWrap ? "ring-gold bg-ivory" : "ring-line"}`}>
                <label className="flex items-center gap-3 cursor-pointer">
                  {s.gift_wrap_image ? <img src={img(s.gift_wrap_image)} alt="Gift packaging" className="w-14 h-14 rounded-lg object-cover" /> : <span className="w-14 h-14 rounded-lg bg-gradient-to-br from-berry-light to-gold/40 grid place-items-center text-berry"><Gift size={24} /></span>}
                  <span className="flex-1"><b className="text-sm">Add gift packaging</b><br /><span className="text-xs text-muted">Premium wrap & ribbon{giftFee ? ` · ${inr(giftFee)}` : " · Free"}. Prices aren't shown inside.</span></span>
                  <input type="checkbox" className="accent-berry w-5 h-5" checked={giftWrap} onChange={e => setGiftWrap(e.target.checked)} aria-label="Add gift packaging" />
                </label>
                {giftWrap && (
                  <div className="mt-3 animate-fade-up">
                    <label className="label !mb-1" htmlFor="gm">Gift message (optional)</label>
                    <textarea id="gm" rows={2} maxLength={250} value={giftMessage} onChange={e => setGiftMessage(e.target.value)} className="input input-sm resize-none" placeholder="Happy birthday, Riya! 💕" />
                    <p className="text-[10px] text-muted text-right">{giftMessage.length}/250</p>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4">
              {coupon && (q?.couponCode || q?.voucherCode) ? (
                <div className="flex items-center justify-between rounded-xl bg-emerald-50 ring-1 ring-emerald-200 px-3 py-2.5">
                  <p className="text-sm text-emerald-800"><Tag size={14} className="inline mr-1" /><b>{q.couponCode || q.voucherCode}</b> applied — you save {inr(q.discount || q.voucherDiscount)}</p>
                  <button onClick={() => { setCoupon(""); setCouponInput(""); }} className="text-emerald-800 p-1" aria-label="Remove code"><X size={16} /></button>
                </div>
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); setCouponError(""); setCoupon(couponInput.trim().toUpperCase()); }} className="flex gap-2">
                  <input value={couponInput} onChange={e => setCouponInput(e.target.value.toUpperCase())} placeholder="Coupon or voucher code" className="input input-sm uppercase" aria-label="Coupon code" />
                  <button className="btn btn-outline btn-sm px-5" disabled={!couponInput.trim()}>Apply</button>
                </form>
              )}
              {couponError && <p className="text-xs text-rose-600 mt-2" role="alert">{couponError}</p>}
              {!coupon && vouchers.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {vouchers.map(v => <button key={v.code} onClick={() => { setCouponInput(v.code); setCoupon(v.code); }} className="inline-flex items-center gap-1 rounded-full bg-gold/15 text-gold-dark ring-1 ring-gold/40 text-xs font-semibold px-3 py-1 hover:bg-gold/25"><Crown size={12} /> Use BerryClub {v.type === "flat" ? inr(v.value) : `${v.value}%`} voucher</button>)}
                </div>
              )}
            </div>

            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{q ? inr(q.subtotal) : "—"}</dd></div>
              {q?.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Coupon discount</dt><dd className="text-success">− {inr(q.discount)}</dd></div>}
              {q?.voucherDiscount > 0 && <div className="flex justify-between"><dt className="text-muted">BerryClub voucher</dt><dd className="text-success">− {inr(q.voucherDiscount)}</dd></div>}
              {q?.giftWrap && <div className="flex justify-between"><dt className="text-muted">Gift packaging</dt><dd>{q.giftFee ? inr(q.giftFee) : "FREE"}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd>{q ? (q.shippingFee ? inr(q.shippingFee) : <span className="text-success font-medium">FREE</span>) : "—"}</dd></div>
              {q?.codFee > 0 && <div className="flex justify-between"><dt className="text-muted">COD charges</dt><dd>{inr(q.codFee)}</dd></div>}
              <div className="flex justify-between items-center text-lg font-bold border-t border-line pt-3 mt-2">
                <dt>Total</dt><dd className="flex items-center gap-2">{quoting && <Spinner size={14} className="text-muted" />}{q ? inr(q.total) : "—"}</dd>
              </div>
              {q?.savings > 0 && <p className="text-xs text-success font-medium text-right">You're saving {inr(q.savings)} on this order 🎉</p>}
            </dl>
            {q?.amountForFreeShipping > 0 && <p className="mt-2 text-xs text-berry flex gap-1.5"><Truck size={14} /> Add {inr(q.amountForFreeShipping)} more for free shipping</p>}
            {q?.rewardEligible && <p className="mt-1 text-xs text-gold-dark flex gap-1.5"><Crown size={14} /> This order earns a BerryClub stamp once delivered</p>}

            <div className="mt-4 space-y-3">
              {quoteError && <ErrorBox><AlertCircle size={15} className="inline mr-1 -mt-0.5" />{quoteError} <Link to="/cart" className="underline font-medium">Edit bag</Link></ErrorBox>}
              <ErrorBox>{error}</ErrorBox>
              <button onClick={placeOrder} disabled={placing || !q || !!quoteError || quoting || !payment} className="btn btn-primary w-full py-3.5 text-base">
                {placing ? <><Spinner size={18} /> Processing…</> : payment === "cod" ? <><Check size={17} /> Place order · {q ? inr(q.total) : ""}</> : payment === "upi_qr" ? <><QrCode size={17} /> Show UPI QR · {q ? inr(q.total) : ""}</> : <><Lock size={16} /> Pay {q ? inr(q.total) : ""} securely</>}
              </button>
              <p className="text-[11px] text-muted text-center leading-relaxed">
                By placing your order you agree to our <Link to="/terms" className="underline">Terms</Link>, <Link to="/privacy-policy" className="underline">Privacy</Link> and <Link to="/returns" className="underline">Return</Link> policies.
              </p>
              <p className="text-xs text-muted flex items-center justify-center gap-1.5"><ShieldCheck size={14} className="text-success" /> Payments verified with the bank · <MapPin size={13} /> Delivering across India</p>
            </div>
          </aside>
        </div>
      </div>
      {qrOrder && <QrPayment order={qrOrder} onClose={closeQr} onPaid={(token) => finish(qrOrder.orderNumber, token)} />}
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { Heart, ShieldCheck, Leaf, Sparkles, ChevronDown, MapPin, Phone, Mail, Clock, Send, CheckCircle2, Compass } from "lucide-react";
import { useStore } from "../context/StoreContext";
import { useTitle, useApi } from "../lib/hooks";
import { api, img } from "../lib/api";
import { ErrorBox, Spinner, Reveal } from "../components/ui";


const PageHero = ({ eyebrow, title, text }) => (
  <div className="bg-lavender relative overflow-hidden">
    <div className="absolute inset-0 bg-[url('/images/banners/banner4-m.webp')] bg-cover bg-top opacity-60" aria-hidden />
    <div className="relative container-x py-12 sm:py-16 text-center">
      {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
      <h1 className="font-serif text-4xl sm:text-5xl font-bold text-plum">{title}</h1>
      {text && <p className="text-muted mt-3 max-w-xl mx-auto">{text}</p>}
    </div>
  </div>
);

function Team() {
  const { data } = useApi("/team");
  if (!data?.length) return null;
  const leads = data.filter(m => m.kind === "founder" || m.kind === "cofounder");
  const team = data.filter(m => m.kind === "team");
  return (
    <>
      {leads.length > 0 && (
        <section className="container-x py-16">
          <h2 className="font-serif text-4xl font-bold text-plum text-center mb-10">Meet the {leads.length > 1 ? "founders" : "founder"}</h2>
          <Reveal stagger className={`grid gap-8 ${leads.length > 1 ? "md:grid-cols-2" : ""} max-w-4xl mx-auto`}>
            {leads.map(f => (
              <div key={f.id} className="text-center rounded-3xl bg-white ring-1 ring-line p-8 shadow-card hover:shadow-lift hover:-translate-y-1 transition duration-300">
                {f.photo ? <img src={img(f.photo)} alt={f.name} loading="lazy" className="w-40 h-40 rounded-full object-cover mx-auto ring-4 ring-berry-light shadow-card" /> : <div className="w-40 h-40 rounded-full mx-auto bg-lavender grid place-items-center font-serif text-5xl text-plum">{f.name[0]}</div>}
                <h3 className="font-serif text-2xl font-bold mt-5">{f.name}</h3>
                <p className="eyebrow mt-1">{f.role || (f.kind === "founder" ? "Founder" : "Co-Founder")}</p>
                {f.bio && <p className="text-muted mt-3 max-w-md mx-auto leading-relaxed">{f.bio}</p>}
              </div>
            ))}
          </Reveal>
        </section>
      )}
      {team.length > 0 && (
        <section className="bg-blush">
          <div className="container-x py-16">
            <h2 className="font-serif text-4xl font-bold text-plum text-center">Our Team</h2>
            <p className="text-muted text-center mt-2 mb-10">The people who pick, pack and polish every order.</p>
            <Reveal stagger className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 max-w-6xl mx-auto">
              {team.map(m => (
                <div key={m.id} className="rounded-2xl bg-white ring-1 ring-line p-4 text-center hover:-translate-y-1 hover:shadow-card transition duration-300">
                  {m.photo ? <img src={img(m.photo)} alt={m.name} loading="lazy" className="w-20 h-20 rounded-full object-cover mx-auto ring-2 ring-lavender" /> : <div className="w-20 h-20 rounded-full mx-auto bg-lavender grid place-items-center font-serif text-3xl text-plum">{m.name[0]}</div>}
                  <p className="font-semibold mt-3 leading-tight">{m.name}</p>
                  {m.role && <p className="text-xs text-berry font-medium mt-0.5">{m.role}</p>}
                  {m.bio && <p className="text-xs text-muted mt-2 leading-relaxed line-clamp-4">{m.bio}</p>}
                </div>
              ))}
            </Reveal>
          </div>
        </section>
      )}
    </>
  );
}

export function About() {
  useTitle("Our Story");
  const { settings: s } = useStore();
  const values = [
    [Heart, "Inclusivity", "Collections for every style, every budget and every occasion."],
    [ShieldCheck, "Honesty", "Real photos, honest descriptions and quality materials you can trust."],
    [Leaf, "Mindful packaging", "We're moving towards plastic-free, reusable packaging."],
    [Sparkles, "Confidence", "Accessories that make you feel beautiful, every single day."],
  ];
  return (
    <div>
      <PageHero eyebrow="About Berry Blush" title="Our Story" text="Born from a love for sparkle and a belief that style should be for everyone." />
      <section className="container-x py-16 grid md:grid-cols-2 gap-12 items-center">
        <div className="relative max-w-md mx-auto w-full">
          <div className="absolute inset-0 bg-berry-light rounded-[2.5rem] rotate-6" />
          <img src="https://i.pinimg.com/1200x/ec/a8/c2/eca8c2b89457f39d917bc885be888742.jpg" alt="Berry Blush accessories" className="relative rounded-[2.5rem] shadow-lift w-full aspect-[4/5] object-cover ring-8 ring-white" />
        </div>
        <div>
          <h2 className="font-serif text-4xl font-bold text-plum leading-tight">Hello, we're <span className="font-script font-normal text-berry text-5xl">Berry Blush</span></h2>
          <p className="text-ink/80 leading-relaxed mt-5">Your destination for all things sparkle and style. We're passionate about helping you discover pieces that enhance your natural beauty and boost your confidence.</p>
          <p className="text-ink/80 leading-relaxed mt-4">Whether it's everyday essentials or a standout statement piece, our team hand-picks the latest trends, checks every piece for quality, and packs each order with care. Our promise: <b className="text-plum">high-end trends, everyday prices.</b></p>
          <div className="grid grid-cols-3 gap-4 mt-8">
            {[["Pan-India", "Delivery"], ["COD", "Available"], [`${s.return_window_days}-Day`, "Easy returns"]].map(([a, b]) => (
              <div key={b} className="rounded-2xl bg-blush p-4 text-center"><p className="font-serif text-2xl font-bold text-berry">{a}</p><p className="text-xs text-muted">{b}</p></div>
            ))}
          </div>
        </div>
      </section>
      <section className="bg-ivory">
        <div className="container-x py-16">
          <h2 className="font-serif text-4xl font-bold text-plum text-center mb-10">What we stand for</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {values.map(([Icon, t, d]) => (
              <div key={t} className="bg-white rounded-3xl p-7 text-center shadow-card hover:-translate-y-1 transition">
                <div className="w-14 h-14 rounded-2xl bg-blush text-berry grid place-items-center mx-auto"><Icon size={26} /></div>
                <h3 className="font-semibold text-lg mt-4">{t}</h3>
                <p className="text-sm text-muted mt-2 leading-relaxed">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <Team />
      <section className="container-x pb-16 text-center">
        <Link to="/shop" className="btn btn-primary">Shop the collection</Link>
      </section>
    </div>
  );
}

export function Contact() {
  useTitle("Contact Us");
  const { settings: s } = useStore();
  const [f, setF] = useState({ name: "", email: "", phone: "", message: "" });
  const [state, setState] = useState("idle");
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setState("loading"); setErr("");
    try { await api("/contact", { method: "POST", body: f, auth: false }); setState("done"); setF({ name: "", email: "", phone: "", message: "" }); }
    catch (e2) { setErr(e2.message); setState("idle"); }
  };
  const wa = (s.whatsapp_number || "").replace(/\D/g, "");
  return (
    <div>
      <PageHero eyebrow="We'd love to hear from you" title="Contact Us" text="Questions about an order, styling advice, or bulk/gifting enquiries — we reply within 24 hours." />
      <div className="container-x py-14 grid lg:grid-cols-[1fr_1.4fr] gap-8">
        <div className="space-y-4">
          {[[MapPin, "Address", s.store_address], [Phone, "Phone / WhatsApp", s.store_phone], [Mail, "Email", s.store_email], [Clock, "Support hours", s.support_hours]].filter(x => x[2]).map(([Icon, t, v]) => (
            <div key={t} className="flex gap-4 p-5 rounded-2xl bg-blush">
              <div className="w-11 h-11 rounded-full bg-white text-berry grid place-items-center shrink-0"><Icon size={19} /></div>
              <div><p className="text-xs text-muted">{t}</p><p className="font-medium break-all">{v}</p></div>
            </div>
          ))}
          {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="btn w-full bg-[#25D366] text-white hover:bg-[#1eb957]">Chat on WhatsApp</a>}
        </div>
        <form onSubmit={submit} className="rounded-3xl ring-1 ring-line p-6 sm:p-8 bg-white space-y-4">
          {state === "done" ? (
            <div className="text-center py-12"><CheckCircle2 size={56} className="mx-auto text-success" strokeWidth={1.5} /><h2 className="font-serif text-3xl font-bold text-plum mt-4">Message sent!</h2><p className="text-muted mt-2">Thanks for reaching out — we'll reply within 24 hours.</p><button type="button" onClick={() => setState("idle")} className="btn btn-outline mt-6">Send another</button></div>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <div><label className="label">Your name</label><input required className="input" value={f.name} onChange={set("name")} /></div>
                <div><label className="label">Phone (optional)</label><input className="input" value={f.phone} onChange={set("phone")} /></div>
              </div>
              <div><label className="label">Email</label><input type="email" required className="input" value={f.email} onChange={set("email")} /></div>
              <div><label className="label">Message</label><textarea required rows={5} className="input resize-none" value={f.message} onChange={set("message")} placeholder="How can we help? Include your order number if it's about an order." /></div>
              <ErrorBox>{err}</ErrorBox>
              <button className="btn btn-primary w-full py-3.5" disabled={state === "loading"}>{state === "loading" ? <Spinner size={18} /> : <><Send size={16} /> Send message</>}</button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

function FAQItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl ring-1 ring-line bg-white overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full flex justify-between items-center gap-4 text-left px-5 py-4 font-medium" aria-expanded={open}>{q}<ChevronDown size={18} className={`text-berry shrink-0 transition ${open ? "rotate-180" : ""}`} /></button>
      {open && <p className="px-5 pb-5 text-sm text-ink/80 leading-relaxed">{a}</p>}
    </div>
  );
}

export function FAQ() {
  useTitle("FAQs");
  const { settings: s } = useStore();
  const faqs = [
    ["How long does delivery take?", `Orders are dispatched within ${s.dispatch_days} business days and delivered within ${s.delivery_days} business days across India. You'll get an email with tracking details once shipped.`],
    ["Do you offer Cash on Delivery?", `Yes! COD is available across India with a ₹${s.cod_fee} handling charge. Prepaid orders skip this fee.`],
    ["Is shipping free?", `Shipping is free on orders above ₹${s.free_shipping_threshold}. Below that, a flat ₹${s.shipping_fee} applies.`],
    ["What is your return policy?", `If your item arrives damaged, defective or incorrect, request a return from My Account within ${s.return_window_days} days of delivery with photos (an unboxing video helps) and we'll arrange a replacement or refund.`],
    ["How do I track my order?", "Log in and open My Account → My orders to see live tracking from our courier partner. You can also use the Track Order page with your order number and the email or phone used at checkout."],
    ["Do I need an account to order?", "You can browse and fill your bag without an account. To place an order, log in or sign up with a one-time code sent to your email or mobile — your bag is kept."],
    ["What is BerryClub?", "BerryClub is our free loyalty programme. Every delivered order above the qualifying value earns a stamp; collect the required stamps to unlock a discount voucher. You'll find your stamp card in My Account → BerryClub. Cancelled or returned orders don't earn stamps."],
    ["Can I add gift packaging?", "Yes — tick “Add gift packaging” at checkout and add a personal message. We never include prices inside gift orders."],
    ["Is the jewellery skin-friendly?", "We choose nickel-safe, skin-friendly finishes. Keep pieces away from water, perfume and sweat to make them last longer."],
    ["Do you ship internationally?", "Currently we ship across India only. International shipping is coming soon!"],
    ["Can I cancel my order?", "Yes, from My Account → My orders, until the order is handed to the courier. Prepaid orders are refunded to the original payment method in 5–7 business days."],
    ["How do I request a return?", `Open the delivered order in My Account → My orders and tap “Request return” within ${s.return_window_days} days of delivery. Add a reason and photos — you can follow the return and refund status there.`],
  ];
  return (
    <div>
      <PageHero eyebrow="Help centre" title="Frequently Asked Questions" />
      <div className="container-x max-w-3xl py-14 space-y-3">
        {faqs.map(([q, a]) => <FAQItem key={q} q={q} a={a} />)}
        <p className="text-center text-muted pt-8">Still have questions? <Link to="/contact" className="text-berry underline">Contact us</Link></p>
      </div>
    </div>
  );
}

export function Policy({ type }) {
  const { settings: s } = useStore();
  const name = s.legal_business_name || s.store_name;
  const contact = <>{s.store_email} · {s.store_phone}</>;
  const pages = {
    shipping: {
      title: "Shipping Policy",
      body: <>
        <p>We ship to all serviceable PIN codes across India through trusted courier partners.</p>
        <h2>Processing & delivery time</h2>
        <ul><li>Orders are processed and dispatched within <b>{s.dispatch_days} business days</b> (excluding Sundays and public holidays).</li><li>Delivery usually takes <b>{s.delivery_days} business days</b> after dispatch, depending on your location.</li></ul>
        <h2>Shipping charges</h2>
        <ul><li>Free shipping on orders of <b>₹{s.free_shipping_threshold}</b> and above.</li><li>A flat shipping fee of <b>₹{s.shipping_fee}</b> applies to orders below ₹{s.free_shipping_threshold}.</li><li>Cash on Delivery orders carry an additional <b>₹{s.cod_fee}</b> COD handling charge.</li></ul>
        <h2>Tracking</h2>
        <p>Once your order ships, you'll receive an email with the courier name and tracking number. You can also check status anytime on our <Link to="/track-order">Track Order</Link> page.</p>
        <h2>Delays</h2>
        <p>Occasionally, deliveries may be delayed due to weather, festivals or courier issues. We'll keep you informed and help resolve any problem.</p>
        <h2>Contact</h2><p>{contact}</p>
      </>,
    },
    returns: {
      title: "Returns, Refunds & Cancellation",
      body: <>
        <h2>Returns & replacements</h2>
        <p>We want you to love your order. If an item arrives <b>damaged, defective or different from what you ordered</b>, contact us within <b>{s.return_window_days} days of delivery</b>.</p>
        <ul><li>Share your order number along with an unboxing photo/video showing the issue.</li><li>Once approved, we'll arrange a replacement or refund.</li><li>Items must be unused, with original packaging and tags.</li><li>For hygiene reasons, earrings and hair accessories can only be returned if damaged or defective.</li></ul>
        <h2>Cancellation</h2>
        <p>You can cancel your order any time before it is shipped by contacting us with your order number. Once shipped, orders cannot be cancelled but may be returned as per this policy.</p>
        <h2>Refunds</h2>
        <ul><li>Prepaid orders: refunded to the original payment method within <b>5–7 business days</b> of approval.</li><li>COD orders: refunded via UPI or bank transfer to the details you share with us.</li><li>Shipping and COD charges are non-refundable unless the error was ours.</li></ul>
        <h2>Contact</h2><p>{contact}</p>
      </>,
    },
    privacy: {
      title: "Privacy Policy",
      body: <>
        <p>This policy explains how {name} ("we", "us") collects and uses your information when you visit or buy from our website.</p>
        <h2>Information we collect</h2>
        <ul><li>Contact and delivery details you provide at checkout (name, email, phone, address).</li><li>Account details if you create an account (your password is stored encrypted).</li><li>Order history and messages you send us.</li></ul>
        <h2>Payments</h2>
        <p>Online payments are processed securely by Razorpay. We never see or store your card, UPI PIN or bank details.</p>
        <h2>How we use your information</h2>
        <ul><li>To process, ship and support your orders.</li><li>To send order updates by email/SMS/WhatsApp.</li><li>To send newsletters only if you subscribe (you can unsubscribe any time).</li></ul>
        <h2>Sharing</h2>
        <p>We share only what's necessary with courier and payment partners to fulfil your order. We never sell your data.</p>
        <h2>Your choices</h2>
        <p>You may request access to, correction of, or deletion of your personal data by contacting us at {s.store_email}.</p>
        <h2>Cookies & storage</h2>
        <p>We use your browser's local storage to remember your bag, wishlist and login session.</p>
      </>,
    },
    terms: {
      title: "Terms of Service",
      body: <>
        <p>By using this website and placing an order with {name}, you agree to these terms.</p>
        <h2>Products & pricing</h2>
        <ul><li>We try to display colours and details accurately; slight variations may occur due to screens and handcrafted finishes.</li><li>All prices are in Indian Rupees (INR) and inclusive of applicable taxes.</li><li>We may change prices or discontinue products at any time without notice.</li></ul>
        <h2>Orders</h2>
        <ul><li>An order is confirmed only after successful payment (prepaid) or confirmation (COD).</li><li>We reserve the right to cancel orders in case of stock unavailability, pricing errors or suspected fraud. Any amount paid will be fully refunded.</li></ul>
        <h2>Coupons</h2>
        <p>Coupons are subject to their stated conditions, one coupon per order, and cannot be exchanged for cash.</p>
        <h2>Liability</h2>
        <p>Our liability for any order is limited to the amount paid for that order.</p>
        <h2>Governing law</h2>
        <p>These terms are governed by the laws of India. Disputes are subject to the jurisdiction of courts at the location of our registered business address.</p>
        <h2>Contact</h2><p>{contact}</p>
      </>,
    },
  };
  const page = pages[type];
  useTitle(page.title);
  return (
    <div>
      <PageHero title={page.title} />
      <article className="container-x max-w-3xl py-12 prose-policy">{page.body}</article>
    </div>
  );
}

export function NotFound() {
  useTitle("Page not found");
  return (
    <div className="container-x py-24 text-center">
      <Compass size={56} className="mx-auto text-berry" strokeWidth={1.3} />
      <p className="font-script text-6xl text-berry mt-4">Oops!</p>
      <h1 className="font-serif text-3xl font-bold text-plum mt-2">We couldn't find that page</h1>
      <p className="text-muted mt-2">It may have moved — but there's plenty of sparkle elsewhere.</p>
      <div className="flex justify-center gap-3 mt-8"><Link to="/" className="btn btn-primary">Go home</Link><Link to="/shop" className="btn btn-outline">Shop all</Link></div>
    </div>
  );
}

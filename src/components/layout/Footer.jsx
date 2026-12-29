import { useState } from "react";
import { Link } from "react-router-dom";
import { Instagram, Facebook, Youtube, Mail, Phone, MapPin, Send } from "lucide-react";
import { useStore } from "../../context/StoreContext";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";

export function Newsletter() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api("/newsletter", { method: "POST", body: { email }, auth: false });
      toast(r.message); setEmail("");
    } catch (err) { toast(err.message, "error"); }
    setBusy(false);
  };
  return (
    <section className="bg-lavender relative overflow-hidden">
      <div className="absolute inset-0 opacity-50 bg-[url('/images/banners/banner4-m.webp')] bg-cover bg-top" aria-hidden />
      <div className="relative container-x py-14 sm:py-16 text-center">
        <p className="font-script text-4xl sm:text-5xl text-berry">Join the Berry Club</p>
        <h2 className="font-serif text-2xl sm:text-3xl font-bold text-plum mt-1">New drops, secret sales & styling tips</h2>
        <p className="text-muted mt-2 text-sm">No spam — just pretty things, once or twice a month.</p>
        <form onSubmit={submit} className="mt-6 flex max-w-md mx-auto bg-white rounded-full p-1.5 shadow-card">
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Your email address" className="flex-1 min-w-0 bg-transparent px-4 text-sm outline-none" aria-label="Email address" />
          <button disabled={busy} className="btn btn-primary btn-sm px-5"><Send size={14} /> Subscribe</button>
        </form>
      </div>
    </section>
  );
}

export default function Footer() {
  const { settings: s, categories } = useStore();
  const year = new Date().getFullYear();
  const col = "text-sm text-white/70 hover:text-white transition-colors";
  return (
    <footer className="bg-plum-dark text-white">
      <div className="container-x py-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
        <div>
          <p className="font-script text-5xl text-berry-light leading-none">Berry Blush</p>
          <p className="text-sm text-white/70 mt-4 max-w-xs leading-relaxed">{s.store_tagline || "Cute & trendy accessories for everyone."} High-end trends, everyday prices — packed with love in India.</p>
          <div className="flex gap-2 mt-5">
            {s.instagram_url && <a href={s.instagram_url} target="_blank" rel="noreferrer" aria-label="Instagram" className="w-10 h-10 rounded-full bg-white/10 hover:bg-berry grid place-items-center transition"><Instagram size={18} /></a>}
            {s.facebook_url && <a href={s.facebook_url} target="_blank" rel="noreferrer" aria-label="Facebook" className="w-10 h-10 rounded-full bg-white/10 hover:bg-berry grid place-items-center transition"><Facebook size={18} /></a>}
            {s.youtube_url && <a href={s.youtube_url} target="_blank" rel="noreferrer" aria-label="YouTube" className="w-10 h-10 rounded-full bg-white/10 hover:bg-berry grid place-items-center transition"><Youtube size={18} /></a>}
          </div>
        </div>
        <div>
          <h3 className="font-semibold mb-4 text-gold tracking-wide text-sm uppercase">Shop</h3>
          <ul className="space-y-2.5">
            <li><Link className={col} to="/shop">All Products</Link></li>
            {categories.filter(c => c.showInMenu).slice(0, 6).map(c => <li key={c.id}><Link className={col} to={`/category/${c.slug}`}>{c.name}</Link></li>)}
            <li><Link className={col} to="/gifts">Gifts & Combos</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="font-semibold mb-4 text-gold tracking-wide text-sm uppercase">Help</h3>
          <ul className="space-y-2.5">
            <li><Link className={col} to="/track-order">Track Your Order</Link></li>
            <li><Link className={col} to="/shipping-policy">Shipping Policy</Link></li>
            <li><Link className={col} to="/returns">Returns & Refunds</Link></li>
            <li><Link className={col} to="/faq">FAQs</Link></li>
            <li><Link className={col} to="/contact">Contact Us</Link></li>
            <li><Link className={col} to="/privacy-policy">Privacy Policy</Link></li>
            <li><Link className={col} to="/terms">Terms of Service</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="font-semibold mb-4 text-gold tracking-wide text-sm uppercase">Get in touch</h3>
          <ul className="space-y-3 text-sm text-white/75">
            {s.store_address && <li className="flex gap-3"><MapPin size={17} className="shrink-0 mt-0.5 text-berry-light" />{s.store_address}</li>}
            {s.store_phone && <li className="flex gap-3"><Phone size={17} className="shrink-0 mt-0.5 text-berry-light" /><a href={`tel:${s.store_phone.replace(/\s/g, "")}`} className="hover:text-white">{s.store_phone}</a></li>}
            {s.store_email && <li className="flex gap-3"><Mail size={17} className="shrink-0 mt-0.5 text-berry-light" /><a href={`mailto:${s.store_email}`} className="hover:text-white break-all">{s.store_email}</a></li>}
            {s.support_hours && <li className="text-white/50 text-xs pl-8">Support hours: {s.support_hours}</li>}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x py-5 flex flex-col sm:flex-row gap-3 items-center justify-between text-xs text-white/55">
          <p>© {year} {s.legal_business_name || s.store_name}. All rights reserved.{s.gstin ? ` · GSTIN ${s.gstin}` : ""}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {["UPI", "Cards", "NetBanking", "Wallets", "Cash on Delivery"].map(m => <span key={m} className="rounded-md bg-white/10 px-2 py-1">{m}</span>)}
          </div>
        </div>
      </div>
    </footer>
  );
}

export function WhatsAppButton() {
  const { settings } = useStore();
  const n = (settings.whatsapp_number || "").replace(/\D/g, "");
  if (!n) return null;
  return (
    <a
      href={`https://wa.me/${n}?text=${encodeURIComponent("Hi Berry Blush! I have a question 💖")}`}
      target="_blank" rel="noreferrer" aria-label="Chat with us on WhatsApp"
      className="fixed z-40 bottom-5 right-5 w-13 h-13 w-[52px] h-[52px] rounded-full bg-[#25D366] text-white grid place-items-center shadow-lift hover:scale-105 transition"
    >
      <svg viewBox="0 0 32 32" width="28" height="28" fill="currentColor" aria-hidden><path d="M16.04 3C9.4 3 4 8.36 4 14.97c0 2.11.56 4.17 1.62 5.99L4 29l8.25-1.6a12.1 12.1 0 0 0 3.79.61h.01C22.68 28.01 28 22.65 28 16.04 28 9.44 22.68 3 16.04 3Zm0 22.9c-1.18 0-2.34-.2-3.43-.6l-.25-.09-4.9.95.98-4.75-.16-.25a9.83 9.83 0 0 1-1.5-5.2c0-5.46 4.45-9.9 9.27-9.9 5.43 0 9.85 4.44 9.85 9.9 0 5.46-4.42 9.94-9.86 9.94Zm5.4-7.41c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.66.15-.2.3-.76.96-.93 1.16-.17.2-.34.22-.64.07-.3-.15-1.25-.46-2.38-1.47a8.9 8.9 0 0 1-1.65-2.04c-.17-.3-.02-.46.13-.6.13-.14.3-.35.44-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.66-1.6-.91-2.19-.24-.57-.48-.5-.66-.5h-.57c-.2 0-.52.07-.79.37-.27.3-1.03 1-1.03 2.45 0 1.44 1.06 2.84 1.2 3.03.15.2 2.08 3.18 5.04 4.46.7.3 1.25.48 1.68.62.7.22 1.35.19 1.85.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z"/></svg>
    </a>
  );
}

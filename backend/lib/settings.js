import db from "../db.js";

// Every setting the admin can edit from the panel, with its default value.
export const DEFAULT_SETTINGS = {
  store_name: "Berry Blush",
  store_tagline: "Cute & Trendy Accessories For Everyone",
  store_email: "support@berryblush.in",
  store_phone: "+91 85719 34853",
  whatsapp_number: "918571934853",
  support_hours: "Mon–Sat, 12 PM – 5 PM",
  store_address: "Pi 1 & 2, Greater Noida, Uttar Pradesh 201310",
  store_state: "Uttar Pradesh",
  store_pincode: "201310",
  instagram_url: "https://www.instagram.com/berryblush",
  facebook_url: "https://www.facebook.com/berryblush",
  youtube_url: "https://www.youtube.com/@berryblush",
  announcement: "Free shipping on orders above ₹299  •  Cash on Delivery available  •  Use code SUM15 for 15% off",

  // "We are also available on" — leave a link empty to hide that platform
  meesho_url: "",
  flipkart_url: "",
  amazon_url: "",
  meesho_logo: "",
  flipkart_logo: "",
  amazon_logo: "",
  instagram_logo: "",

  shipping_fee: "49",
  free_shipping_threshold: "299",
  cod_enabled: "true",
  cod_fee: "50",
  cod_max_order: "5000",
  online_payment_enabled: "true",
  upi_qr_enabled: "true",
  return_window_days: "7",
  cancel_until_status: "packed",          // customers can cancel up to (and including) this status, if no AWB yet
  dispatch_days: "1–2",
  delivery_days: "4–7",

  gift_wrap_enabled: "true",
  gift_wrap_fee: "30",
  gift_wrap_image: "",

  // BerryClub
  rewards_enabled: "true",
  reward_min_order: "199",
  reward_stamps_needed: "5",
  reward_voucher_type: "flat",            // flat | percent
  reward_voucher_value: "150",
  reward_voucher_max: "150",
  reward_voucher_min_order: "249",
  reward_voucher_validity_days: "90",
  berryclub_tagline: "Join BerryClub and enjoy up to 10% OFF on eligible purchases!",
  berryclub_welcome_coupon: "WELCOME10",

  reviews_require_approval: "true",

  // Invoices (GST details must match your registration — leave GSTIN empty if not registered)
  legal_business_name: "Berry Blush",
  gstin: "",
  gst_rate: "0",
  default_hsn: "7117",
  invoice_prefix: "BB",
  invoice_footer: "Thank you for shopping with Berry Blush!",

  // Shiprocket (non-secret options; login is in backend/.env)
  shiprocket_pickup_location: "Primary",
  shiprocket_auto_sync: "true",
  shiprocket_default_weight_grams: "250",
  shiprocket_length_cm: "15",
  shiprocket_breadth_cm: "12",
  shiprocket_height_cm: "5",

  // WhatsApp templates (must be approved in Meta WhatsApp Manager)
  whatsapp_order_template: "",
  whatsapp_template_language: "en",
};

// Settings that the public website never needs
const PRIVATE_KEYS = new Set([
  "shiprocket_pickup_location", "shiprocket_auto_sync", "shiprocket_default_weight_grams", "shiprocket_length_cm",
  "shiprocket_breadth_cm", "shiprocket_height_cm", "whatsapp_order_template", "whatsapp_template_language",
  "invoice_prefix", "default_hsn", "gst_rate", "invoice_footer",
]);

export function getSettings() {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) out[r.key] = r.value;
  return out;
}

export function getPublicSettings() {
  const s = getSettings();
  const out = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (!PRIVATE_KEYS.has(k)) out[k] = s[k];
  return out;
}

const URL_KEYS = ["instagram_url", "facebook_url", "youtube_url", "meesho_url", "flipkart_url", "amazon_url"];
const MEDIA_KEYS = ["meesho_logo", "flipkart_logo", "amazon_logo", "instagram_logo", "gift_wrap_image"];
const NUM_KEYS = ["shipping_fee", "free_shipping_threshold", "cod_fee", "cod_max_order", "return_window_days", "gift_wrap_fee", "reward_min_order", "reward_stamps_needed", "reward_voucher_value", "reward_voucher_max", "reward_voucher_min_order", "reward_voucher_validity_days", "gst_rate", "shiprocket_default_weight_grams", "shiprocket_length_cm", "shiprocket_breadth_cm", "shiprocket_height_cm"];

export function saveSettings(patch) {
  const stmt = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const tx = db.transaction((p) => {
    for (const [k, v] of Object.entries(p)) {
      if (!(k in DEFAULT_SETTINGS)) continue;
      let val = v == null ? "" : String(v).slice(0, 2000);
      // External links must be real https URLs (prevents javascript: links on the storefront)
      if (URL_KEYS.includes(k) && val && !/^https:\/\/[^\s<>"']+$/i.test(val)) continue;
      if (MEDIA_KEYS.includes(k) && val && !/^(https:\/\/[^\s<>"']+|\/uploads\/[\w\-./]+|\/images\/[\w\-./]+)$/i.test(val)) continue;
      if (NUM_KEYS.includes(k) && (val === "" || !Number.isFinite(Number(val)) || Number(val) < 0)) continue;
      stmt.run(k, val);
    }
  });
  tx(patch);
  return getSettings();
}

// Small key/value store for internal state (API tokens, counters)
export const kv = {
  get(key) {
    const r = db.prepare("SELECT value, expires_at FROM kv WHERE key = ?").get(key);
    if (!r) return null;
    if (r.expires_at && r.expires_at < Date.now()) return null;
    return r.value;
  },
  set(key, value, ttlMs) {
    db.prepare("INSERT INTO kv (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at")
      .run(key, String(value), ttlMs ? Date.now() + ttlMs : null);
  },
  del(key) { db.prepare("DELETE FROM kv WHERE key = ?").run(key); },
};

export const num = (v, d = 0) => (v !== "" && v != null && Number.isFinite(Number(v)) ? Number(v) : d);
export const bool = (v) => v === true || v === "true" || v === "1" || v === 1;

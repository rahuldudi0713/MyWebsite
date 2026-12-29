import { Router } from "express";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import db from "../db.js";
import { optionalAuth } from "../lib/auth.js";
import { mapProduct, mapCategory, parse } from "../lib/mappers.js";
import { getPublicSettings, getSettings, num, bool } from "../lib/settings.js";
import { razorpayEnabled, qrEnabled, config } from "../lib/config.js";
import { clean, isEmail, normEmail, int, INDIAN_STATES } from "../lib/validate.js";
import { notifyContact } from "../lib/notify.js";
import { reviewSummary } from "../lib/reviews.js";
import { rules as rewardRules } from "../lib/rewards.js";
import { todayIST } from "../lib/pricing.js";

const r = Router();
const formLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15 * config.rateMultiplier, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Please try again later." } });

// ─── Campaigns (festival themes) ─────────────────────────────────────
const nowIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace("T", " ");
export const mapCampaign = (c) => c && ({
  id: c.id, name: c.name, tagline: c.tagline || "", announcement: c.announcement || "",
  bannerDesktop: c.banner_desktop || "", bannerMobile: c.banner_mobile || "", ctaText: c.cta_text || "", ctaLink: c.cta_link || "",
  couponCode: c.coupon_code || "", theme: parse(c.theme, {}), featuredProductIds: parse(c.featured_product_ids, []),
  featuredCategorySlugs: parse(c.featured_category_slugs, []), startsAt: c.starts_at || "", endsAt: c.ends_at || "",
  isActive: !!c.is_active, priority: c.priority,
});
// Highest-priority active campaign whose window includes "now" (IST). None → default look.
export function activeCampaign() {
  const n = nowIST();
  return mapCampaign(db.prepare(`SELECT * FROM campaigns WHERE is_active = 1 AND (starts_at IS NULL OR starts_at = '' OR starts_at <= ?) AND (ends_at IS NULL OR ends_at = '' OR ends_at >= ?)
    ORDER BY priority DESC, id DESC LIMIT 1`).get(n, n));
}

r.get("/config", (_req, res) => {
  res.set("Cache-Control", "no-store");
  const rr = rewardRules();
  const wcCode = String(getSettings().berryclub_welcome_coupon || "").toUpperCase();
  const welcomeCoupon = wcCode ? db.prepare("SELECT code, type, value, max_discount, min_order FROM coupons WHERE code = ? AND is_active = 1 AND (expires_at IS NULL OR expires_at = '' OR expires_at >= ?) AND (usage_limit IS NULL OR used_count < usage_limit)").get(wcCode, todayIST()) : null;
  res.json({
    welcomeCoupon: welcomeCoupon || null,
    settings: getPublicSettings(),
    razorpayKeyId: razorpayEnabled() ? config.razorpay.keyId : "",
    payments: { online: razorpayEnabled(), upiQr: qrEnabled() },
    states: INDIAN_STATES,
    campaign: activeCampaign(),
    rewards: { enabled: rr.enabled, minOrder: rr.minOrder, stampsNeeded: rr.stampsNeeded, voucherType: rr.voucherType, voucherValue: rr.voucherValue, voucherMinOrder: rr.voucherMinOrder },
  });
});

// ─── Categories ──────────────────────────────────────────────────────
r.get("/categories", (_req, res) => {
  const rows = db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category = c.slug AND p.is_active = 1) AS product_count
    FROM categories c WHERE c.is_active = 1 ORDER BY c.highlight DESC, c.sort_order, c.name`).all();
  res.json(rows.map(mapCategory));
});

// ─── Products ────────────────────────────────────────────────────────
r.get("/products", (req, res) => {
  const { category, search, sort = "featured", trending, bestseller, featured, ids, minPrice, maxPrice } = req.query;
  const limit = Math.min(Math.max(int(req.query.limit, 60), 1), 200);
  const where = ["is_active = 1"];
  const params = {};
  if (category && category !== "all") { where.push("category = @category"); params.category = String(category).slice(0, 80); }
  if (search) {
    where.push("(name LIKE @q OR tags LIKE @q OR description LIKE @q OR category LIKE @q)");
    params.q = `%${String(search).slice(0, 60).replace(/[%_]/g, "")}%`;
  }
  if (trending) where.push("is_trending = 1");
  if (bestseller) where.push("is_best_seller = 1");
  if (featured) where.push("(highlight = 1 OR is_best_seller = 1 OR is_trending = 1)");
  if (minPrice !== undefined && minPrice !== "") { where.push("price >= @minP"); params.minP = Math.max(0, int(minPrice, 0)); }
  if (maxPrice !== undefined && maxPrice !== "") { where.push("price <= @maxP"); params.maxP = Math.max(0, int(maxPrice, 1e9)); }
  if (ids) {
    const list = String(ids).split(",").map(Number).filter(Number.isInteger).slice(0, 100);
    if (!list.length) return res.json([]);
    where.push(`id IN (${list.join(",")})`);
  }
  const orderBy = {
    featured: "(stock > 0) DESC, highlight DESC, sort_order ASC, is_best_seller DESC, reviews DESC, id DESC",
    newest: "created_at DESC, id DESC",
    price_asc: "price ASC, id DESC",
    price_desc: "price DESC, id DESC",
    rating: "rating DESC, reviews DESC",
    popular: "is_best_seller DESC, reviews DESC, sort_order ASC",
  }[sort] || "sort_order ASC";
  const rows = db.prepare(`SELECT * FROM products WHERE ${where.join(" AND ")} ORDER BY ${orderBy} LIMIT ${limit}`).all(params);
  res.json(rows.map(mapProduct));
});

// Min/max price for the price slider (per category)
r.get("/products-price-range", (req, res) => {
  const c = req.query.category && req.query.category !== "all" ? String(req.query.category) : null;
  const x = db.prepare(`SELECT MIN(price) min, MAX(price) max FROM products WHERE is_active = 1 ${c ? "AND category = ?" : ""}`).get(...(c ? [c] : []));
  res.json({ min: x.min || 0, max: x.max || 0 });
});

r.get("/products/:idOrSlug", (req, res) => {
  const k = req.params.idOrSlug;
  const row = /^\d+$/.test(k)
    ? db.prepare("SELECT * FROM products WHERE id = ? AND is_active = 1").get(Number(k))
    : db.prepare("SELECT * FROM products WHERE slug = ? AND is_active = 1").get(String(k).slice(0, 120));
  if (!row) return res.status(404).json({ error: "Product not found" });
  let related = db.prepare("SELECT * FROM products WHERE category = ? AND id != ? AND is_active = 1 ORDER BY (stock > 0) DESC, highlight DESC, reviews DESC, ABS(price - ?) LIMIT 12").all(row.category, row.id, row.price);
  if (related.length < 6) {
    const more = db.prepare(`SELECT * FROM products WHERE category != ? AND is_active = 1 AND stock > 0 ORDER BY ABS(price - ?), is_best_seller DESC LIMIT ?`).all(row.category, row.price, 12 - related.length);
    related = [...related, ...more];
  }
  res.json({ ...mapProduct(row), related: related.map(mapProduct), reviewSummary: reviewSummary(row.id) });
});

/**
 * Every offer that applies on the product page — built from live data only
 * (product discount, public coupons, free-shipping threshold, active campaign coupon, BerryClub, gift wrap).
 */
r.get("/products/:id/offers", (req, res) => {
  const p = db.prepare("SELECT * FROM products WHERE id = ? AND is_active = 1").get(int(req.params.id));
  if (!p) return res.status(404).json({ error: "Product not found" });
  const s = getSettings();
  const today = todayIST();
  const offers = [];
  if (p.mrp > p.price) offers.push({ type: "discount", title: `${Math.round(((p.mrp - p.price) / p.mrp) * 100)}% off on MRP`, text: `You save ₹${p.mrp - p.price} — price already applied.`, terms: "Applied automatically." });
  const camp = activeCampaign();
  const coupons = db.prepare(`SELECT * FROM coupons WHERE is_active = 1 AND (is_public = 1 OR code = ?) AND (expires_at IS NULL OR expires_at = '' OR expires_at >= ?) AND (usage_limit IS NULL OR used_count < usage_limit) ORDER BY (code = ?) DESC, min_order`).all(camp?.couponCode || "", today, camp?.couponCode || "");
  for (const c of coupons) {
    const val = c.type === "flat" ? `₹${c.value} off` : `${c.value}% off${c.max_discount ? ` (up to ₹${c.max_discount})` : ""}`;
    const terms = [c.min_order ? `Min. order ₹${c.min_order}` : "No minimum order", c.first_order_only ? "first order only" : "", c.per_user_limit ? `${c.per_user_limit} use${c.per_user_limit > 1 ? "s" : ""} per customer` : "", c.expires_at ? `valid till ${c.expires_at}` : "", c.terms || ""].filter(Boolean).join(" · ");
    offers.push({ type: "coupon", code: c.code, title: `${val} with code ${c.code}`, text: c.description || (camp?.couponCode === c.code ? camp.name : ""), terms });
  }
  const free = num(s.free_shipping_threshold, 0);
  if (free > 0) offers.push({ type: "shipping", title: `Free delivery on orders above ₹${free}`, text: `Otherwise ₹${num(s.shipping_fee, 0)} shipping.`, terms: "Calculated on order value after discounts." });
  const rr = rewardRules();
  if (rr.enabled) offers.push({ type: "rewards", title: `BerryClub: earn a stamp on orders of ₹${rr.minOrder}+`, text: `Collect ${rr.stampsNeeded} stamps to unlock ${rr.voucherType === "flat" ? `₹${rr.voucherValue}` : `${rr.voucherValue}%`} OFF on orders above ₹${rr.voucherMinOrder}.`, terms: "Stamps are added when a qualifying order is delivered. Cancelled/returned orders don't count. Login required." });
  if (bool(s.gift_wrap_enabled)) offers.push({ type: "gift", title: num(s.gift_wrap_fee, 0) ? `Gift packaging for ₹${num(s.gift_wrap_fee, 0)}` : "Free gift packaging", text: "Add a personal message at checkout.", terms: "Optional, selected at checkout." });
  if (bool(s.cod_enabled)) offers.push({ type: "cod", title: "Cash on Delivery available", text: `₹${num(s.cod_fee, 0)} COD handling charge applies.`, terms: `For orders up to ₹${num(s.cod_max_order, 5000)}.` });
  res.json(offers);
});

r.get("/products/:id/reviews", (req, res) => {
  const id = int(req.params.id);
  const sort = { newest: "r.created_at DESC", highest: "r.rating DESC, r.created_at DESC", lowest: "r.rating ASC, r.created_at DESC", photos: "(r.images != '[]') DESC, r.created_at DESC" }[req.query.sort] || "r.created_at DESC";
  const rows = db.prepare(`SELECT r.id, r.rating, r.title, r.comment, r.images, r.display_name, r.order_id, r.created_at FROM reviews r WHERE r.product_id = ? AND r.status = 'approved' ORDER BY ${sort} LIMIT 100`).all(id);
  res.json({
    summary: reviewSummary(id),
    reviews: rows.map(x => ({ id: x.id, rating: x.rating, title: x.title || "", comment: x.comment, images: parse(x.images, []), name: x.display_name, verified: !!x.order_id, date: x.created_at })),
  });
});

// ─── Content ─────────────────────────────────────────────────────────
r.get("/team", (_req, res) => {
  res.json(db.prepare("SELECT id, kind, name, role, photo, bio FROM team_members WHERE is_active = 1 ORDER BY CASE kind WHEN 'founder' THEN 0 WHEN 'cofounder' THEN 1 ELSE 2 END, sort_order, id").all());
});

r.get("/promo", (_req, res) => {
  const n = nowIST();
  res.json(db.prepare(`SELECT id, kind, title, tagline, media_url mediaUrl, poster_url posterUrl, link_url linkUrl FROM promo_media
    WHERE is_active = 1 AND (starts_at IS NULL OR starts_at = '' OR starts_at <= ?) AND (ends_at IS NULL OR ends_at = '' OR ends_at >= ?) ORDER BY sort_order, id`).all(n, n));
});

// ─── Contact & newsletter ────────────────────────────────────────────
r.post("/contact", formLimiter, optionalAuth, (req, res) => {
  const name = clean(req.body.name || [req.body.firstName, req.body.lastName].filter(Boolean).join(" "), 100);
  const email = normEmail(req.body.email);
  const phone = clean(req.body.phone, 20);
  const message = clean(req.body.message, 3000);
  if (!isEmail(email) || !message) return res.status(400).json({ error: "Please enter a valid email and your message" });
  db.prepare("INSERT INTO contacts (name, email, phone, message, user_id) VALUES (?, ?, ?, ?, ?)").run(name, email, phone, message, req.user?.id || null);
  notifyContact({ name, email, phone, message }).catch(() => {});
  res.json({ success: true, message: "Thanks! We'll get back to you within 24 hours." });
});

r.post("/newsletter", formLimiter, (req, res) => {
  const email = normEmail(req.body.email);
  if (!isEmail(email)) return res.status(400).json({ error: "Please enter a valid email" });
  db.prepare("INSERT INTO newsletter (email) VALUES (?) ON CONFLICT(email) DO UPDATE SET unsubscribed_at = NULL").run(email);
  res.json({ success: true, message: "You're on the list! 💌" });
});

// One-click unsubscribe from marketing emails (link in every promotional email)
export const unsubToken = (email) => crypto.createHmac("sha256", config.jwtSecret).update(`unsub|${String(email).toLowerCase()}`).digest("hex").slice(0, 32);
function unsubscribe(req, res) {
  const email = normEmail(req.query.e || req.body?.e);
  const t = String(req.query.t || req.body?.t || "");
  const good = isEmail(email) && t.length === 32 && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(unsubToken(email)));
  if (!good) return res.status(400).send("Invalid unsubscribe link.");
  db.prepare("UPDATE users SET marketing_email = 0 WHERE email = ?").run(email);
  db.prepare("UPDATE newsletter SET unsubscribed_at = CURRENT_TIMESTAMP WHERE email = ?").run(email);
  if (req.method === "POST") return res.json({ ok: true });
  res.type("html").send(`<!doctype html><meta name="viewport" content="width=device-width"><title>Unsubscribed</title><body style="font-family:Arial;padding:40px;text-align:center;color:#2b1d2a"><h2>You're unsubscribed</h2><p>You won't receive promotional emails from ${getSettings().store_name.replace(/[<>&]/g, "")} anymore. Order emails will still be sent.</p><p><a href="/" style="color:#b0306a">Back to the store</a></p></body>`);
}
r.get("/unsubscribe", unsubscribe);
r.post("/unsubscribe", unsubscribe);

export default r;

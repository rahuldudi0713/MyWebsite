import { Router } from "express";
import path from "path";
import rateLimit from "express-rate-limit";
import db from "../db.js";
import { requireAuth } from "../lib/auth.js";
import { config } from "../lib/config.js";
import { mapProduct, mapAddress, mapOrder, publicOrder } from "../lib/mappers.js";
import { clean, int, readAddress } from "../lib/validate.js";
import { getOrderForUser, getOrderById, setStatus, cancelEligibility, returnEligibility, addEvent } from "../lib/orders.js";
import { getRewards } from "../lib/rewards.js";
import { makeUploader } from "../lib/uploads.js";
import { notifyAdmin } from "../lib/notify.js";
import { getSettings, bool } from "../lib/settings.js";
import { refreshProductRating } from "../lib/reviews.js";

/**
 * Everything under /api/account is PER CUSTOMER. Every query is scoped with the user id from the
 * authenticated server-side session (req.user.id). The browser never tells us whose data to load.
 */
const r = Router();
r.use(requireAuth);
const writeLimiter = rateLimit({ windowMs: 60 * 1000, limit: 120 * config.rateMultiplier, standardHeaders: true, legacyHeaders: false, message: { error: "Slow down a little and try again." } });
r.use(writeLimiter);

const uid = (req) => req.user.id;
const MAX_QTY = 20;

// ─── Cart ────────────────────────────────────────────────────────────
function cartOut(userId) {
  const rows = db.prepare(`SELECT c.qty, p.* FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.user_id = ? ORDER BY c.added_at`).all(userId);
  return rows.filter(p => p.is_active).map(p => {
    const m = mapProduct(p);
    return { id: m.id, slug: m.slug, name: m.name, price: m.price, mrp: m.mrp, image: m.image, stock: m.stock, category: m.category, qty: Math.max(1, Math.min(p.qty, m.stock || p.qty, MAX_QTY)) };
  });
}
const product = (id) => db.prepare("SELECT id, stock, is_active FROM products WHERE id = ?").get(int(id));
function upsertCart(userId, productId, qty, mode = "set") {
  const p = product(productId);
  if (!p || !p.is_active) return false;
  const cur = db.prepare("SELECT qty FROM cart_items WHERE user_id = ? AND product_id = ?").get(userId, p.id)?.qty || 0;
  const want = Math.max(0, Math.min(mode === "add" ? cur + qty : qty, MAX_QTY, Math.max(p.stock, 0)));
  if (want <= 0) db.prepare("DELETE FROM cart_items WHERE user_id = ? AND product_id = ?").run(userId, p.id);
  else db.prepare("INSERT INTO cart_items (user_id, product_id, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, product_id) DO UPDATE SET qty = excluded.qty").run(userId, p.id, want);
  return true;
}

r.get("/cart", (req, res) => res.json(cartOut(uid(req))));
r.put("/cart/items/:productId(\\d+)", (req, res) => {
  const qty = int(req.body?.qty, 1);
  if (!upsertCart(uid(req), req.params.productId, Math.max(0, qty), req.body?.mode === "add" ? "add" : "set")) return res.status(404).json({ error: "This product is no longer available" });
  res.json(cartOut(uid(req)));
});
r.delete("/cart/items/:productId(\\d+)", (req, res) => {
  db.prepare("DELETE FROM cart_items WHERE user_id = ? AND product_id = ?").run(uid(req), int(req.params.productId));
  res.json(cartOut(uid(req)));
});
r.delete("/cart", (req, res) => { db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(uid(req)); res.json([]); });
// Guest cart → account cart after login (quantities are added, capped by stock)
r.post("/cart/merge", (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
  db.transaction(() => { for (const it of items) { const q = int(it?.qty, 0); if (q > 0) upsertCart(uid(req), it?.id, Math.min(q, MAX_QTY), "add"); } })();
  res.json(cartOut(uid(req)));
});

// ─── Wishlist ────────────────────────────────────────────────────────
const wishOut = (userId) => db.prepare(`SELECT p.* FROM wishlist_items w JOIN products p ON p.id = w.product_id WHERE w.user_id = ? AND p.is_active = 1 ORDER BY w.added_at DESC`).all(userId).map(mapProduct);
r.get("/wishlist", (req, res) => res.json(wishOut(uid(req))));
r.post("/wishlist/:productId(\\d+)", (req, res) => {
  const p = product(req.params.productId);
  if (!p || !p.is_active) return res.status(404).json({ error: "Product not found" });
  db.prepare("INSERT OR IGNORE INTO wishlist_items (user_id, product_id) VALUES (?, ?)").run(uid(req), p.id);
  res.json(wishOut(uid(req)));
});
r.delete("/wishlist/:productId(\\d+)", (req, res) => {
  db.prepare("DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?").run(uid(req), int(req.params.productId));
  res.json(wishOut(uid(req)));
});
r.post("/wishlist/merge", (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 100).map(int).filter(Boolean);
  const ins = db.prepare("INSERT OR IGNORE INTO wishlist_items (user_id, product_id) SELECT ?, id FROM products WHERE id = ? AND is_active = 1");
  db.transaction(() => { for (const id of ids) ins.run(uid(req), id); })();
  res.json(wishOut(uid(req)));
});

// ─── Address book ────────────────────────────────────────────────────
const addrList = (userId) => db.prepare("SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC").all(userId).map(mapAddress);
r.get("/addresses", (req, res) => res.json(addrList(uid(req))));
r.post("/addresses", (req, res) => {
  const { address: a, error } = readAddress(req.body);
  if (error) return res.status(400).json({ error });
  if (db.prepare("SELECT COUNT(*) n FROM addresses WHERE user_id = ?").get(uid(req)).n >= 20) return res.status(400).json({ error: "You can save up to 20 addresses" });
  db.transaction(() => {
    const first = !db.prepare("SELECT 1 FROM addresses WHERE user_id = ?").get(uid(req));
    const makeDefault = first || !!req.body?.isDefault;
    if (makeDefault) db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(uid(req));
    db.prepare("INSERT INTO addresses (user_id, name, phone, house, street, landmark, city, state, pincode, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(uid(req), a.name, a.phone, a.house, a.street, a.landmark || null, a.city, a.state, a.pincode, makeDefault ? 1 : 0);
  })();
  res.json(addrList(uid(req)));
});
r.put("/addresses/:id", (req, res) => {
  const { address: a, error } = readAddress(req.body);
  if (error) return res.status(400).json({ error });
  const info = db.prepare("UPDATE addresses SET name=?, phone=?, house=?, street=?, landmark=?, city=?, state=?, pincode=? WHERE id = ? AND user_id = ?")
    .run(a.name, a.phone, a.house, a.street, a.landmark || null, a.city, a.state, a.pincode, int(req.params.id), uid(req));
  if (!info.changes) return res.status(404).json({ error: "Address not found" });
  if (req.body?.isDefault) {
    db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(uid(req));
    db.prepare("UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?").run(int(req.params.id), uid(req));
  }
  res.json(addrList(uid(req)));
});
r.post("/addresses/:id/default", (req, res) => {
  const a = db.prepare("SELECT id FROM addresses WHERE id = ? AND user_id = ?").get(int(req.params.id), uid(req));
  if (!a) return res.status(404).json({ error: "Address not found" });
  db.prepare("UPDATE addresses SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE user_id = ?").run(a.id, uid(req));
  res.json(addrList(uid(req)));
});
r.delete("/addresses/:id", (req, res) => {
  const a = db.prepare("SELECT * FROM addresses WHERE id = ? AND user_id = ?").get(int(req.params.id), uid(req));
  if (!a) return res.status(404).json({ error: "Address not found" });
  db.prepare("DELETE FROM addresses WHERE id = ?").run(a.id);
  if (a.is_default) db.prepare("UPDATE addresses SET is_default = 1 WHERE id = (SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1)").run(uid(req));
  res.json(addrList(uid(req)));
});

// ─── Orders ──────────────────────────────────────────────────────────
const withRules = (o) => {
  const c = cancelEligibility(o); const rt = returnEligibility(o);
  const ret = db.prepare("SELECT status, reason, admin_note, refund_amount, created_at, updated_at FROM return_requests WHERE order_id = ?").get(o.id);
  const reviewed = db.prepare("SELECT product_id FROM reviews WHERE user_id = ? AND product_id IN (SELECT product_id FROM order_items WHERE order_id = ?)").all(o.userId, o.id).map(x => x.product_id);
  return { ...publicOrder(o), canCancel: c.ok, cancelBlockedReason: c.ok ? "" : c.reason, canReturn: rt.ok && !ret, returnBlockedReason: rt.ok ? "" : rt.reason, returnRequest: ret || null, reviewedProductIds: reviewed };
};

r.get("/orders", (req, res) => {
  // Unpaid online attempts are hidden; only this customer's orders are ever returned
  const rows = db.prepare(`SELECT * FROM orders WHERE user_id = ? AND NOT (payment_method != 'cod' AND payment_status != 'paid' AND status = 'pending') ORDER BY id DESC LIMIT 100`).all(uid(req));
  res.json(rows.map(o => publicOrder(mapOrder(o, db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(o.id)))));
});

r.get("/orders/:orderNumber", (req, res) => {
  const o = getOrderForUser(req.params.orderNumber, uid(req));
  if (!o) return res.status(404).json({ error: "Order not found" });
  res.json(withRules(o));
});

r.post("/orders/:orderNumber/cancel", async (req, res) => {
  const o = getOrderForUser(req.params.orderNumber, uid(req));
  if (!o) return res.status(404).json({ error: "Order not found" });
  const c = cancelEligibility(o);
  if (!c.ok) return res.status(400).json({ error: c.reason });
  const reason = clean(req.body?.reason, 200) || "Cancelled by customer";
  if (o.shipment.srOrderId) {
    try {
      const { cancelShipment } = await import("../lib/shiprocket.js");
      await cancelShipment(o.id);
    } catch (e) {
      addEvent(o.id, "cancel_request", `Customer asked to cancel; Shiprocket cancel failed: ${e.message}`.slice(0, 280), "customer");
      notifyAdmin(`Cancellation needs attention — ${o.orderNumber}`, `Customer requested cancellation but Shiprocket cancel failed: ${e.message}`).catch(() => {});
      return res.status(409).json({ error: "We couldn't cancel this automatically. Our team has been notified and will contact you shortly." });
    }
  }
  const done = setStatus(o.id, "cancelled", { note: reason, source: "customer", cancelReason: reason });
  notifyAdmin(`Order cancelled by customer — ${o.orderNumber}`, `${reason}${o.paymentStatus === "paid" ? "\n\nThis order was PAID — issue the refund from Admin → Orders." : ""}`).catch(() => {});
  res.json(withRules(done));
});

// Return-request photos are private (stored outside /uploads, visible to admins only)
const returnUpload = makeUploader({ dir: path.join(config.privateUploadsDir, "returns"), mimes: ["image/jpeg", "image/png", "image/webp"], sniff: ["jpg", "png", "webp"], maxBytes: 5 * 1048576, maxFiles: 4, field: "images" });
r.post("/orders/:orderNumber/return", async (req, res) => {
  let files = [];
  try { ({ files } = await returnUpload(req, res)); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  const o = getOrderForUser(req.params.orderNumber, uid(req));
  const drop = () => files.forEach(f => import("fs").then(fs => fs.promises.unlink(f.path).catch(() => {})));
  if (!o) { drop(); return res.status(404).json({ error: "Order not found" }); }
  const rt = returnEligibility(o);
  if (!rt.ok) { drop(); return res.status(400).json({ error: rt.reason }); }
  const reason = clean(req.body?.reason, 120);
  if (!reason) { drop(); return res.status(400).json({ error: "Please choose a reason for the return" }); }
  try {
    db.prepare("INSERT INTO return_requests (order_id, user_id, reason, comments, images) VALUES (?, ?, ?, ?, ?)")
      .run(o.id, uid(req), reason, clean(req.body?.comments, 1000) || null, JSON.stringify(files.map(f => path.basename(f.filename))));
  } catch { drop(); return res.status(409).json({ error: "A return has already been requested for this order" }); }
  const done = setStatus(o.id, "return_requested", { note: reason, source: "customer", notify: false });
  notifyAdmin(`↩️ Return requested — ${o.orderNumber}`, `Reason: ${reason}\n${clean(req.body?.comments, 1000)}`).catch(() => {});
  res.json(withRules(done));
});

// ─── BerryClub ───────────────────────────────────────────────────────
r.get("/rewards", (req, res) => res.json(getRewards(uid(req))));

// ─── Reviews ("Your Thoughts") ───────────────────────────────────────
const reviewUpload = makeUploader({ dir: path.join(config.uploadsDir, "reviews"), mimes: ["image/jpeg", "image/png", "image/webp"], sniff: ["jpg", "png", "webp"], maxBytes: 5 * 1048576, maxFiles: 4, field: "images" });
const reviewLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10 * config.rateMultiplier, standardHeaders: true, legacyHeaders: false, message: { error: "Too many reviews in a short time. Please try later." } });

r.post("/reviews/:productId", reviewLimiter, async (req, res) => {
  let files = [];
  try { ({ files } = await reviewUpload(req, res)); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  const drop = () => files.forEach(f => import("fs").then(fs => fs.promises.unlink(f.path).catch(() => {})));
  const p = db.prepare("SELECT id FROM products WHERE id = ? AND is_active = 1").get(int(req.params.productId));
  if (!p) { drop(); return res.status(404).json({ error: "Product not found" }); }
  const rating = int(req.body?.rating, 0);
  if (rating < 1 || rating > 5) { drop(); return res.status(400).json({ error: "Please choose a star rating" }); }
  const comment = clean(req.body?.comment, 2000);
  if (comment.length < 10) { drop(); return res.status(400).json({ error: "Please write at least a few words (10+ characters)" }); }
  // Verified purchase = this customer has a delivered order containing the product
  const bought = db.prepare(`SELECT o.id FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.user_id = ? AND i.product_id = ? AND o.status IN ('delivered','return_requested','returned') ORDER BY o.id DESC LIMIT 1`).get(uid(req), p.id);
  const first = String(req.user.name || "Customer").trim().split(/\s+/);
  const display = req.body?.anonymous === "true" ? "BerryBlush customer" : `${first[0]}${first[1] ? " " + first[1][0] + "." : ""}`;
  const status = bool(getSettings().reviews_require_approval) ? "pending" : "approved";
  try {
    db.prepare("INSERT INTO reviews (product_id, user_id, order_id, rating, title, comment, images, display_name, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(p.id, uid(req), bought?.id || null, rating, clean(req.body?.title, 100) || null, comment, JSON.stringify(files.map(f => `/uploads/reviews/${path.basename(f.filename)}`)), display, status);
  } catch { drop(); return res.status(409).json({ error: "You've already reviewed this product. Thank you!" }); }
  refreshProductRating(p.id);
  res.json({ success: true, status, message: status === "pending" ? "Thanks! Your review will appear after a quick check." : "Thanks for sharing your thoughts!" });
});

export { getOrderById };
export default r;

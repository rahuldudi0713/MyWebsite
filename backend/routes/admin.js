import { Router } from "express";
import bcrypt from "bcryptjs";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import db from "../db.js";
import { requireAdmin, audit, revokeAllSessions } from "../lib/auth.js";
import { config, razorpayEnabled, qrEnabled, smtpEnabled, smsEnabled, whatsappEnabled, shiprocketEnabled } from "../lib/config.js";
import { mapProduct, mapCategory, mapOrder, slugify, parse } from "../lib/mappers.js";
import { getSettings, saveSettings } from "../lib/settings.js";
import { getOrderById, updateOrderByAdmin, setStatus, addEvent, ORDER_STATUSES } from "../lib/orders.js";
import { clean, int, flag, safeLink, safeMedia, isHttpsUrl } from "../lib/validate.js";
import { sendMail, sendTelegram } from "../lib/notify.js";
import { makeUploader, publicUrl } from "../lib/uploads.js";
import { refundPayment } from "../lib/razorpay.js";
import * as SR from "../lib/shiprocket.js";
import { refreshProductRating } from "../lib/reviews.js";
import { mapCampaign } from "./store.js";
import { emailAudience, whatsappAudience, renderCampaign, runEmailCampaign, runWhatsAppBatch } from "../lib/marketing.js";
import { revokeStampForOrder } from "../lib/rewards.js";

const r = Router();
r.use(requireAdmin);

const TZ = `${Number(process.env.STORE_TZ_OFFSET_MINUTES ?? 330)} minutes`;
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e instanceof SR.ShiprocketError) return res.status(e.status || 502).json({ error: e.message });
    console.error(e);
    res.status(e.status || 500).json({ error: e.expose ? e.message : "Something went wrong" });
  }
};

// ─── Dashboard ───────────────────────────────────────────────────────
r.get("/stats", (_req, res) => {
  const real = "status NOT IN ('cancelled','pending','returned')";
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const stats = {
    revenueTotal: one(`SELECT COALESCE(SUM(total),0) v FROM orders WHERE ${real}`).v,
    revenueMonth: one(`SELECT COALESCE(SUM(total),0) v FROM orders WHERE ${real} AND datetime(created_at, '${TZ}') >= date('now', '${TZ}', 'start of month')`).v,
    ordersToday: one(`SELECT COUNT(*) v FROM orders WHERE ${real} AND date(created_at, '${TZ}') = date('now', '${TZ}')`).v,
    ordersTotal: one(`SELECT COUNT(*) v FROM orders WHERE ${real}`).v,
    toShip: one(`SELECT COUNT(*) v FROM orders WHERE status IN ('confirmed','processing','packed')`).v,
    abandoned: one(`SELECT COUNT(*) v FROM orders WHERE status = 'pending' AND created_at >= datetime('now','-7 days')`).v,
    customers: one(`SELECT COUNT(*) v FROM users WHERE role = 'customer'`).v,
    products: one(`SELECT COUNT(*) v FROM products WHERE is_active = 1`).v,
    unreadMessages: one(`SELECT COUNT(*) v FROM contacts WHERE is_read = 0`).v,
    openReturns: one(`SELECT COUNT(*) v FROM return_requests WHERE status IN ('requested','approved','received')`).v,
    pendingReviews: one(`SELECT COUNT(*) v FROM reviews WHERE status = 'pending'`).v,
    refundsDue: one(`SELECT COUNT(*) v FROM orders WHERE payment_status = 'refund_pending'`).v,
    syncFailed: one(`SELECT COUNT(*) v FROM orders WHERE sr_sync_state = 'failed' AND status NOT IN ('cancelled')`).v,
    avgOrder: 0,
  };
  stats.avgOrder = stats.ordersTotal ? Math.round(stats.revenueTotal / stats.ordersTotal) : 0;
  const daily = db.prepare(`
    SELECT date(created_at, '${TZ}') d, COUNT(*) orders, COALESCE(SUM(total),0) revenue
    FROM orders WHERE ${real} AND date(created_at, '${TZ}') >= date('now', '${TZ}', '-13 days') GROUP BY d ORDER BY d`).all();
  const byDay = Object.fromEntries(daily.map(x => [x.d, x]));
  const series = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() + Number(TZ.split(" ")[0]) * 6e4 - i * 864e5).toISOString().slice(0, 10);
    series.push({ date: d, orders: byDay[d]?.orders || 0, revenue: byDay[d]?.revenue || 0 });
  }
  const recent = db.prepare(`SELECT * FROM orders WHERE status != 'pending' ORDER BY id DESC LIMIT 8`).all().map(o => mapOrder(o));
  const lowStock = db.prepare(`SELECT * FROM products WHERE is_active = 1 AND stock <= 5 ORDER BY stock LIMIT 10`).all().map(mapProduct);
  const topProducts = db.prepare(`
    SELECT oi.name, SUM(oi.qty) qty, SUM(oi.qty*oi.price) revenue FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.status NOT IN ('cancelled','pending','returned') GROUP BY oi.name ORDER BY qty DESC LIMIT 5`).all();
  const admin = db.prepare("SELECT password FROM users WHERE role='admin' ORDER BY id LIMIT 1").get();
  res.json({
    stats, series, recent, lowStock, topProducts,
    setup: {
      razorpay: razorpayEnabled(), webhook: Boolean(config.razorpay.webhookSecret), upiQr: qrEnabled(),
      email: smtpEnabled(), sms: smsEnabled(), whatsapp: whatsappEnabled(), shiprocket: shiprocketEnabled(),
      shiprocketWebhook: Boolean(config.shiprocket.webhookToken),
      telegram: Boolean(config.telegram.botToken && config.telegram.chatId),
      defaultAdminPassword: !!admin?.password && bcrypt.compareSync("ChangeMe@123", admin.password),
      https: config.siteUrl.startsWith("https://"),
    },
  });
});

// ─── Orders ──────────────────────────────────────────────────────────
const SHIP_FILTERS = {
  not_synced: "sr_order_id IS NULL AND status NOT IN ('pending','cancelled','delivered','returned')",
  sync_failed: "sr_sync_state = 'failed'",
  awaiting_awb: "sr_order_id IS NOT NULL AND awb_code IS NULL AND status NOT IN ('cancelled')",
  in_transit: "awb_code IS NOT NULL AND status IN ('packed','shipped','out_for_delivery')",
  delivery_issue: "id IN (SELECT order_id FROM order_events WHERE status IN ('courier_delivery_failed','courier_rto','courier_lost','courier_cancelled')) AND status NOT IN ('delivered','cancelled','returned')",
};

r.get("/orders", (req, res) => {
  const { status = "all", q = "", payment = "all", ship = "" } = req.query;
  const page = Math.max(1, int(req.query.page, 1));
  const per = 25;
  const where = [];
  const p = {};
  if (status === "active") where.push("status IN ('confirmed','processing','packed','shipped','out_for_delivery')");
  else if (status === "all") where.push("status != 'pending'");
  else if (status === "refund_pending") where.push("payment_status = 'refund_pending'");
  else if (ORDER_STATUSES.includes(status)) { where.push("status = @status"); p.status = status; }
  if (payment !== "all" && ["cod", "online", "upi_qr"].includes(payment)) { where.push("payment_method = @pm"); p.pm = payment; }
  if (SHIP_FILTERS[ship]) where.push(SHIP_FILTERS[ship]);
  if (q) { where.push("(order_number LIKE @q OR customer_name LIKE @q OR email LIKE @q OR phone LIKE @q OR awb_code LIKE @q)"); p.q = `%${String(q).trim().slice(0, 60)}%`; }
  const w = where.length ? "WHERE " + where.join(" AND ") : "";
  const total = db.prepare(`SELECT COUNT(*) n FROM orders ${w}`).get(p).n;
  const rows = db.prepare(`SELECT * FROM orders ${w} ORDER BY id DESC LIMIT ${per} OFFSET ${(page - 1) * per}`).all(p);
  const counts = Object.fromEntries(db.prepare("SELECT status, COUNT(*) n FROM orders GROUP BY status").all().map(x => [x.status, x.n]));
  counts.refund_pending = db.prepare("SELECT COUNT(*) n FROM orders WHERE payment_status = 'refund_pending'").get().n;
  res.json({
    orders: rows.map(o => mapOrder(o, db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(o.id))),
    total, page, pages: Math.max(1, Math.ceil(total / per)), counts,
  });
});

r.get("/orders/export.csv", (req, res) => {
  audit(req, "export_orders");
  const rows = db.prepare("SELECT * FROM orders WHERE status != 'pending' ORDER BY id DESC").all();
  // Prefix cells starting with = + - @ so spreadsheets don't treat them as formulas (CSV injection)
  const esc = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const head = ["Order", "Date", "Status", "Payment", "Payment Status", "Name", "Phone", "Email", "House", "Street", "Landmark", "City", "State", "PIN", "Items", "Subtotal", "Discount", "Coupon", "Voucher", "Gift", "Shipping", "COD Fee", "Total", "Courier", "AWB", "Invoice"];
  const lines = rows.map(o => {
    const items = db.prepare("SELECT name, qty FROM order_items WHERE order_id = ?").all(o.id).map(i => `${i.name} x${i.qty}`).join("; ");
    return [o.order_number, o.created_at, o.status, o.payment_method, o.payment_status, o.customer_name, o.phone, o.email, o.address_line1, o.address_line2, o.landmark, o.city, o.state, o.pincode, items,
      o.subtotal, o.discount, o.coupon_code, o.voucher_discount, o.gift_fee, o.shipping_fee, o.cod_fee, o.total, o.courier, o.awb_code || o.tracking_number, o.invoice_number].map(esc).join(",");
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="berryblush-orders-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send("﻿" + [head.join(","), ...lines].join("\n"));
});

function orderDetail(id) {
  const o = getOrderById(id);
  if (!o) return null;
  const ret = db.prepare("SELECT * FROM return_requests WHERE order_id = ?").get(id);
  const shipEvents = db.prepare("SELECT status, status_code, location, activity, event_time, source, created_at FROM shipment_events WHERE order_id = ? ORDER BY id DESC LIMIT 100").all(id);
  const user = o.userId ? db.prepare("SELECT id, name, email, phone, email_verified, phone_verified FROM users WHERE id = ?").get(o.userId) : null;
  return { ...o, returnRequest: ret ? { ...ret, images: parse(ret.images, []) } : null, shipmentEvents: shipEvents, account: user };
}

r.get("/orders/:id", (req, res) => {
  const o = orderDetail(int(req.params.id));
  if (!o) return res.status(404).json({ error: "Order not found" });
  res.json(o);
});

r.patch("/orders/:id", (req, res) => {
  const b = req.body || {};
  const id = int(req.params.id);
  const o = updateOrderByAdmin(id, {
    status: ORDER_STATUSES.includes(b.status) ? b.status : undefined, status_note: clean(b.statusNote, 300), notify_customer: b.notifyCustomer !== false,
    courier: b.courier !== undefined ? clean(b.courier, 80) : undefined,
    tracking_number: b.trackingNumber !== undefined ? clean(b.trackingNumber, 80) : undefined,
    tracking_url: b.trackingUrl !== undefined ? clean(b.trackingUrl, 300) : undefined,
    admin_note: b.adminNote !== undefined ? clean(b.adminNote, 1000) : undefined,
    payment_status: b.paymentStatus,
  });
  if (!o) return res.status(404).json({ error: "Order not found" });
  audit(req, "update_order", "order", id, JSON.stringify({ status: b.status, paymentStatus: b.paymentStatus }));
  res.json(orderDetail(id));
});

// Full or partial refund through Razorpay (prepaid orders)
r.post("/orders/:id/refund", wrap(async (req, res) => {
  const id = int(req.params.id);
  const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
  if (!o) return res.status(404).json({ error: "Order not found" });
  if (!o.razorpay_payment_id || !["paid", "refund_pending"].includes(o.payment_status)) return res.status(400).json({ error: "There's no captured online payment to refund on this order." });
  const amount = Math.min(int(req.body?.amount, o.total), o.total);
  if (amount < 1) return res.status(400).json({ error: "Enter a valid refund amount" });
  const rf = await refundPayment(o.razorpay_payment_id, amount, { order_number: o.order_number });
  db.prepare("UPDATE orders SET payment_status = 'refunded', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
  addEvent(id, "payment_refunded", `Refund ₹${amount} initiated (${rf.id})`, "admin");
  db.prepare("UPDATE return_requests SET refund_amount = ?, refund_ref = ?, status = CASE WHEN status IN ('approved','received') THEN 'refunded' ELSE status END, updated_at = CURRENT_TIMESTAMP WHERE order_id = ?").run(amount, rf.id, id);
  revokeStampForOrder(id, "Order refunded");
  audit(req, "refund", "order", id, `₹${amount} ${rf.id}`);
  res.json(orderDetail(id));
}));

// Invoice number is assigned once, sequentially per financial year (Apr–Mar)
r.post("/orders/:id/invoice", (req, res) => {
  const id = int(req.params.id);
  const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
  if (!o) return res.status(404).json({ error: "Order not found" });
  if (o.status === "pending") return res.status(400).json({ error: "Invoices are available once the order is confirmed." });
  if (!o.invoice_number) {
    db.transaction(() => {
      const now = new Date(Date.now() + 330 * 60000);
      const y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
      const fy = m >= 4 ? `${y}-${String(y + 1).slice(2)}` : `${y - 1}-${String(y).slice(2)}`;
      const key = `invoice_seq_${fy}`;
      const cur = Number(db.prepare("SELECT value FROM kv WHERE key = ?").get(key)?.value || 0) + 1;
      db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(cur));
      const prefix = (getSettings().invoice_prefix || "INV").replace(/[^\w-]/g, "").slice(0, 8);
      db.prepare("UPDATE orders SET invoice_number = ?, invoice_date = ? WHERE id = ? AND invoice_number IS NULL").run(`${prefix}/${fy}/${String(cur).padStart(5, "0")}`, now.toISOString().slice(0, 10), id);
    })();
  }
  const s = getSettings();
  res.json({
    order: getOrderById(id),
    seller: { name: s.legal_business_name || s.store_name, storeName: s.store_name, address: s.store_address, state: s.store_state, pincode: s.store_pincode, gstin: s.gstin, email: s.store_email, phone: s.store_phone, gstRate: Number(s.gst_rate) || 0, footer: s.invoice_footer },
  });
});

// Shiprocket actions
const srAction = (fn) => wrap(async (req, res) => {
  const id = int(req.params.id);
  if (!db.prepare("SELECT 1 FROM orders WHERE id = ?").get(id)) return res.status(404).json({ error: "Order not found" });
  const out = await fn(id, req);
  audit(req, "shiprocket_" + req.path.split("/").pop(), "order", id);
  res.json(out?.couriers ? out : orderDetail(id));
});
r.post("/orders/:id/shiprocket/sync", srAction((id) => SR.syncOrder(id, { force: true })));
r.get("/orders/:id/shiprocket/couriers", srAction((id) => SR.serviceability(id)));
r.post("/orders/:id/shiprocket/awb", srAction((id, req) => SR.assignAwb(id, req.body?.courierId)));
r.post("/orders/:id/shiprocket/pickup", srAction((id) => SR.generatePickup(id)));
r.post("/orders/:id/shiprocket/label", srAction((id) => SR.generateLabel(id)));
r.post("/orders/:id/shiprocket/manifest", srAction((id) => SR.generateManifest(id)));
r.post("/orders/:id/shiprocket/track", srAction((id) => SR.refreshTracking(id)));
r.post("/orders/:id/shiprocket/cancel", srAction((id) => SR.cancelShipment(id)));

// ─── Returns ─────────────────────────────────────────────────────────
r.get("/returns", (req, res) => {
  const st = String(req.query.status || "open");
  const where = st === "open" ? "WHERE rr.status IN ('requested','approved','received')" : st === "all" ? "" : "WHERE rr.status = ?";
  const rows = db.prepare(`SELECT rr.*, o.order_number, o.customer_name, o.total, o.payment_method, o.payment_status FROM return_requests rr JOIN orders o ON o.id = rr.order_id ${where} ORDER BY rr.id DESC LIMIT 200`)
    .all(...(where.includes("?") ? [st] : []));
  res.json(rows.map(x => ({ ...x, images: parse(x.images, []) })));
});

r.patch("/returns/:id", (req, res) => {
  const rr = db.prepare("SELECT * FROM return_requests WHERE id = ?").get(int(req.params.id));
  if (!rr) return res.status(404).json({ error: "Return not found" });
  const status = String(req.body?.status || "");
  const allowed = { requested: ["approved", "rejected"], approved: ["received", "rejected", "refunded"], received: ["refunded"], rejected: [], refunded: [] };
  if (!allowed[rr.status]?.includes(status)) return res.status(400).json({ error: `Can't move a ${rr.status} return to ${status}` });
  const note = clean(req.body?.adminNote, 500) || null;
  db.prepare("UPDATE return_requests SET status = ?, admin_note = COALESCE(?, admin_note), updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(status, note, rr.id);
  if (status === "rejected") setStatus(rr.order_id, "delivered", { note: `Return rejected${note ? `: ${note}` : ""}`, source: "admin", notify: false });
  if (status === "approved") addEvent(rr.order_id, "return_approved", note || "Return approved — pickup will be arranged", "admin");
  if (status === "received") addEvent(rr.order_id, "return_received", note || "Returned item received", "admin");
  if (status === "refunded") {
    const o = db.prepare("SELECT payment_method, payment_status FROM orders WHERE id = ?").get(rr.order_id);
    if (o.payment_method === "cod" || o.payment_status !== "refunded") db.prepare("UPDATE orders SET payment_status = 'refunded' WHERE id = ?").run(rr.order_id);
    setStatus(rr.order_id, "returned", { note: note || "Refund issued", source: "admin" });
  }
  audit(req, "return_" + status, "return", rr.id);
  res.json({ success: true });
});

// Return photos are private — served only to logged-in admins
r.get("/files/returns/:name", (req, res) => {
  const name = path.basename(String(req.params.name));
  const f = path.join(config.privateUploadsDir, "returns", name);
  if (!/^[\w-]+\.(jpg|png|webp)$/.test(name) || !fs.existsSync(f)) return res.status(404).end();
  res.setHeader("Cache-Control", "private, max-age=300");
  res.sendFile(f);
});

// ─── Products ────────────────────────────────────────────────────────
r.get("/products", (req, res) => {
  const { q = "", category = "all" } = req.query;
  const where = [];
  const p = {};
  if (category !== "all") { where.push("category = @c"); p.c = String(category); }
  if (q) { where.push("(name LIKE @q OR sku LIKE @q OR tags LIKE @q)"); p.q = `%${String(q).slice(0, 60)}%`; }
  const rows = db.prepare(`SELECT * FROM products ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC`).all(p);
  res.json(rows.map(mapProduct));
});
r.get("/products/:id", (req, res) => {
  const p = db.prepare("SELECT * FROM products WHERE id = ?").get(int(req.params.id));
  if (!p) return res.status(404).json({ error: "Product not found" });
  res.json(mapProduct(p));
});

const productFields = (b) => {
  const images = (Array.isArray(b.images) ? b.images : []).map(safeMedia).filter(Boolean).slice(0, 8);
  const includes = (Array.isArray(b.includes) ? b.includes : String(b.includes || "").split("\n")).map(s => clean(s, 120)).filter(Boolean).slice(0, 20);
  const tags = (Array.isArray(b.tags) ? b.tags : String(b.tags || "").split(",")).map(s => clean(s, 30)).filter(Boolean).join(",");
  return {
    name: clean(b.name, 150), category: clean(b.category, 60), price: int(b.price), mrp: int(b.mrp) || int(b.price),
    images: JSON.stringify(images), description: clean(b.description, 3000), details: clean(b.details, 3000),
    includes: JSON.stringify(includes), occasion: clean(b.occasion, 60), badge: clean(b.badge, 30), sku: clean(b.sku, 60),
    hsn: clean(b.hsn, 12).replace(/\D/g, ""), weight_grams: int(b.weightGrams, 0) || null,
    stock: Math.max(0, int(b.stock, 0)), tags,
    is_best_seller: flag(b.isBestSeller), is_trending: flag(b.isTrending),
    highlight: flag(b.highlight), highlight_badge: clean(b.highlightBadge, 30),
    is_active: b.isActive === undefined ? 1 : flag(b.isActive), sort_order: int(b.sortOrder, 0),
  };
};
const validateProduct = (f) => {
  if (!f.name) return "Product name is required";
  if (!f.category || !db.prepare("SELECT 1 FROM categories WHERE slug = ?").get(f.category)) return "Please choose a category";
  if (!(f.price > 0)) return "Price must be greater than 0";
  if (f.mrp < f.price) return "MRP cannot be lower than the selling price";
  if (JSON.parse(f.images).length === 0) return "Add at least one product image";
  return null;
};
const uniqueSlug = (base, id = 0) => {
  let slug = slugify(base) || "product";
  let n = 1;
  while (db.prepare("SELECT id FROM products WHERE slug = ? AND id != ?").get(slug, id)) slug = `${slugify(base)}-${++n}`;
  return slug;
};

r.post("/products", (req, res) => {
  const f = productFields(req.body || {});
  const err = validateProduct(f);
  if (err) return res.status(400).json({ error: err });
  f.slug = uniqueSlug(f.name);
  const c = Object.keys(f);
  const info = db.prepare(`INSERT INTO products (${c.join(",")}) VALUES (${c.map(x => "@" + x).join(",")})`).run(f);
  audit(req, "create_product", "product", info.lastInsertRowid, f.name);
  res.json(mapProduct(db.prepare("SELECT * FROM products WHERE id = ?").get(info.lastInsertRowid)));
});

r.put("/products/:id", (req, res) => {
  const id = int(req.params.id);
  const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Product not found" });
  const f = productFields(req.body || {});
  const err = validateProduct(f);
  if (err) return res.status(400).json({ error: err });
  if (f.name !== existing.name) f.slug = uniqueSlug(f.name, id);
  const sets = Object.keys(f).map(c => `${c} = @${c}`).join(", ");
  db.prepare(`UPDATE products SET ${sets}, updated_at = CURRENT_TIMESTAMP WHERE id = @id`).run({ ...f, id });
  audit(req, "update_product", "product", id, f.price !== existing.price ? `price ${existing.price}→${f.price}` : "");
  res.json(mapProduct(db.prepare("SELECT * FROM products WHERE id = ?").get(id)));
});

r.patch("/products/:id", (req, res) => {
  const id = int(req.params.id);
  const b = req.body || {};
  const map = { stock: "stock", isActive: "is_active", price: "price", isTrending: "is_trending", isBestSeller: "is_best_seller", highlight: "highlight" };
  for (const [k, col] of Object.entries(map)) {
    if (b[k] === undefined) continue;
    const v = ["isActive", "isTrending", "isBestSeller", "highlight"].includes(k) ? flag(b[k]) : Math.max(0, int(b[k]));
    if (k === "price" && v < 1) continue;
    db.prepare(`UPDATE products SET ${col} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(v, id);
  }
  const row = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!row) return res.status(404).json({ error: "Product not found" });
  res.json(mapProduct(row));
});

r.delete("/products/:id", (req, res) => {
  db.prepare("DELETE FROM products WHERE id = ?").run(int(req.params.id));
  audit(req, "delete_product", "product", req.params.id);
  res.json({ success: true });
});

// ─── Uploads ─────────────────────────────────────────────────────────
const imageUpload = makeUploader({ dir: config.uploadsDir, mimes: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"], sniff: ["jpg", "png", "webp", "gif", "avif"], maxBytes: 6 * 1048576, maxFiles: 8 });
const videoUpload = makeUploader({ dir: path.join(config.uploadsDir, "media"), mimes: ["video/mp4", "video/webm"], sniff: ["mp4", "webm"], maxBytes: 80 * 1048576, maxFiles: 1 });

r.post("/upload", wrap(async (req, res) => {
  const { files, rejected } = await imageUpload(req, res);
  if (!files.length) return res.status(400).json({ error: rejected ? "That file isn't a real JPG/PNG/WEBP image" : "Please upload JPG, PNG or WEBP images" });
  res.json({ urls: files.map(f => publicUrl(f)) });
}));
r.post("/upload-video", wrap(async (req, res) => {
  const { files } = await videoUpload(req, res);
  if (!files.length) return res.status(400).json({ error: "Please upload an MP4 or WEBM video (max 80 MB)" });
  res.json({ urls: files.map(f => publicUrl(f, "media")) });
}));
r.delete("/upload", (req, res) => {
  const u = String(req.body?.url || "");
  if (/^\/uploads\/(media\/)?[\w-]+\.\w+$/.test(u)) {
    const f = path.join(config.uploadsDir, u.replace(/^\/uploads\//, ""));
    if (f.startsWith(config.uploadsDir)) fs.promises.unlink(f).catch(() => {});
  }
  res.json({ ok: true });
});

// ─── Categories ──────────────────────────────────────────────────────
r.get("/categories", (_req, res) => {
  res.json(db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category = c.slug) product_count FROM categories c ORDER BY sort_order, name`).all().map(mapCategory));
});
const catFields = (b) => ({
  name: clean(b.name, 80), description: clean(b.description, 500), image: safeMedia(b.image), hover_image: safeMedia(b.hoverImage),
  sort_order: int(b.sortOrder, 0), show_in_menu: b.showInMenu === undefined ? 1 : flag(b.showInMenu), is_active: b.isActive === undefined ? 1 : flag(b.isActive),
  highlight: flag(b.highlight), highlight_badge: clean(b.highlightBadge, 30),
});
r.post("/categories", (req, res) => {
  const f = catFields(req.body || {});
  if (!f.name) return res.status(400).json({ error: "Category name is required" });
  f.slug = slugify(req.body.slug || f.name);
  if (!f.slug) return res.status(400).json({ error: "Please use letters or numbers in the name" });
  if (db.prepare("SELECT id FROM categories WHERE slug = ?").get(f.slug)) return res.status(409).json({ error: "A category with this URL already exists" });
  const c = Object.keys(f);
  const info = db.prepare(`INSERT INTO categories (${c.join(",")}) VALUES (${c.map(x => "@" + x).join(",")})`).run(f);
  res.json(mapCategory(db.prepare("SELECT * FROM categories WHERE id = ?").get(info.lastInsertRowid)));
});
r.put("/categories/:id", (req, res) => {
  const id = int(req.params.id);
  const f = catFields(req.body || {});
  if (!f.name) return res.status(400).json({ error: "Category name is required" });
  const sets = Object.keys(f).map(c => `${c} = @${c}`).join(", ");
  db.prepare(`UPDATE categories SET ${sets} WHERE id = @id`).run({ ...f, id });
  res.json(mapCategory(db.prepare("SELECT * FROM categories WHERE id = ?").get(id)));
});
r.delete("/categories/:id", (req, res) => {
  const c = db.prepare("SELECT * FROM categories WHERE id = ?").get(int(req.params.id));
  if (!c) return res.json({ success: true });
  const n = db.prepare("SELECT COUNT(*) n FROM products WHERE category = ?").get(c.slug).n;
  if (n > 0) return res.status(400).json({ error: `Move or delete the ${n} product(s) in this category first` });
  db.prepare("DELETE FROM categories WHERE id = ?").run(c.id);
  res.json({ success: true });
});

// ─── Coupons ─────────────────────────────────────────────────────────
r.get("/coupons", (_req, res) => res.json(db.prepare("SELECT * FROM coupons ORDER BY id DESC").all()));
const couponFields = (b) => ({
  code: clean(b.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
  description: clean(b.description, 200),
  type: b.type === "flat" ? "flat" : "percent",
  value: Math.max(0, int(b.value)),
  min_order: Math.max(0, int(b.min_order, 0)),
  max_discount: b.max_discount === "" || b.max_discount == null ? null : int(b.max_discount),
  usage_limit: b.usage_limit === "" || b.usage_limit == null ? null : int(b.usage_limit),
  per_user_limit: b.per_user_limit === "" || b.per_user_limit == null ? null : Math.max(1, int(b.per_user_limit)),
  first_order_only: flag(b.first_order_only),
  is_public: flag(b.is_public),
  terms: clean(b.terms, 300),
  expires_at: /^\d{4}-\d{2}-\d{2}$/.test(String(b.expires_at || "")) ? b.expires_at : null,
  is_active: b.is_active === undefined ? 1 : flag(b.is_active),
});
const couponErr = (f) => {
  if (!f.code || !f.value) return "Code and value are required";
  if (f.code.startsWith("BC")) return "Codes starting with BC are reserved for BerryClub vouchers";
  if (f.type === "percent" && f.value > 90) return "Percent discount can't exceed 90%";
  return null;
};
r.post("/coupons", (req, res) => {
  const f = couponFields(req.body || {});
  const err = couponErr(f); if (err) return res.status(400).json({ error: err });
  try {
    const c = Object.keys(f);
    db.prepare(`INSERT INTO coupons (${c.join(",")}) VALUES (${c.map(x => "@" + x).join(",")})`).run(f);
    audit(req, "create_coupon", "coupon", f.code);
    res.json({ success: true });
  } catch { res.status(409).json({ error: "This coupon code already exists" }); }
});
r.put("/coupons/:id", (req, res) => {
  const f = couponFields(req.body || {});
  const err = couponErr(f); if (err) return res.status(400).json({ error: err });
  const sets = Object.keys(f).map(c => `${c} = @${c}`).join(", ");
  try {
    db.prepare(`UPDATE coupons SET ${sets} WHERE id = @id`).run({ ...f, id: int(req.params.id) });
    res.json({ success: true });
  } catch { res.status(409).json({ error: "This coupon code already exists" }); }
});
r.delete("/coupons/:id", (req, res) => { db.prepare("DELETE FROM coupons WHERE id = ?").run(int(req.params.id)); res.json({ success: true }); });

// ─── Customers ───────────────────────────────────────────────────────
r.get("/customers", (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 60);
  const rows = db.prepare(`
    SELECT u.id, u.name, u.email, u.phone, u.email_verified, u.phone_verified, u.marketing_email, u.marketing_whatsapp, u.created_at, u.last_login_at,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status NOT IN ('pending','cancelled')) orders,
      (SELECT COALESCE(SUM(total),0) FROM orders o WHERE o.user_id = u.id AND o.status NOT IN ('pending','cancelled','returned')) spent,
      (SELECT COUNT(*) FROM reward_stamps s WHERE s.user_id = u.id AND s.status = 'active') stamps
    FROM users u WHERE u.role = 'customer' ${q ? "AND (u.name LIKE @q OR u.email LIKE @q OR u.phone LIKE @q)" : ""}
    ORDER BY u.id DESC LIMIT 1000`).all(q ? { q: `%${q}%` } : {});
  res.json({ customers: rows, registeredAccounts: db.prepare("SELECT COUNT(*) n FROM users WHERE role='customer'").get().n });
});

// ─── Customer messages ───────────────────────────────────────────────
r.get("/messages", (req, res) => {
  const { q = "", status = "all" } = req.query;
  const where = [];
  const p = {};
  if (status === "unread") where.push("is_read = 0");
  else if (["open", "resolved"].includes(status)) { where.push("status = @s"); p.s = status; }
  if (q) { where.push("(name LIKE @q OR email LIKE @q OR phone LIKE @q OR message LIKE @q)"); p.q = `%${String(q).slice(0, 60)}%`; }
  res.json(db.prepare(`SELECT * FROM contacts ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT 500`).all(p));
});
r.patch("/messages/:id", (req, res) => {
  const id = int(req.params.id);
  const b = req.body || {};
  if (b.isRead !== undefined) db.prepare("UPDATE contacts SET is_read = ? WHERE id = ?").run(flag(b.isRead), id);
  if (["open", "resolved"].includes(b.status)) db.prepare(`UPDATE contacts SET status = ?, is_read = 1, resolved_at = ${b.status === "resolved" ? "CURRENT_TIMESTAMP" : "NULL"} WHERE id = ?`).run(b.status, id);
  if (b.adminNote !== undefined) db.prepare("UPDATE contacts SET admin_note = ? WHERE id = ?").run(clean(b.adminNote, 1000), id);
  res.json(db.prepare("SELECT * FROM contacts WHERE id = ?").get(id));
});
r.delete("/messages/:id", (req, res) => { db.prepare("DELETE FROM contacts WHERE id = ?").run(int(req.params.id)); res.json({ success: true }); });

r.get("/subscribers", (_req, res) => res.json(db.prepare("SELECT * FROM newsletter ORDER BY id DESC").all()));
r.delete("/subscribers/:id", (req, res) => { db.prepare("DELETE FROM newsletter WHERE id = ?").run(int(req.params.id)); res.json({ success: true }); });

// ─── Reviews moderation ──────────────────────────────────────────────
r.get("/reviews", (req, res) => {
  const st = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : null;
  const rows = db.prepare(`SELECT r.*, p.name product_name, p.slug product_slug, u.email user_email, u.phone user_phone FROM reviews r JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id ${st ? "WHERE r.status = ?" : ""} ORDER BY r.id DESC LIMIT 300`).all(...(st ? [st] : []));
  res.json(rows.map(x => ({ ...x, images: parse(x.images, []) })));
});
r.patch("/reviews/:id", (req, res) => {
  const rv = db.prepare("SELECT * FROM reviews WHERE id = ?").get(int(req.params.id));
  if (!rv) return res.status(404).json({ error: "Review not found" });
  if (!["approved", "rejected", "pending"].includes(req.body?.status)) return res.status(400).json({ error: "Invalid status" });
  db.prepare("UPDATE reviews SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(req.body.status, rv.id);
  refreshProductRating(rv.product_id);
  audit(req, "review_" + req.body.status, "review", rv.id);
  res.json({ success: true });
});
r.delete("/reviews/:id", (req, res) => {
  const rv = db.prepare("SELECT * FROM reviews WHERE id = ?").get(int(req.params.id));
  if (rv) {
    db.prepare("DELETE FROM reviews WHERE id = ?").run(rv.id);
    for (const u of parse(rv.images, [])) if (/^\/uploads\/reviews\/[\w-]+\.\w+$/.test(u)) fs.promises.unlink(path.join(config.uploadsDir, u.replace("/uploads/", ""))).catch(() => {});
    refreshProductRating(rv.product_id);
  }
  res.json({ success: true });
});

// ─── Campaigns ───────────────────────────────────────────────────────
const HEX = /^#[0-9a-f]{6}$/i;
const DT = (v) => (/^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2})?$/.test(String(v || "")) ? String(v).replace("T", " ") : null);
const campaignFields = (b) => {
  const t = b.theme || {};
  return {
    name: clean(b.name, 80), tagline: clean(b.tagline, 160), announcement: clean(b.announcement, 300),
    banner_desktop: safeMedia(b.bannerDesktop), banner_mobile: safeMedia(b.bannerMobile),
    cta_text: clean(b.ctaText, 40), cta_link: safeLink(b.ctaLink), coupon_code: clean(b.couponCode, 30).toUpperCase(),
    theme: JSON.stringify(Object.fromEntries(["primary", "primaryDark", "accent", "soft", "dark"].filter(k => HEX.test(t[k] || "")).map(k => [k, t[k]]))),
    featured_product_ids: JSON.stringify((Array.isArray(b.featuredProductIds) ? b.featuredProductIds : []).map(int).filter(Boolean).slice(0, 24)),
    featured_category_slugs: JSON.stringify((Array.isArray(b.featuredCategorySlugs) ? b.featuredCategorySlugs : []).map(s => slugify(s)).filter(Boolean).slice(0, 12)),
    starts_at: DT(b.startsAt), ends_at: DT(b.endsAt), is_active: flag(b.isActive), priority: int(b.priority, 0),
  };
};
r.get("/campaigns", (_req, res) => res.json(db.prepare("SELECT * FROM campaigns ORDER BY is_active DESC, priority DESC, id DESC").all().map(mapCampaign)));
r.get("/campaigns/:id", (req, res) => {
  const c = db.prepare("SELECT * FROM campaigns WHERE id = ?").get(int(req.params.id));
  if (!c) return res.status(404).json({ error: "Campaign not found" });
  res.json(mapCampaign(c));
});
r.post("/campaigns", (req, res) => {
  const f = campaignFields(req.body || {});
  if (!f.name) return res.status(400).json({ error: "Campaign name is required" });
  if (f.starts_at && f.ends_at && f.ends_at < f.starts_at) return res.status(400).json({ error: "End date must be after the start date" });
  const c = Object.keys(f);
  const info = db.prepare(`INSERT INTO campaigns (${c.join(",")}) VALUES (${c.map(x => "@" + x).join(",")})`).run(f);
  audit(req, "create_campaign", "campaign", info.lastInsertRowid, f.name);
  res.json(mapCampaign(db.prepare("SELECT * FROM campaigns WHERE id = ?").get(info.lastInsertRowid)));
});
r.put("/campaigns/:id", (req, res) => {
  const f = campaignFields(req.body || {});
  if (!f.name) return res.status(400).json({ error: "Campaign name is required" });
  if (f.starts_at && f.ends_at && f.ends_at < f.starts_at) return res.status(400).json({ error: "End date must be after the start date" });
  const sets = Object.keys(f).map(c => `${c} = @${c}`).join(", ");
  db.prepare(`UPDATE campaigns SET ${sets}, updated_at = CURRENT_TIMESTAMP WHERE id = @id`).run({ ...f, id: int(req.params.id) });
  audit(req, "update_campaign", "campaign", req.params.id);
  res.json(mapCampaign(db.prepare("SELECT * FROM campaigns WHERE id = ?").get(int(req.params.id))));
});
r.delete("/campaigns/:id", (req, res) => { db.prepare("DELETE FROM campaigns WHERE id = ?").run(int(req.params.id)); res.json({ success: true }); });

// ─── Promotional content (videos / images) ───────────────────────────
const promoFields = (b) => ({
  kind: b.kind === "image" ? "image" : "video", title: clean(b.title, 100), tagline: clean(b.tagline, 200),
  media_url: safeMedia(b.mediaUrl), poster_url: safeMedia(b.posterUrl), link_url: safeLink(b.linkUrl),
  sort_order: int(b.sortOrder, 0), starts_at: DT(b.startsAt), ends_at: DT(b.endsAt), is_active: b.isActive === undefined ? 1 : flag(b.isActive),
});
const promoOut = (x) => ({ id: x.id, kind: x.kind, title: x.title || "", tagline: x.tagline || "", mediaUrl: x.media_url, posterUrl: x.poster_url || "", linkUrl: x.link_url || "", sortOrder: x.sort_order, startsAt: x.starts_at || "", endsAt: x.ends_at || "", isActive: !!x.is_active });
r.get("/promo", (_req, res) => res.json(db.prepare("SELECT * FROM promo_media ORDER BY sort_order, id").all().map(promoOut)));
r.post("/promo", (req, res) => {
  const f = promoFields(req.body || {});
  if (!f.media_url) return res.status(400).json({ error: "Upload a video/image or paste an https link" });
  if (f.sort_order === 0) f.sort_order = (db.prepare("SELECT MAX(sort_order) m FROM promo_media").get().m || 0) + 1;
  const c = Object.keys(f);
  db.prepare(`INSERT INTO promo_media (${c.join(",")}) VALUES (${c.map(x => "@" + x).join(",")})`).run(f);
  res.json({ success: true });
});
r.put("/promo/:id", (req, res) => {
  const f = promoFields(req.body || {});
  if (!f.media_url) return res.status(400).json({ error: "Media is required" });
  const sets = Object.keys(f).map(c => `${c} = @${c}`).join(", ");
  db.prepare(`UPDATE promo_media SET ${sets} WHERE id = @id`).run({ ...f, id: int(req.params.id) });
  res.json({ success: true });
});
r.post("/promo/reorder", (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(int);
  db.transaction(() => ids.forEach((id, i) => db.prepare("UPDATE promo_media SET sort_order = ? WHERE id = ?").run(i + 1, id)))();
  res.json({ success: true });
});
r.delete("/promo/:id", (req, res) => { db.prepare("DELETE FROM promo_media WHERE id = ?").run(int(req.params.id)); res.json({ success: true }); });

// ─── Team (Our Story) ────────────────────────────────────────────────
const teamFields = (b) => ({
  kind: ["founder", "cofounder", "team"].includes(b.kind) ? b.kind : "team", name: clean(b.name, 80), role: clean(b.role, 80),
  photo: safeMedia(b.photo), bio: clean(b.bio, 600), sort_order: int(b.sort_order ?? b.sortOrder, 0), is_active: b.is_active === undefined && b.isActive === undefined ? 1 : flag(b.is_active ?? b.isActive),
});
r.get("/team", (_req, res) => res.json(db.prepare("SELECT * FROM team_members ORDER BY CASE kind WHEN 'founder' THEN 0 WHEN 'cofounder' THEN 1 ELSE 2 END, sort_order, id").all()));
r.post("/team", (req, res) => {
  const f = teamFields(req.body || {});
  if (!f.name) return res.status(400).json({ error: "Name is required" });
  if (!f.sort_order) f.sort_order = (db.prepare("SELECT MAX(sort_order) m FROM team_members WHERE kind = ?").get(f.kind).m || 0) + 1;
  const c = Object.keys(f);
  db.prepare(`INSERT INTO team_members (${c.join(",")}) VALUES (${c.map(x => "@" + x).join(",")})`).run(f);
  res.json({ success: true });
});
r.put("/team/:id", (req, res) => {
  const f = teamFields(req.body || {});
  if (!f.name) return res.status(400).json({ error: "Name is required" });
  const sets = Object.keys(f).map(c => `${c} = @${c}`).join(", ");
  db.prepare(`UPDATE team_members SET ${sets} WHERE id = @id`).run({ ...f, id: int(req.params.id) });
  res.json({ success: true });
});
r.post("/team/reorder", (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(int);
  db.transaction(() => ids.forEach((id, i) => db.prepare("UPDATE team_members SET sort_order = ? WHERE id = ?").run(i + 1, id)))();
  res.json({ success: true });
});
r.delete("/team/:id", (req, res) => { db.prepare("DELETE FROM team_members WHERE id = ?").run(int(req.params.id)); res.json({ success: true }); });

// ─── Marketing: email ────────────────────────────────────────────────
r.get("/marketing/email/audience", (_req, res) => res.json({ smtp: smtpEnabled(), audience: emailAudience() }));
const emailFields = (b) => ({
  subject: clean(b.subject, 150), heading: clean(b.heading, 150), body: clean(b.body, 5000),
  image_url: isHttpsUrl(b.imageUrl) ? clean(b.imageUrl, 500) : null, cta_text: clean(b.ctaText, 40), cta_url: safeLink(b.ctaUrl),
});
r.post("/marketing/email/preview", (req, res) => {
  const f = emailFields(req.body || {});
  res.json({ html: renderCampaign(f, { name: "Priya Sharma" }).html, subject: f.subject });
});
r.post("/marketing/email", (req, res) => {
  if (!smtpEnabled()) return res.status(503).json({ error: "Email isn't configured. Add SMTP settings in backend/.env first." });
  const f = emailFields(req.body || {});
  if (!f.subject || !f.body) return res.status(400).json({ error: "Subject and message are required" });
  const audience = emailAudience();
  const pick = req.body?.recipients === "all" ? audience : audience.filter(a => (Array.isArray(req.body?.recipients) ? req.body.recipients : []).map(e => String(e).toLowerCase()).includes(a.email));
  if (!pick.length) return res.status(400).json({ error: "Choose at least one subscribed customer" });
  const info = db.prepare("INSERT INTO email_campaigns (subject, heading, body, image_url, cta_text, cta_url, total, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(f.subject, f.heading, f.body, f.image_url, f.cta_text, f.cta_url, pick.length, req.user.id);
  const ins = db.prepare("INSERT OR IGNORE INTO email_recipients (campaign_id, email, name) VALUES (?, ?, ?)");
  db.transaction(() => pick.forEach(p => ins.run(info.lastInsertRowid, p.email, p.name || null)))();
  audit(req, "email_campaign", "email_campaign", info.lastInsertRowid, `${pick.length} recipients`);
  runEmailCampaign(info.lastInsertRowid).catch(e => console.error("email campaign failed", e));
  res.json({ id: info.lastInsertRowid, queued: pick.length });
});
r.get("/marketing/email", (_req, res) => res.json(db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM email_recipients r WHERE r.campaign_id = c.id AND r.status = 'sent') sent_now, (SELECT COUNT(*) FROM email_recipients r WHERE r.campaign_id = c.id AND r.status = 'failed') failed_now FROM email_campaigns c ORDER BY id DESC LIMIT 100`).all()));
r.get("/marketing/email/:id", (req, res) => {
  const c = db.prepare("SELECT * FROM email_campaigns WHERE id = ?").get(int(req.params.id));
  if (!c) return res.status(404).json({ error: "Not found" });
  res.json({ ...c, recipients: db.prepare("SELECT email, name, status, error, sent_at FROM email_recipients WHERE campaign_id = ? ORDER BY id").all(c.id) });
});

// ─── Marketing: WhatsApp ─────────────────────────────────────────────
r.get("/marketing/whatsapp/audience", (_req, res) => res.json({ configured: whatsappEnabled(), audience: whatsappAudience() }));
r.post("/marketing/whatsapp", (req, res) => {
  if (!whatsappEnabled()) return res.status(503).json({ error: "WhatsApp isn't configured. Add WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in backend/.env." });
  const template = clean(req.body?.template, 100).replace(/[^\w]/g, "");
  if (!template) return res.status(400).json({ error: "Enter the approved template name" });
  const language = clean(req.body?.language, 10) || getSettings().whatsapp_template_language || "en";
  const params = (Array.isArray(req.body?.params) ? req.body.params : []).map(p => clean(p, 300)).filter(Boolean).slice(0, 10);
  const audience = whatsappAudience();
  const pick = req.body?.recipients === "all" ? audience : audience.filter(a => (Array.isArray(req.body?.recipients) ? req.body.recipients.map(Number) : []).includes(a.id));
  if (!pick.length) return res.status(400).json({ error: "Choose at least one opted-in customer" });
  const batch = crypto.randomBytes(6).toString("hex");
  audit(req, "whatsapp_campaign", "whatsapp", batch, `${template} → ${pick.length}`);
  runWhatsAppBatch({ batch, template, language, params, recipients: pick }).catch(e => console.error("whatsapp batch failed", e));
  res.json({ batch, queued: pick.length });
});
r.get("/marketing/whatsapp", (_req, res) => res.json(db.prepare("SELECT id, to_phone, kind, template, status, error, batch, order_id, created_at, updated_at FROM whatsapp_messages ORDER BY id DESC LIMIT 300").all()));

// ─── Settings ────────────────────────────────────────────────────────
r.get("/settings", (_req, res) => res.json(getSettings()));
r.put("/settings", (req, res) => { audit(req, "update_settings"); res.json(saveSettings(req.body || {})); });

r.post("/test-notification", async (_req, res) => {
  const s = getSettings();
  const to = config.orderAlertEmails.length ? config.orderAlertEmails : [s.store_email];
  const out = await sendMail({ to, subject: "✅ Berry Blush test email", html: "<p>Your store email notifications are working.</p>" });
  await sendTelegram("✅ Berry Blush test notification — Telegram alerts are working.");
  res.json({ email: out.ok, emailError: out.ok ? "" : out.error, telegram: Boolean(config.telegram.botToken), sentTo: to });
});

r.get("/audit", (_req, res) => res.json(db.prepare("SELECT a.*, u.email admin_email FROM admin_audit a LEFT JOIN users u ON u.id = a.admin_id ORDER BY a.id DESC LIMIT 300").all()));

r.put("/password", (req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
  if (!u.password || !bcrypt.compareSync(String(req.body?.currentPassword || ""), u.password)) return res.status(400).json({ error: "Current password is incorrect" });
  const np = String(req.body?.newPassword || "");
  if (np.length < 10 || !/[A-Za-z]/.test(np) || !/\d/.test(np)) return res.status(400).json({ error: "Use at least 10 characters with letters and numbers" });
  db.prepare("UPDATE users SET password = ? WHERE id = ?").run(bcrypt.hashSync(np, 12), u.id);
  revokeAllSessions(u.id, req.sid);
  audit(req, "change_password", "user", u.id);
  res.json({ success: true });
});

export default r;

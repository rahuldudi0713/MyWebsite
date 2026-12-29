import { Router } from "express";
import rateLimit from "express-rate-limit";
import db from "../db.js";
import { optionalAuth, requireAuth } from "../lib/auth.js";
import { quote, cartItemsFor, PricingError } from "../lib/pricing.js";
import { publicOrder, maskPhone } from "../lib/mappers.js";
import { clean, isEmail, normEmail, normPhone, readAddress, int } from "../lib/validate.js";
import { razorpayEnabled, qrEnabled, config } from "../lib/config.js";
import { createRazorpayOrder, verifyPaymentSignature, fetchRazorpayOrderPayments, createUpiQr, fetchQrPayments } from "../lib/razorpay.js";
import { insertOrder, confirmOrder, markPaymentFailed, getOrderById, getOrderByNumber, getOrderForUser, findByIdempotencyKey, addEvent } from "../lib/orders.js";
import { getSettings } from "../lib/settings.js";

const r = Router();
const orderLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40 * config.rateMultiplier, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Please wait a few minutes and try again." } });
const pollLimiter = rateLimit({ windowMs: 60 * 1000, limit: 40 * config.rateMultiplier, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests." } });
const QR_TTL_MS = 15 * 60 * 1000;

const handle = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e instanceof PricingError) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  }
};

/**
 * Price a cart. Logged-in customers are priced from THEIR saved cart on the server (never from the browser);
 * guests (cart page before login) send items, which are re-priced from the database.
 */
r.post("/quote", optionalAuth, handle((req, res) => {
  const items = req.user ? cartItemsFor(req.user.id) : req.body.items;
  res.json(quote({ items, couponCode: req.body.couponCode, paymentMethod: req.body.paymentMethod, userId: req.user?.id || null, giftWrap: !!req.body.giftWrap }));
}));

async function startPayment(order, method) {
  const s = getSettings();
  if (method === "upi_qr") {
    const expiresAt = Date.now() + QR_TTL_MS;
    const qr = await createUpiQr({ amount: order.total, orderNumber: order.orderNumber, expiresAt });
    db.prepare("UPDATE orders SET razorpay_qr_id = ?, qr_image_url = ?, qr_expires_at = ? WHERE id = ?").run(qr.id, qr.image_url, (qr.close_by || expiresAt / 1000) * 1000, order.id);
    addEvent(order.id, "qr_created", "UPI QR generated", "payment");
    return { qr: { imageUrl: qr.image_url, amount: order.total, expiresAt: (qr.close_by || expiresAt / 1000) * 1000 } };
  }
  const rzp = await createRazorpayOrder({ amount: order.total, receipt: order.orderNumber, notes: { order_number: order.orderNumber } });
  db.prepare("UPDATE orders SET razorpay_order_id = ? WHERE id = ?").run(rzp.id, order.id);
  return {
    razorpay: {
      key: config.razorpay.keyId, orderId: rzp.id, amount: rzp.amount, currency: "INR", name: s.store_name, description: `Order ${order.orderNumber}`,
      prefill: { name: order.customer.name, email: order.customer.email, contact: order.customer.phone },
    },
  };
}

const placed = (o, extra = {}) => ({ orderNumber: o.orderNumber, accessToken: o.accessToken, paymentMethod: o.paymentMethod, total: o.total, ...extra });

// Place an order — login required. Items come from the customer's server-side cart.
r.post("/", orderLimiter, requireAuth, handle(async (req, res) => {
  const b = req.body || {};
  const userId = req.user.id;
  const paymentMethod = ["cod", "upi_qr"].includes(b.paymentMethod) ? b.paymentMethod : "online";
  const idem = clean(b.idempotencyKey, 64).replace(/[^\w-]/g, "") || null;

  // Same checkout submitted twice (double click, retry, flaky network) → same order, never a duplicate
  const existing = findByIdempotencyKey(userId, idem);
  if (existing) {
    if (existing.paymentStatus === "paid" || existing.paymentMethod === "cod" || existing.status !== "pending") return res.json(placed(existing, { existing: true }));
    if (existing.paymentStatus === "failed") return res.status(409).json({ error: "This payment attempt was closed. Please try again.", retry: true });
    try { return res.json(placed(existing, { existing: true, ...(await startPayment(existing, existing.paymentMethod)) })); }
    catch (e) { console.error("payment restart failed", e.message); return res.status(502).json({ error: "We couldn't start the payment. Please try again." }); }
  }

  // Delivery address: a saved address (must be this customer's) or a new one
  let address;
  if (b.addressId) {
    const a = db.prepare("SELECT * FROM addresses WHERE id = ? AND user_id = ?").get(int(b.addressId), userId);
    if (!a) return res.status(400).json({ error: "Please choose a delivery address" });
    if (!normPhone(a.phone)) return res.status(400).json({ error: "Please add a valid mobile number to this address (Edit address)" });
    address = { name: a.name, phone: a.phone, house: a.house, street: a.street, landmark: a.landmark, city: a.city, state: a.state, pincode: a.pincode };
  } else {
    const x = readAddress(b.address);
    if (x.error) return res.status(400).json({ error: x.error });
    address = x.address;
    if (b.saveAddress) {
      const count = db.prepare("SELECT COUNT(*) n FROM addresses WHERE user_id = ?").get(userId).n;
      if (count < 20) db.prepare("INSERT INTO addresses (user_id, name, phone, house, street, landmark, city, state, pincode, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(userId, address.name, address.phone, address.house, address.street, address.landmark || null, address.city, address.state, address.pincode, count === 0 ? 1 : 0);
    }
  }
  const email = normEmail(b.email || req.user.email || "");
  if (email && !isEmail(email)) return res.status(400).json({ error: "Please enter a valid email address" });
  const customer = { name: address.name, email, phone: address.phone };

  const giftMessage = clean(b.giftMessage, 250);
  const q = quote({ items: cartItemsFor(userId), couponCode: b.couponCode, paymentMethod, userId, giftWrap: !!b.giftWrap });
  if (b.expectedTotal != null && int(b.expectedTotal, -1) !== q.total) {
    return res.status(409).json({ error: "Prices in your bag have changed. Please review the updated total.", quote: q });
  }
  if (paymentMethod === "cod" && !q.codAvailable) return res.status(400).json({ error: "Cash on Delivery is not available for this order. Please pay online." });
  if (paymentMethod === "online" && !q.onlineAvailable) return res.status(400).json({ error: "Online payment is currently unavailable. Please choose another method." });
  if (paymentMethod === "upi_qr" && !q.qrAvailable) return res.status(400).json({ error: "UPI QR is currently unavailable. Please choose another method." });

  let orderId;
  try {
    orderId = insertOrder({ quote: q, customer, address, notes: clean(b.notes, 500), paymentMethod, userId, idempotencyKey: idem, giftMessage, whatsappUpdates: !!b.whatsappUpdates });
  } catch (e) {
    if (/UNIQUE/.test(e.message) && idem) { const ex = findByIdempotencyKey(userId, idem); if (ex) return res.json(placed(ex, { existing: true })); }
    throw e;
  }

  if (paymentMethod === "cod") return res.json(placed(confirmOrder(orderId)));

  const order = getOrderById(orderId);
  try {
    res.json(placed(order, await startPayment(order, paymentMethod)));
  } catch (e) {
    console.error("Payment start failed:", e.message);
    markPaymentFailed(orderId, "Could not start payment: " + e.message);
    res.status(502).json({ error: paymentMethod === "upi_qr" ? "We couldn't generate the UPI QR. Please try another payment method." : "We couldn't start the payment. Please try again or choose Cash on Delivery." });
  }
}));

// Browser callback after Razorpay Checkout succeeds — the signature is verified on the server
r.post("/verify-payment", orderLimiter, requireAuth, handle(async (req, res) => {
  const { orderNumber, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  const order = getOrderForUser(orderNumber, req.user.id);
  if (!order || !order.razorpayOrderId || order.razorpayOrderId !== razorpay_order_id) return res.status(404).json({ error: "Order not found" });
  if (!verifyPaymentSignature({ orderId: razorpay_order_id, paymentId: razorpay_payment_id, signature: razorpay_signature }))
    return res.status(400).json({ error: "Payment verification failed. If money was deducted, it will be auto-refunded — or contact us with your order number." });
  const done = confirmOrder(order.id, { paymentId: razorpay_payment_id, method: "Razorpay" });
  res.json({ success: true, orderNumber: done.orderNumber, accessToken: done.accessToken });
}));

// Customer closed / failed the payment popup
r.post("/payment-failed", requireAuth, handle((req, res) => {
  const order = getOrderForUser(req.body?.orderNumber, req.user.id);
  if (order) markPaymentFailed(order.id, clean(req.body?.reason, 200));
  res.json({ ok: true });
}));

/**
 * Re-checks payment with Razorpay (QR polling, "paid but browser closed").
 * Only server-side verification can mark an order paid — never a button click or a screenshot.
 */
async function recheck(order) {
  if (order.paymentStatus === "paid" || order.paymentMethod === "cod" || !razorpayEnabled()) return getOrderById(order.id);
  const o = db.prepare("SELECT razorpay_order_id, razorpay_qr_id FROM orders WHERE id = ?").get(order.id);
  try {
    if (o.razorpay_qr_id) {
      const pays = await fetchQrPayments(o.razorpay_qr_id);
      const p = (pays.items || []).find(x => x.status === "captured");
      if (p) confirmOrder(order.id, { paymentId: p.id, amountPaise: p.amount, method: "UPI QR" });
    }
    if (o.razorpay_order_id) {
      const pays = await fetchRazorpayOrderPayments(o.razorpay_order_id);
      const p = (pays.items || []).find(x => x.status === "captured");
      if (p) confirmOrder(order.id, { paymentId: p.id, amountPaise: p.amount, method: "Razorpay" });
    }
  } catch (e) { console.error("payment recheck:", e.message); }
  return getOrderById(order.id);
}

const lastCheck = new Map();
r.get("/:orderNumber/payment-status", pollLimiter, requireAuth, handle(async (req, res) => {
  let o = getOrderForUser(req.params.orderNumber, req.user.id);
  if (!o) return res.status(404).json({ error: "Order not found" });
  // Ask Razorpay at most every 5 s per order (the webhook usually arrives first)
  if (o.paymentStatus !== "paid" && Date.now() - (lastCheck.get(o.id) || 0) > 5000) { lastCheck.set(o.id, Date.now()); o = await recheck(o); }
  const qr = db.prepare("SELECT qr_image_url, qr_expires_at FROM orders WHERE id = ?").get(o.id);
  res.json({ paymentStatus: o.paymentStatus, status: o.status, paid: o.paymentStatus === "paid", accessToken: o.accessToken, qrExpiresAt: qr.qr_expires_at || null, expired: qr.qr_expires_at ? Date.now() > qr.qr_expires_at : false });
}));

// New QR when the previous one expired (same order, same amount)
r.post("/:orderNumber/regenerate-qr", orderLimiter, requireAuth, handle(async (req, res) => {
  const mine = getOrderForUser(req.params.orderNumber, req.user.id);
  if (!mine) return res.status(404).json({ error: "Order not found" });
  const o = await recheck(mine);
  if (o.paymentStatus === "paid") return res.json({ paid: true });
  if (o.paymentMethod !== "upi_qr" || o.status !== "pending" || !qrEnabled()) return res.status(400).json({ error: "A new QR can't be generated for this order." });
  const prev = db.prepare("SELECT qr_expires_at FROM orders WHERE id = ?").get(o.id);
  if (prev.qr_expires_at && Date.now() < prev.qr_expires_at - 30000) return res.status(400).json({ error: "Your current QR is still valid." });
  db.prepare("UPDATE orders SET payment_status = 'pending' WHERE id = ? AND payment_status = 'failed'").run(o.id);
  res.json(await startPayment(o, "upi_qr"));
}));

r.post("/:orderNumber/refresh-payment", requireAuth, handle(async (req, res) => {
  const order = getOrderForUser(req.params.orderNumber, req.user.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  res.json(publicOrder(await recheck(order)));
}));

// Order confirmation page: the owner (logged in) or anyone holding the secret access token from checkout
r.get("/view/:orderNumber", optionalAuth, handle((req, res) => {
  const order = getOrderByNumber(req.params.orderNumber);
  const token = String(req.query.token || "");
  const owner = order && req.user && order.userId === req.user.id;
  if (!order || (!owner && (token.length < 20 || order.accessToken !== token))) return res.status(404).json({ error: "Order not found" });
  const { accessToken, ...rest } = publicOrder(order); // eslint-disable-line no-unused-vars
  res.json(rest);
}));

// Public tracking: order number + the email/phone used. Personal details are masked here.
r.get("/track", orderLimiter, handle((req, res) => {
  const order = getOrderByNumber(req.query.order);
  const contact = String(req.query.contact || "").trim().toLowerCase();
  const phone = normPhone(contact);
  if (!order || !((order.customer.email && order.customer.email === contact) || (phone && order.customer.phone === phone)) || (order.status === "pending" && order.paymentMethod !== "cod"))
    return res.status(404).json({ error: "We couldn't find an order with those details. Please check the order number and the email/phone used at checkout." });
  const { accessToken, ...rest } = publicOrder(order); // eslint-disable-line no-unused-vars
  res.json({
    ...rest,
    customer: { name: order.customer.name.split(" ")[0], email: "", phone: maskPhone(order.customer.phone) },
    address: { line1: "", line2: "", landmark: "", city: order.address.city, state: order.address.state, pincode: order.address.pincode },
    giftMessage: "", notes: "", masked: true,
  });
}));

export default r;

import crypto from "crypto";
import db from "../db.js";
import { mapOrder } from "./mappers.js";
import { notifyNewOrder, notifyStatusChange, notifyAdmin } from "./notify.js";
import { PricingError } from "./pricing.js";
import { awardStampForOrder, revokeStampForOrder, reserveVoucher, useVoucher, releaseVoucher } from "./rewards.js";
import { getSettings, num } from "./settings.js";

// Lifecycle. "confirmed" = Order placed (+ payment confirmed for prepaid orders).
export const ORDER_STATUSES = ["pending", "confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered", "cancelled", "return_requested", "returned"];
export const FORWARD = ["confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered"];
export const rank = (s) => FORWARD.indexOf(s);

// Other modules (Shiprocket) subscribe to order confirmation without creating import cycles
export const hooks = { afterConfirm: [] };

export function getOrderById(id) {
  const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
  if (!o) return null;
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(o.id);
  const events = db.prepare("SELECT * FROM order_events WHERE order_id = ? ORDER BY id").all(o.id);
  return mapOrder(o, items, events);
}

export function getOrderByNumber(num) {
  const o = db.prepare("SELECT id FROM orders WHERE order_number = ?").get(String(num || "").trim().toUpperCase());
  return o ? getOrderById(o.id) : null;
}

/** Ownership-checked lookup: returns the order only if it belongs to this user */
export function getOrderForUser(orderNumber, userId) {
  const o = db.prepare("SELECT id FROM orders WHERE order_number = ? AND user_id = ?").get(String(orderNumber || "").trim().toUpperCase(), userId);
  return o ? getOrderById(o.id) : null;
}

export const addEvent = (orderId, status, note, source = "system") =>
  db.prepare("INSERT INTO order_events (order_id, status, note, source) VALUES (?, ?, ?, ?)").run(orderId, status, note ? String(note).slice(0, 300) : null, source);

export function findByIdempotencyKey(userId, key) {
  if (!key) return null;
  const o = db.prepare("SELECT id FROM orders WHERE user_id = ? AND idempotency_key = ?").get(userId, key);
  return o ? getOrderById(o.id) : null;
}

export function insertOrder({ quote, customer, address, notes, paymentMethod, userId, idempotencyKey, giftMessage, whatsappUpdates }) {
  const tx = db.transaction(() => {
    const token = crypto.randomBytes(18).toString("hex");
    const r = db.prepare(`
      INSERT INTO orders (access_token, user_id, customer_name, email, phone, address_line1, address_line2, landmark, city, state, pincode, notes,
        subtotal, discount, coupon_code, voucher_code, voucher_discount, gift_wrap, gift_message, gift_fee,
        shipping_fee, cod_fee, total, payment_method, payment_status, status, idempotency_key, whatsapp_updates)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending', ?, ?)
    `).run(token, userId, customer.name, customer.email || "", customer.phone,
      address.house, address.street, address.landmark || null, address.city, address.state, address.pincode, notes || null,
      quote.subtotal, quote.discount, quote.couponCode || null, quote.voucherCode || null, quote.voucherDiscount || 0,
      quote.giftWrap ? 1 : 0, quote.giftWrap ? (giftMessage || null) : null, quote.giftFee || 0,
      quote.shippingFee, quote.codFee, quote.total, paymentMethod, idempotencyKey || null, whatsappUpdates ? 1 : 0);
    const id = Number(r.lastInsertRowid);
    db.prepare("UPDATE orders SET order_number = ? WHERE id = ?").run(`BB${10000 + id}`, id);
    const ins = db.prepare("INSERT INTO order_items (order_id, product_id, name, image, price, qty, sku, hsn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const l of quote.lines) ins.run(id, l.productId, l.name, l.image, l.price, l.qty, l.sku || null, l.hsn || null);
    if (quote.voucherCode && !reserveVoucher(quote.voucherCode, userId, id)) {
      throw new PricingError("This voucher is already being used on another order");
    }
    addEvent(id, "pending", paymentMethod === "cod" ? "Order placed (Cash on Delivery)" : "Awaiting online payment", "customer");
    return id;
  });
  return tx();
}

function applyStock(orderId, sign) {
  const items = db.prepare("SELECT product_id, qty FROM order_items WHERE order_id = ?").all(orderId);
  const stmt = sign < 0
    ? db.prepare("UPDATE products SET stock = MAX(stock - ?, 0) WHERE id = ?")
    : db.prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
  for (const it of items) if (it.product_id) stmt.run(it.qty, it.product_id);
}

/**
 * Moves an order from pending → confirmed. Deducts stock, counts coupon usage and uses the voucher exactly once.
 * Safe to call many times (browser callback + webhook + polling). amountPaise, if given, must equal the order total.
 */
export function confirmOrder(orderId, { paymentId, amountPaise, method } = {}) {
  let changed = false;
  let alert = null;
  const tx = db.transaction(() => {
    const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
    if (!o) return;
    if (o.payment_method !== "cod" && paymentId) {
      if (amountPaise != null && Number(amountPaise) !== Math.round(o.total * 100)) {
        addEvent(o.id, "payment_mismatch", `Payment ${paymentId} amount ₹${amountPaise / 100} does not match order total ₹${o.total}`, "payment");
        alert = `Payment amount mismatch on ${o.order_number}: received ₹${amountPaise / 100}, expected ₹${o.total}. Payment ${paymentId}. Please review in Razorpay.`;
        return;
      }
      if (o.payment_status === "paid") {
        if (o.razorpay_payment_id && o.razorpay_payment_id !== paymentId) {
          const seen = db.prepare("SELECT 1 FROM order_events WHERE order_id = ? AND status = 'duplicate_payment' AND note LIKE ?").get(o.id, `%${paymentId}%`);
          if (!seen) {
            addEvent(o.id, "duplicate_payment", `Second payment ${paymentId} received — refund it from Razorpay`, "payment");
            alert = `Duplicate payment on ${o.order_number}: ${paymentId} (first: ${o.razorpay_payment_id}). Refund the duplicate from the Razorpay dashboard or Admin → Order.`;
          }
        }
      } else {
        db.prepare("UPDATE orders SET payment_status = 'paid', razorpay_payment_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(paymentId, o.id);
        addEvent(o.id, "paid", `Payment confirmed${method ? ` via ${method}` : ""} (${paymentId})`, "payment");
        if (o.status === "cancelled") {
          db.prepare("UPDATE orders SET payment_status = 'refund_pending' WHERE id = ?").run(o.id);
          alert = `Payment ${paymentId} arrived for CANCELLED order ${o.order_number}. Refund it.`;
        }
      }
    }
    if (o.status !== "pending") return;
    if (o.payment_method !== "cod" && !paymentId && o.payment_status !== "paid") return; // prepaid needs a verified payment
    if (!o.stock_applied) {
      applyStock(o.id, -1);
      if (o.coupon_code) db.prepare("UPDATE coupons SET used_count = used_count + 1 WHERE code = ?").run(o.coupon_code);
    }
    useVoucher(o.id);
    db.prepare("UPDATE orders SET status = 'confirmed', stock_applied = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(o.id);
    addEvent(o.id, "confirmed", "Order placed", "system");
    // Bought items leave the customer's saved cart
    if (o.user_id) db.prepare("DELETE FROM cart_items WHERE user_id = ? AND product_id IN (SELECT product_id FROM order_items WHERE order_id = ?)").run(o.user_id, o.id);
    changed = true;
  });
  tx();
  const order = getOrderById(orderId);
  if (alert) notifyAdmin("⚠️ Payment needs attention", alert).catch(() => {});
  if (changed) {
    notifyNewOrder(order).catch(e => console.error("notify failed", e));
    for (const fn of hooks.afterConfirm) setImmediate(() => Promise.resolve(fn(order)).catch(e => console.error("afterConfirm hook failed", e.message)));
  }
  return order;
}

export function markPaymentFailed(orderId, reason) {
  const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  if (!o || o.payment_status === "paid" || o.status !== "pending") return;
  db.prepare("UPDATE orders SET payment_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(orderId);
  addEvent(orderId, "payment_failed", reason ? String(reason).slice(0, 200) : "Payment failed / cancelled", "payment");
  releaseVoucher(orderId);
}

/**
 * Single place where order status changes happen (admin, customer, Shiprocket webhook).
 * Handles stock, coupons, vouchers, BerryClub stamps and notifications.
 */
export function setStatus(orderId, status, { note, source = "admin", notify = true, cancelReason } = {}) {
  if (!ORDER_STATUSES.includes(status)) return null;
  const before = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  if (!before || before.status === status) return before ? getOrderById(orderId) : null;
  db.transaction(() => {
    if (before.status === "pending" && status !== "cancelled" && !before.stock_applied) {
      applyStock(orderId, -1);
      if (before.coupon_code) db.prepare("UPDATE coupons SET used_count = used_count + 1 WHERE code = ?").run(before.coupon_code);
      db.prepare("UPDATE orders SET stock_applied = 1 WHERE id = ?").run(orderId);
      useVoucher(orderId);
    }
    if (status === "cancelled") {
      if (before.stock_applied) { applyStock(orderId, +1); db.prepare("UPDATE orders SET stock_applied = 0 WHERE id = ?").run(orderId); }
      if (before.coupon_code && before.stock_applied) db.prepare("UPDATE coupons SET used_count = MAX(used_count - 1, 0) WHERE code = ?").run(before.coupon_code);
      if (before.payment_status === "paid") db.prepare("UPDATE orders SET payment_status = 'refund_pending' WHERE id = ?").run(orderId);
      db.prepare("UPDATE orders SET cancel_reason = ?, cancelled_by = ? WHERE id = ?").run(cancelReason || note || null, source, orderId);
      if (rank(before.status) < rank("delivered")) releaseVoucher(orderId);
    }
    db.prepare(`UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP${status === "delivered" ? ", delivered_at = COALESCE(delivered_at, CURRENT_TIMESTAMP)" : ""} WHERE id = ?`).run(status, orderId);
    addEvent(orderId, status, note || null, source);
    if (status === "delivered") awardStampForOrder(orderId);
    if (["cancelled", "returned"].includes(status)) revokeStampForOrder(orderId, status === "returned" ? "Order returned" : "Order cancelled");
  })();
  const order = getOrderById(orderId);
  if (notify) notifyStatusChange(order).catch(e => console.error("notify failed", e));
  return order;
}

export function updateOrderByAdmin(orderId, patch) {
  const before = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  if (!before) return null;
  const fields = {};
  for (const k of ["courier", "tracking_number", "tracking_url", "admin_note", "payment_status"]) {
    if (patch[k] !== undefined) fields[k] = patch[k] === "" ? null : patch[k];
  }
  if (fields.payment_status && !["pending", "paid", "failed", "refunded", "refund_pending"].includes(fields.payment_status)) delete fields.payment_status;
  if (fields.tracking_url && !/^https:\/\//i.test(fields.tracking_url)) delete fields.tracking_url;
  if (Object.keys(fields).length) {
    const sets = Object.keys(fields).map(k => `${k} = @${k}`).join(", ");
    db.prepare(`UPDATE orders SET ${sets}, updated_at = CURRENT_TIMESTAMP WHERE id = @id`).run({ ...fields, id: orderId });
    if (fields.payment_status && fields.payment_status !== before.payment_status) {
      addEvent(orderId, "payment_" + fields.payment_status, "Payment status updated by admin", "admin");
      if (fields.payment_status === "refunded") revokeStampForOrder(orderId, "Order refunded");
      if (fields.payment_status === "paid" && before.status === "delivered") awardStampForOrder(orderId);
    }
  }
  if (patch.status && patch.status !== before.status) {
    return setStatus(orderId, patch.status, { note: patch.status_note, source: "admin", notify: patch.notify_customer !== false });
  }
  return getOrderById(orderId);
}

// ─── Customer self-service rules ─────────────────────────────────────
export function cancelEligibility(o) {
  const s = getSettings();
  const limit = FORWARD.includes(s.cancel_until_status) ? s.cancel_until_status : "packed";
  if (o.status === "pending") return { ok: true };
  if (rank(o.status) < 0) return { ok: false, reason: "This order can't be cancelled." };
  if (o.shipment?.awb || o.awb_code) return { ok: false, reason: "Your order has already been handed to the courier, so it can't be cancelled. You can request a return after delivery." };
  if (rank(o.status) > rank(limit)) return { ok: false, reason: "Your order has already shipped, so it can't be cancelled. You can request a return after delivery." };
  return { ok: true };
}

export function returnEligibility(o) {
  const s = getSettings();
  if (o.status !== "delivered") return { ok: false, reason: "Returns can be requested after the order is delivered." };
  const days = num(s.return_window_days, 7);
  const at = o.deliveredAt || o.delivered_at;
  if (at) {
    const deadline = new Date(String(at).replace(" ", "T") + "Z").getTime() + days * 864e5;
    if (Date.now() > deadline) return { ok: false, reason: `The ${days}-day return window for this order has closed.` };
  }
  return { ok: true, windowDays: days };
}

// Abandoned online orders: free up reserved vouchers after 2 hours
export function releaseStaleReservations() {
  const stale = db.prepare(`SELECT id FROM orders WHERE status = 'pending' AND payment_method != 'cod' AND payment_status != 'paid' AND created_at < datetime('now','-2 hours') AND voucher_code IS NOT NULL`).all();
  for (const o of stale) releaseVoucher(o.id);
}

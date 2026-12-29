import db from "../db.js";
import { getSettings, num, bool } from "./settings.js";
import { mapProduct } from "./mappers.js";
import { qrEnabled, razorpayEnabled } from "./config.js";

export class PricingError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const REAL_ORDER = "status NOT IN ('pending','cancelled') AND (payment_method = 'cod' OR payment_status IN ('paid','refunded','refund_pending'))";

/**
 * Validates a coupon OR a BerryClub voucher code for this customer.
 * Vouchers belong to one customer: nobody else can use them, even if they know the code.
 */
export function validateCode(code, subtotal, userId) {
  const c = String(code || "").trim().toUpperCase();
  if (!c) return { kind: null, code: "", discount: 0, description: "" };
  if (c.length > 30) throw new PricingError("This code is not valid");

  const v = db.prepare("SELECT * FROM vouchers WHERE code = ?").get(c);
  if (v) {
    if (!userId || v.user_id !== userId) throw new PricingError("This code is not valid");
    if (v.status === "used") throw new PricingError("This voucher has already been used");
    if (v.status !== "active") throw new PricingError("This voucher is not active");
    if (v.expires_at < todayIST()) throw new PricingError("This voucher has expired");
    if (subtotal < v.min_order) throw new PricingError(`Add items worth ₹${v.min_order - subtotal} more to use this voucher`);
    let discount = v.type === "percent" ? Math.floor((subtotal * v.value) / 100) : v.value;
    if (v.max_discount) discount = Math.min(discount, v.max_discount);
    discount = Math.min(discount, subtotal);
    return { kind: "voucher", code: v.code, discount, description: "BerryClub reward voucher", voucherId: v.id };
  }

  const k = db.prepare("SELECT * FROM coupons WHERE code = ?").get(c);
  if (!k || !k.is_active) throw new PricingError("This coupon code is not valid");
  if (k.expires_at && k.expires_at < todayIST()) throw new PricingError("This coupon has expired");
  if (k.usage_limit != null && k.used_count >= k.usage_limit) throw new PricingError("This coupon has reached its usage limit");
  if (subtotal < (k.min_order || 0)) throw new PricingError(`Add items worth ₹${k.min_order - subtotal} more to use ${k.code}`);
  if ((k.first_order_only || k.per_user_limit) && !userId) throw new PricingError(`Please log in to use ${k.code}`);
  if (k.first_order_only) {
    const prior = db.prepare(`SELECT COUNT(*) n FROM orders WHERE user_id = ? AND ${REAL_ORDER}`).get(userId).n;
    if (prior > 0) throw new PricingError(`${k.code} is valid on your first order only`);
  }
  if (k.per_user_limit) {
    const used = db.prepare(`SELECT COUNT(*) n FROM orders WHERE user_id = ? AND coupon_code = ? AND ${REAL_ORDER}`).get(userId, k.code).n;
    if (used >= k.per_user_limit) throw new PricingError(`You've already used ${k.code}${k.per_user_limit > 1 ? ` ${k.per_user_limit} times` : ""}`);
  }
  let discount = k.type === "flat" ? k.value : Math.floor((subtotal * k.value) / 100);
  if (k.type === "percent" && k.max_discount) discount = Math.min(discount, k.max_discount);
  discount = Math.min(discount, subtotal);
  return { kind: "coupon", code: k.code.toUpperCase(), discount, description: k.description || "" };
}

/** Reads a customer's saved cart from the database as [{ id, qty }] */
export const cartItemsFor = (userId) => db.prepare("SELECT product_id id, qty FROM cart_items WHERE user_id = ?").all(userId);

/**
 * Prices a cart using ONLY database prices — never trust prices sent by the browser.
 * items: [{ id, qty }]
 */
export function quote({ items, couponCode, paymentMethod = "online", userId = null, giftWrap = false }) {
  if (!Array.isArray(items) || items.length === 0) throw new PricingError("Your cart is empty");
  if (items.length > 50) throw new PricingError("Too many items in cart");
  const s = getSettings();

  const merged = new Map();
  for (const it of items) {
    const id = Number(it.id);
    const qty = Math.floor(Number(it.qty));
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 20) throw new PricingError("Invalid cart item");
    merged.set(id, Math.min(20, (merged.get(id) || 0) + qty));
  }

  const lines = [];
  for (const [id, qty] of merged) {
    const row = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
    if (!row || !row.is_active) throw new PricingError("A product in your cart is no longer available. Please remove it and try again.");
    const p = mapProduct(row);
    if (p.stock < qty) {
      throw new PricingError(p.stock > 0 ? `Only ${p.stock} left of "${p.name}". Please reduce the quantity.` : `"${p.name}" just went out of stock.`);
    }
    lines.push({ productId: p.id, name: p.name, image: p.image, price: p.price, mrp: p.mrp, qty, lineTotal: p.price * qty, sku: p.sku, hsn: p.hsn || s.default_hsn });
  }

  const subtotal = lines.reduce((a, l) => a + l.lineTotal, 0);
  const mrpTotal = lines.reduce((a, l) => a + l.mrp * l.qty, 0);
  const code = validateCode(couponCode, subtotal, userId);
  const discount = code.kind === "coupon" ? code.discount : 0;
  const voucherDiscount = code.kind === "voucher" ? code.discount : 0;
  const afterDiscount = subtotal - discount - voucherDiscount;

  const giftAvailable = bool(s.gift_wrap_enabled);
  const giftFee = giftWrap && giftAvailable ? Math.max(0, num(s.gift_wrap_fee, 0)) : 0;
  const threshold = num(s.free_shipping_threshold, 299);
  const isCod = paymentMethod === "cod";
  const shippingFee = afterDiscount >= threshold ? 0 : num(s.shipping_fee, 49);
  const codFee = isCod ? num(s.cod_fee, 50) : 0;
  const total = afterDiscount + giftFee + shippingFee + codFee;

  return {
    lines,
    subtotal,
    mrpTotal,
    savings: mrpTotal - subtotal + discount + voucherDiscount,
    discount,
    couponCode: code.kind === "coupon" ? code.code : "",
    couponDescription: code.description,
    voucherCode: code.kind === "voucher" ? code.code : "",
    voucherId: code.voucherId || null,
    voucherDiscount,
    giftWrap: Boolean(giftWrap && giftAvailable),
    giftFee,
    giftAvailable,
    giftWrapFee: num(s.gift_wrap_fee, 0),
    shippingFee,
    codFee,
    total,
    rewardEligible: afterDiscount >= num(s.reward_min_order, 199),
    freeShippingThreshold: threshold,
    amountForFreeShipping: Math.max(0, threshold - afterDiscount),
    codAvailable: bool(s.cod_enabled) && total <= num(s.cod_max_order, 5000),
    onlineAvailable: bool(s.online_payment_enabled) && razorpayEnabled(),
    qrAvailable: bool(s.upi_qr_enabled) && qrEnabled(),
  };
}

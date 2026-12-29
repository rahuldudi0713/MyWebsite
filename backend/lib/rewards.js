import crypto from "crypto";
import db from "../db.js";
import { getSettings, num, bool } from "./settings.js";
import { todayIST } from "./pricing.js";

/**
 * BerryClub rules (all editable in Admin → Settings → BerryClub):
 *  - A delivered order whose value after discounts is ≥ reward_min_order earns ONE stamp (order_id is UNIQUE → never twice).
 *  - Every reward_stamps_needed active stamps unlock ONE voucher for that milestone (UNIQUE(user_id, milestone) → never twice).
 *  - If an order is later cancelled / returned / refunded, its stamp is revoked; an unused voucher that is no longer
 *    backed by enough stamps is revoked too (and re-activated if the customer earns the stamps again).
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => "BC" + Array.from(crypto.randomBytes(8), b => ALPHABET[b % ALPHABET.length]).join("");
const ledger = (userId, kind, orderId, voucherId, note) =>
  db.prepare("INSERT INTO reward_ledger (user_id, kind, order_id, voucher_id, note) VALUES (?, ?, ?, ?, ?)").run(userId, kind, orderId || null, voucherId || null, note || null);

export function rules() {
  const s = getSettings();
  return {
    enabled: bool(s.rewards_enabled),
    minOrder: num(s.reward_min_order, 199),
    stampsNeeded: Math.max(1, num(s.reward_stamps_needed, 5)),
    voucherType: s.reward_voucher_type === "percent" ? "percent" : "flat",
    voucherValue: Math.max(1, num(s.reward_voucher_value, 150)),
    voucherMax: num(s.reward_voucher_max, 150) || null,
    voucherMinOrder: num(s.reward_voucher_min_order, 249),
    validityDays: Math.max(1, num(s.reward_voucher_validity_days, 90)),
  };
}

const orderValue = (o) => o.subtotal - (o.discount || 0) - (o.voucher_discount || 0);

export function reconcileVouchers(userId) {
  const r = rules();
  db.transaction(() => {
    const stamps = db.prepare("SELECT COUNT(*) n FROM reward_stamps WHERE user_id = ? AND status = 'active'").get(userId).n;
    const earned = Math.floor(stamps / r.stampsNeeded);
    const today = todayIST();
    for (let m = 1; m <= earned; m++) {
      const v = db.prepare("SELECT * FROM vouchers WHERE user_id = ? AND milestone = ?").get(userId, m);
      if (!v) {
        const expires = new Date(Date.now() + r.validityDays * 864e5 + 330 * 60000).toISOString().slice(0, 10);
        let code; do { code = newCode(); } while (db.prepare("SELECT 1 FROM vouchers WHERE code = ? UNION SELECT 1 FROM coupons WHERE code = ?").get(code, code));
        const info = db.prepare(`INSERT OR IGNORE INTO vouchers (user_id, code, milestone, type, value, max_discount, min_order, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(userId, code, m, r.voucherType, r.voucherValue, r.voucherType === "percent" ? r.voucherMax : null, r.voucherMinOrder, expires);
        if (info.changes) ledger(userId, "voucher_issued", null, info.lastInsertRowid, `Milestone ${m}: ${r.voucherType === "flat" ? `₹${r.voucherValue}` : `${r.voucherValue}%`} off voucher`);
      } else if (v.status === "revoked" && v.expires_at >= today) {
        db.prepare("UPDATE vouchers SET status = 'active' WHERE id = ?").run(v.id);
        ledger(userId, "voucher_restored", null, v.id, `Milestone ${m} voucher re-activated`);
      }
    }
    // Unused vouchers for milestones no longer backed by stamps
    const extra = db.prepare("SELECT * FROM vouchers WHERE user_id = ? AND milestone > ? AND status = 'active'").all(userId, earned);
    for (const v of extra) {
      db.prepare("UPDATE vouchers SET status = 'revoked' WHERE id = ?").run(v.id);
      ledger(userId, "voucher_revoked", null, v.id, "Stamp count dropped after a cancelled/returned order");
    }
    db.prepare("UPDATE vouchers SET status = 'expired' WHERE user_id = ? AND status = 'active' AND expires_at < ?").run(userId, today);
  })();
}

export function awardStampForOrder(orderId) {
  const r = rules();
  const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  if (!o || !o.user_id || !r.enabled) return false;
  if (o.status !== "delivered") return false;
  if (o.payment_method !== "cod" && o.payment_status !== "paid") return false;
  if (orderValue(o) < r.minOrder) return false;
  const info = db.prepare("INSERT OR IGNORE INTO reward_stamps (user_id, order_id) VALUES (?, ?)").run(o.user_id, o.id);
  if (!info.changes) {
    // Already has a stamp row — re-activate if it was revoked (e.g. return rejected)
    const st = db.prepare("SELECT * FROM reward_stamps WHERE order_id = ?").get(o.id);
    if (st?.status === "revoked") {
      db.prepare("UPDATE reward_stamps SET status = 'active', revoked_at = NULL WHERE id = ?").run(st.id);
      ledger(o.user_id, "stamp_restored", o.id, null, `Order ${o.order_number}`);
    } else return false;
  } else {
    ledger(o.user_id, "stamp_earned", o.id, null, `Order ${o.order_number}`);
  }
  reconcileVouchers(o.user_id);
  return true;
}

export function revokeStampForOrder(orderId, reason) {
  const st = db.prepare("SELECT * FROM reward_stamps WHERE order_id = ? AND status = 'active'").get(orderId);
  if (!st) return false;
  db.prepare("UPDATE reward_stamps SET status = 'revoked', revoked_at = CURRENT_TIMESTAMP WHERE id = ?").run(st.id);
  const o = db.prepare("SELECT order_number FROM orders WHERE id = ?").get(orderId);
  ledger(st.user_id, "stamp_revoked", orderId, null, `${reason || "Order cancelled/returned"} (${o?.order_number || orderId})`);
  reconcileVouchers(st.user_id);
  return true;
}

// Voucher lifecycle tied to an order: reserved at checkout, used on confirmation, released if the order fails/cancels.
export function reserveVoucher(code, userId, orderId) {
  const r = db.prepare("UPDATE vouchers SET status = 'reserved', used_order_id = ? WHERE code = ? AND user_id = ? AND status = 'active'").run(orderId, code, userId);
  return r.changes === 1;
}
export function useVoucher(orderId) {
  const o = db.prepare("SELECT order_number, voucher_code, user_id FROM orders WHERE id = ?").get(orderId);
  // Normally reserved for this order; if the reservation was released (very late payment) take it back if still unused
  const v = db.prepare("SELECT * FROM vouchers WHERE used_order_id = ? AND status IN ('reserved','active')").get(orderId)
    || (o?.voucher_code ? db.prepare("SELECT * FROM vouchers WHERE code = ? AND user_id = ? AND status = 'active'").get(o.voucher_code, o.user_id) : null);
  if (!v) return;
  db.prepare("UPDATE vouchers SET status = 'used', used_order_id = ?, used_at = CURRENT_TIMESTAMP WHERE id = ?").run(orderId, v.id);
  ledger(v.user_id, "voucher_used", orderId, v.id, `Used on ${o?.order_number}`);
}
export function releaseVoucher(orderId) {
  const v = db.prepare("SELECT * FROM vouchers WHERE used_order_id = ? AND status IN ('reserved','used')").get(orderId);
  if (!v) return;
  const status = v.expires_at < todayIST() ? "expired" : "active";
  db.prepare("UPDATE vouchers SET status = ?, used_order_id = NULL, used_at = NULL WHERE id = ?").run(status, v.id);
  if (v.status === "used") ledger(v.user_id, "voucher_returned", orderId, v.id, "Order cancelled — voucher returned");
  reconcileVouchers(v.user_id);
}

export function getRewards(userId) {
  reconcileVouchers(userId);
  const r = rules();
  const stamps = db.prepare(`SELECT s.id, s.status, s.created_at, o.order_number FROM reward_stamps s JOIN orders o ON o.id = s.order_id WHERE s.user_id = ? ORDER BY s.id`).all(userId);
  const active = stamps.filter(s => s.status === "active").length;
  const vouchers = db.prepare("SELECT id, code, milestone, type, value, max_discount, min_order, status, expires_at, used_at, created_at FROM vouchers WHERE user_id = ? ORDER BY milestone DESC").all(userId);
  const qualifyingOrders = db.prepare(`SELECT COUNT(*) n FROM reward_stamps WHERE user_id = ? AND status = 'active'`).get(userId).n;
  const history = db.prepare("SELECT kind, note, created_at FROM reward_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 50").all(userId);
  return {
    rules: r,
    totalStamps: active,
    qualifyingOrders,
    stampsInCard: active % r.stampsNeeded,
    toNextReward: r.stampsNeeded - (active % r.stampsNeeded),
    stamps: stamps.map(s => ({ status: s.status, orderNumber: s.order_number, at: s.created_at })),
    available: vouchers.filter(v => v.status === "active" || v.status === "reserved"),
    used: vouchers.filter(v => v.status === "used"),
    expired: vouchers.filter(v => v.status === "expired" || v.status === "revoked"),
    history,
  };
}

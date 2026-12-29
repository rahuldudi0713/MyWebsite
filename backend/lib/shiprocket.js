import crypto from "crypto";
import db from "../db.js";
import { config, shiprocketEnabled } from "./config.js";
import { getSettings, kv, num, bool } from "./settings.js";
import { getOrderById, addEvent, setStatus, rank, hooks } from "./orders.js";
import { notifyAdmin } from "./notify.js";

/**
 * Shiprocket API v1 (external). Docs: https://apidocs.shiprocket.in
 * Auth: POST /auth/login with the API user's email+password → bearer token (valid ~10 days). Cached in the kv table.
 * Every call is server-side; credentials never reach the browser.
 */
export class ShiprocketError extends Error {
  constructor(message, status = 502, data) { super(message); this.status = status; this.data = data; this.expose = true; }
}

const TOKEN_KEY = "shiprocket_token";

async function login() {
  const r = await fetch(`${config.shiprocket.baseUrl}/auth/login`, {
    method: "POST", signal: AbortSignal.timeout(20000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: config.shiprocket.email, password: config.shiprocket.password }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.token) throw new ShiprocketError(`Shiprocket login failed: ${d.message || r.status}. Check SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD (use an API user).`, 502);
  kv.set(TOKEN_KEY, d.token, 9 * 24 * 3600 * 1000);
  return d.token;
}

async function sr(method, path, body, retry = true) {
  if (!shiprocketEnabled()) throw new ShiprocketError("Shiprocket is not configured. Add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD to backend/.env", 503);
  const token = kv.get(TOKEN_KEY) || await login();
  const r = await fetch(`${config.shiprocket.baseUrl}${path}`, {
    method, signal: AbortSignal.timeout(25000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401 && retry) { kv.del(TOKEN_KEY); return sr(method, path, body, false); }
  const text = await r.text();
  let d; try { d = JSON.parse(text); } catch { d = { message: text.slice(0, 200) }; }
  if (!r.ok) {
    const errs = d?.errors ? Object.values(d.errors).flat().join("; ") : "";
    throw new ShiprocketError(`Shiprocket: ${d?.message || r.status}${errs ? ` — ${errs}` : ""}`, r.status >= 500 ? 502 : 400, d);
  }
  return d;
}

const raw = (id) => db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
const fmtDate = (d) => new Date(String(d).replace(" ", "T") + "Z").toISOString().replace("T", " ").slice(0, 16);

function buildOrderPayload(o) {
  const s = getSettings();
  const items = db.prepare("SELECT oi.*, p.weight_grams FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?").all(o.id);
  const [first, ...rest] = String(o.customer_name).trim().split(/\s+/);
  const weightG = items.reduce((a, i) => a + (i.weight_grams || num(s.shiprocket_default_weight_grams, 250)) * i.qty, 0);
  return {
    order_id: o.order_number,
    order_date: fmtDate(o.created_at),
    pickup_location: s.shiprocket_pickup_location || "Primary",
    comment: o.gift_wrap ? `Gift packaging${o.gift_message ? ` — message: ${o.gift_message}` : ""}`.slice(0, 250) : "",
    billing_customer_name: first || o.customer_name,
    billing_last_name: rest.join(" "),
    billing_address: o.address_line1,
    billing_address_2: [o.address_line2, o.landmark ? `Near ${o.landmark}` : ""].filter(Boolean).join(", "),
    billing_city: o.city,
    billing_pincode: o.pincode,
    billing_state: o.state,
    billing_country: "India",
    billing_email: o.email || s.store_email,
    billing_phone: o.phone,
    shipping_is_billing: true,
    order_items: items.map(i => ({ name: i.name, sku: i.sku || `BB-${i.product_id || i.id}`, units: i.qty, selling_price: i.price, discount: 0, tax: 0, hsn: i.hsn || s.default_hsn || "" })),
    // COD amount Shiprocket collects = sub_total + shipping + giftwrap + transaction − discount = our order total
    payment_method: o.payment_method === "cod" ? "COD" : "Prepaid",
    sub_total: o.subtotal,
    total_discount: (o.discount || 0) + (o.voucher_discount || 0),
    shipping_charges: o.shipping_fee || 0,
    giftwrap_charges: o.gift_fee || 0,
    transaction_charges: o.cod_fee || 0,
    length: num(s.shiprocket_length_cm, 15), breadth: num(s.shiprocket_breadth_cm, 12), height: num(s.shiprocket_height_cm, 5),
    weight: Math.max(0.05, Math.round(weightG) / 1000),
  };
}

/**
 * Creates the order in Shiprocket once. A DB claim ("syncing") prevents two parallel calls; an existing
 * sr_order_id short-circuits; and if Shiprocket already has this order_id we look it up instead of creating a duplicate.
 */
export async function syncOrder(orderId, { force = false } = {}) {
  const now = Date.now();
  const claim = db.prepare(`UPDATE orders SET sr_sync_state = 'syncing', sr_sync_started_at = ?, sr_attempts = sr_attempts + 1
    WHERE id = ? AND sr_order_id IS NULL AND status NOT IN ('pending','cancelled')
      AND (payment_method = 'cod' OR payment_status = 'paid')
      AND (sr_sync_state != 'syncing' OR sr_sync_started_at < ?)`).run(now, orderId, now - 120000);
  if (!claim.changes) {
    const o = raw(orderId);
    if (o?.sr_order_id) return getOrderById(orderId);
    if (!force) return getOrderById(orderId);
    throw new ShiprocketError(o?.sr_sync_state === "syncing" ? "Sync already in progress — try again in a minute." : "This order isn't eligible for shipping yet (unpaid, pending or cancelled).", 409);
  }
  const o = raw(orderId);
  try {
    let d;
    try {
      d = await sr("POST", "/orders/create/adhoc", buildOrderPayload(o));
    } catch (e) {
      if (/already exist/i.test(e.message)) d = await findExisting(o.order_number);
      else throw e;
    }
    if (!d?.order_id) throw new ShiprocketError(`Shiprocket did not return an order id${d?.message ? `: ${d.message}` : ""}`);
    db.prepare(`UPDATE orders SET sr_order_id = ?, sr_shipment_id = ?, awb_code = COALESCE(NULLIF(?, ''), awb_code), courier = COALESCE(NULLIF(?, ''), courier),
      courier_company_id = COALESCE(NULLIF(?, ''), courier_company_id), sr_status = ?, sr_sync_state = 'synced', sr_error = NULL, sr_synced_at = CURRENT_TIMESTAMP WHERE id = ?`)
      .run(String(d.order_id), d.shipment_id ? String(d.shipment_id) : null, d.awb_code || "", d.courier_name || "", d.courier_company_id ? String(d.courier_company_id) : "", d.status || "NEW", orderId);
    addEvent(orderId, "shiprocket_synced", `Shiprocket order ${d.order_id}${d.shipment_id ? ` · shipment ${d.shipment_id}` : ""}`, "shiprocket");
    if (rank(o.status) < rank("processing")) setStatus(orderId, "processing", { note: "Sent to shipping partner", source: "system", notify: false });
    return getOrderById(orderId);
  } catch (e) {
    db.prepare("UPDATE orders SET sr_sync_state = 'failed', sr_error = ? WHERE id = ?").run(e.message.slice(0, 500), orderId);
    addEvent(orderId, "shiprocket_failed", e.message.slice(0, 200), "shiprocket");
    throw e;
  }
}

async function findExisting(orderNumber) {
  const d = await sr("GET", `/orders?search=${encodeURIComponent(orderNumber)}`);
  const hit = (d?.data || []).find(x => String(x.channel_order_id) === orderNumber);
  if (!hit) throw new ShiprocketError("Shiprocket says this order already exists, but it couldn't be found. Check the Shiprocket panel.");
  const sh = hit.shipments?.[0] || {};
  return { order_id: hit.id, shipment_id: sh.id, awb_code: sh.awb, courier_name: sh.courier, status: hit.status };
}

const needSynced = (o) => { if (!o?.sr_shipment_id) throw new ShiprocketError("Sync this order to Shiprocket first.", 409); };

export async function serviceability(orderId) {
  const o = raw(orderId);
  const s = getSettings();
  const weight = buildOrderPayload(o).weight;
  const d = await sr("GET", `/courier/serviceability/?pickup_postcode=${encodeURIComponent(s.store_pincode)}&delivery_postcode=${encodeURIComponent(o.pincode)}&cod=${o.payment_method === "cod" ? 1 : 0}&weight=${weight}`);
  const list = d?.data?.available_courier_companies || [];
  return {
    recommended: d?.data?.recommended_courier_company_id || null,
    couriers: list.map(c => ({ id: c.courier_company_id, name: c.courier_name, rate: c.rate, etd: c.etd, rating: c.rating, cod: !!c.cod })).slice(0, 25),
  };
}

export async function assignAwb(orderId, courierId) {
  const o = raw(orderId);
  needSynced(o);
  if (o.awb_code) return getOrderById(orderId);
  const d = await sr("POST", "/courier/assign/awb", { shipment_id: Number(o.sr_shipment_id), ...(courierId ? { courier_id: Number(courierId) } : {}) });
  const data = d?.response?.data || {};
  if (!data.awb_code) throw new ShiprocketError(`AWB not assigned: ${d?.message || d?.response?.data?.awb_assign_error || "unknown reason"}`);
  db.prepare("UPDATE orders SET awb_code = ?, tracking_number = ?, courier = ?, courier_company_id = ?, sr_status = 'AWB ASSIGNED' WHERE id = ?")
    .run(data.awb_code, data.awb_code, data.courier_name || "", String(data.courier_company_id || ""), orderId);
  addEvent(orderId, "awb_assigned", `AWB ${data.awb_code} · ${data.courier_name || "courier"}`, "shiprocket");
  if (rank(o.status) < rank("packed")) setStatus(orderId, "packed", { note: `Packed — AWB ${data.awb_code}`, source: "shiprocket" });
  return getOrderById(orderId);
}

export async function generatePickup(orderId) {
  const o = raw(orderId);
  needSynced(o);
  if (!o.awb_code) throw new ShiprocketError("Assign an AWB first.", 409);
  const d = await sr("POST", "/courier/generate/pickup", { shipment_id: [Number(o.sr_shipment_id)] });
  db.prepare("UPDATE orders SET pickup_scheduled_at = CURRENT_TIMESTAMP, sr_status = 'PICKUP SCHEDULED' WHERE id = ?").run(orderId);
  addEvent(orderId, "pickup_scheduled", d?.response?.pickup_scheduled_date ? `Pickup on ${d.response.pickup_scheduled_date}` : "Pickup requested", "shiprocket");
  return getOrderById(orderId);
}

export async function generateLabel(orderId) {
  const o = raw(orderId);
  needSynced(o);
  if (!o.awb_code) throw new ShiprocketError("Assign an AWB before generating the label.", 409);
  const d = await sr("POST", "/courier/generate/label", { shipment_id: [Number(o.sr_shipment_id)] });
  if (!d?.label_url) throw new ShiprocketError(`Label not generated: ${d?.response || d?.message || "unknown reason"}`);
  db.prepare("UPDATE orders SET label_url = ? WHERE id = ?").run(d.label_url, orderId);
  addEvent(orderId, "label_generated", "Shipping label generated", "shiprocket");
  return getOrderById(orderId);
}

export async function generateManifest(orderId) {
  const o = raw(orderId);
  needSynced(o);
  const d = await sr("POST", "/manifests/generate", { shipment_id: [Number(o.sr_shipment_id)] });
  if (d?.manifest_url) db.prepare("UPDATE orders SET manifest_url = ? WHERE id = ?").run(d.manifest_url, orderId);
  return getOrderById(orderId);
}

export async function cancelShipment(orderId) {
  const o = raw(orderId);
  if (!o?.sr_order_id) return { cancelled: false };
  await sr("POST", "/orders/cancel", { ids: [Number(o.sr_order_id)] });
  db.prepare("UPDATE orders SET sr_status = 'CANCELED' WHERE id = ?").run(orderId);
  addEvent(orderId, "shiprocket_cancelled", "Shipment cancelled in Shiprocket", "shiprocket");
  return { cancelled: true };
}

// ─── Tracking ────────────────────────────────────────────────────────
// Shiprocket status text → our order status. Only ever moves forward.
function mapStatus(text, code) {
  const t = String(text || "").toUpperCase();
  const c = Number(code);
  if (t.includes("RTO") || [9, 10, 14, 15].includes(c)) return { flag: "rto" };
  if (t === "DELIVERED" || c === 7) return { status: "delivered" };
  if (t.includes("OUT FOR DELIVERY") || c === 17) return { status: "out_for_delivery" };
  if (t.includes("UNDELIVERED") || t.includes("NDR") || c === 21) return { flag: "delivery_failed" };
  if (t.includes("CANCEL") || c === 8) return { flag: "cancelled" };
  if (t.includes("LOST") || t.includes("DAMAGED") || c === 12) return { flag: "lost" };
  if (["PICKED UP", "SHIPPED", "IN TRANSIT", "REACHED", "OUT FOR PICKUP"].some(k => t.includes(k)) || [6, 18, 38, 42].includes(c)) {
    return t.includes("OUT FOR PICKUP") ? { status: "packed" } : { status: "shipped" };
  }
  if (t.includes("PICKUP") || t.includes("AWB") || t.includes("MANIFEST")) return { status: "packed" };
  return {};
}

/** Records one tracking update (from webhook or polling). Idempotent via dedupe_key. */
export function applyTrackingUpdate({ awb, srOrderId, channelOrderId, statusText, statusCode, location, activity, eventTime, source, rawPayload }) {
  const o = (awb && db.prepare("SELECT * FROM orders WHERE awb_code = ?").get(String(awb)))
    || (srOrderId && db.prepare("SELECT * FROM orders WHERE sr_order_id = ?").get(String(srOrderId)))
    || (channelOrderId && db.prepare("SELECT * FROM orders WHERE order_number = ?").get(String(channelOrderId)));
  const dedupe = crypto.createHash("sha1").update([awb, statusCode, statusText, eventTime].join("|")).digest("hex");
  const ins = db.prepare(`INSERT OR IGNORE INTO shipment_events (order_id, awb, status, status_code, location, activity, event_time, source, dedupe_key, raw) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(o?.id || null, awb || null, statusText || null, statusCode != null ? String(statusCode) : null, location || null, activity || null, eventTime || null, source, dedupe, rawPayload ? JSON.stringify(rawPayload).slice(0, 4000) : null);
  if (!ins.changes) return { duplicate: true };
  if (!o) return { unmatched: true };

  db.prepare("UPDATE orders SET sr_status = ?, sr_status_code = ? WHERE id = ?").run(statusText || null, statusCode != null ? String(statusCode) : null, o.id);
  if (awb && !o.awb_code) db.prepare("UPDATE orders SET awb_code = ?, tracking_number = COALESCE(tracking_number, ?) WHERE id = ?").run(String(awb), String(awb), o.id);

  const m = mapStatus(statusText, statusCode);
  if (m.status && !["cancelled", "return_requested", "returned"].includes(o.status) && rank(m.status) > rank(o.status)) {
    setStatus(o.id, m.status, { note: [statusText, location].filter(Boolean).join(" · "), source: "shiprocket", notify: ["shipped", "out_for_delivery", "delivered"].includes(m.status) });
  } else if (m.flag) {
    addEvent(o.id, `courier_${m.flag}`, [statusText, location, activity].filter(Boolean).join(" · ").slice(0, 280), "shiprocket");
    if (["delivery_failed", "rto", "lost"].includes(m.flag)) notifyAdmin(`🚨 Delivery issue on ${o.order_number}`, `${statusText}${location ? ` at ${location}` : ""}. AWB ${awb || o.awb_code}.`).catch(() => {});
  }
  return { ok: true, orderId: o.id };
}

/** Pulls the latest tracking for one order (admin "Refresh tracking" + background poll). */
export async function refreshTracking(orderId) {
  const o = raw(orderId);
  if (!o?.awb_code) throw new ShiprocketError("No AWB on this order yet.", 409);
  const d = await sr("GET", `/courier/track/awb/${encodeURIComponent(o.awb_code)}`);
  const td = d?.tracking_data || Object.values(d || {})[0]?.tracking_data || {};
  const acts = [...(td.shipment_track_activities || [])].reverse(); // oldest first
  for (const a of acts) {
    applyTrackingUpdate({ awb: o.awb_code, statusText: a["sr-status-label"] || a.activity, statusCode: a["sr-status"], location: a.location, activity: a.activity, eventTime: a.date, source: "poll" });
  }
  const cur = td.shipment_track?.[0];
  if (cur?.current_status) applyTrackingUpdate({ awb: o.awb_code, statusText: cur.current_status, statusCode: td.shipment_status, eventTime: cur.updated_time || cur.delivered_date || "", source: "poll" });
  if (td.track_url) db.prepare("UPDATE orders SET tracking_url = COALESCE(tracking_url, ?) WHERE id = ?").run(td.track_url, orderId);
  return getOrderById(orderId);
}

const safeEqual = (a, b) => {
  const A = Buffer.from(String(a || "")); const B = Buffer.from(String(b || ""));
  return A.length === B.length && A.length > 0 && crypto.timingSafeEqual(A, B);
};

/** Shiprocket → Settings → API → Webhooks. Shiprocket sends your token in the x-api-key header. */
export function verifyWebhook(req) {
  return Boolean(config.shiprocket.webhookToken) && safeEqual(req.headers["x-api-key"], config.shiprocket.webhookToken);
}

export function handleWebhookPayload(p) {
  return applyTrackingUpdate({
    awb: p.awb, srOrderId: p.sr_order_id, channelOrderId: p.order_id,
    statusText: p.current_status || p.shipment_status, statusCode: p.current_status_id ?? p.shipment_status_id,
    location: p.scans?.[p.scans.length - 1]?.location || p.current_location || "",
    activity: p.scans?.[p.scans.length - 1]?.activity || "",
    eventTime: p.current_timestamp || p.scans?.[p.scans.length - 1]?.date || "",
    source: "webhook", rawPayload: p,
  });
}

// ─── Automation ──────────────────────────────────────────────────────
hooks.afterConfirm.push(async (order) => {
  if (!shiprocketEnabled() || !bool(getSettings().shiprocket_auto_sync)) return;
  try { await syncOrder(order.id); } catch (e) { console.error(`Shiprocket auto-sync ${order.orderNumber}:`, e.message); }
});

let busy = false;
export function startShiprocketJobs() {
  if (!shiprocketEnabled()) return;
  setInterval(async () => {
    if (busy) return; busy = true;
    try {
      // Retry failed syncs (max 5 attempts) — safe because syncOrder is idempotent
      if (bool(getSettings().shiprocket_auto_sync)) {
        for (const o of db.prepare("SELECT id FROM orders WHERE sr_order_id IS NULL AND sr_sync_state = 'failed' AND sr_attempts < 5 AND status NOT IN ('pending','cancelled') LIMIT 10").all()) {
          await syncOrder(o.id).catch(() => {});
        }
      }
      // Poll tracking for in-transit orders that haven't had a webhook in 6h (backup for missed webhooks)
      const open = db.prepare(`SELECT o.id FROM orders o WHERE o.awb_code IS NOT NULL AND o.status IN ('packed','shipped','out_for_delivery')
        AND NOT EXISTS (SELECT 1 FROM shipment_events e WHERE e.order_id = o.id AND e.created_at > datetime('now','-6 hours')) LIMIT 15`).all();
      for (const o of open) await refreshTracking(o.id).catch(() => {});
    } finally { busy = false; }
  }, 15 * 60 * 1000).unref();
}

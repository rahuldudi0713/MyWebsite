import crypto from "crypto";
import db from "../db.js";
import { config } from "../lib/config.js";
import { verifyWebhookSignature } from "../lib/razorpay.js";
import { confirmOrder, markPaymentFailed } from "../lib/orders.js";
import { verifyWebhook as verifyShiprocket, handleWebhookPayload } from "../lib/shiprocket.js";

// Each provider event is processed once (replays are acknowledged and ignored)
const firstTime = (provider, id) => {
  if (!id) return true;
  return db.prepare("INSERT OR IGNORE INTO webhook_events (provider, event_id) VALUES (?, ?)").run(provider, String(id).slice(0, 200)).changes === 1;
};

/**
 * Razorpay — Dashboard → Settings → Webhooks → URL: https://YOURDOMAIN/api/payments/razorpay/webhook
 * Events: payment.captured, order.paid, payment.failed, qr_code.credited
 * Mounted with express.raw() so the HMAC signature is checked against the exact bytes.
 */
export function razorpayWebhook(req, res) {
  if (!verifyWebhookSignature(req.body, req.headers["x-razorpay-signature"])) return res.status(400).json({ error: "Invalid signature" });
  let evt;
  try { evt = JSON.parse(req.body.toString("utf8")); } catch { return res.status(400).end(); }
  const eventId = req.headers["x-razorpay-event-id"] || crypto.createHash("sha1").update(req.body).digest("hex");
  if (!firstTime("razorpay", eventId)) return res.json({ ok: true, duplicate: true });
  try {
    const payment = evt.payload?.payment?.entity;
    if (evt.event === "qr_code.credited") {
      const qrId = evt.payload?.qr_code?.entity?.id;
      const o = qrId && db.prepare("SELECT id FROM orders WHERE razorpay_qr_id = ?").get(qrId);
      if (o && payment?.status === "captured") confirmOrder(o.id, { paymentId: payment.id, amountPaise: payment.amount, method: "UPI QR" });
    } else {
      const rzpOrderId = payment?.order_id || evt.payload?.order?.entity?.id;
      const o = rzpOrderId && db.prepare("SELECT id FROM orders WHERE razorpay_order_id = ?").get(rzpOrderId);
      if (o) {
        if ((evt.event === "payment.captured" || evt.event === "order.paid") && payment?.id) confirmOrder(o.id, { paymentId: payment.id, amountPaise: payment.amount, method: "Razorpay" });
        else if (evt.event === "payment.failed") markPaymentFailed(o.id, payment?.error_description);
      }
    }
  } catch (e) {
    console.error("Razorpay webhook handling error", e);
  }
  res.json({ ok: true });
}

/**
 * Shiprocket — Settings → API → Webhooks. URL: https://YOURDOMAIN/api/hooks/courier-tracking
 * (Shiprocket rejects URLs containing "shiprocket", "kartrocket", "sr", "kr".) Token → x-api-key header.
 */
export function shiprocketWebhook(req, res) {
  if (!verifyShiprocket(req)) return res.status(401).json({ error: "Unauthorized" });
  const p = req.body || {};
  // Acknowledge immediately; processing is fast and idempotent
  try { handleWebhookPayload(p); } catch (e) { console.error("Shiprocket webhook error", e.message); }
  res.status(200).json({ ok: true });
}

/** WhatsApp Cloud API webhook: GET = verification handshake, POST = delivery statuses (signed with the app secret) */
export function whatsappVerify(req, res) {
  const ok = req.query["hub.mode"] === "subscribe" && config.whatsapp.verifyToken && req.query["hub.verify_token"] === config.whatsapp.verifyToken;
  if (!ok) return res.sendStatus(403);
  res.status(200).send(String(req.query["hub.challenge"] || "").replace(/[^\w-]/g, ""));
}

export function whatsappWebhook(req, res) {
  const sig = String(req.headers["x-hub-signature-256"] || "");
  const expected = "sha256=" + crypto.createHmac("sha256", config.whatsapp.appSecret || "").update(req.body).digest("hex");
  if (!config.whatsapp.appSecret || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return res.sendStatus(401);
  let evt; try { evt = JSON.parse(req.body.toString("utf8")); } catch { return res.sendStatus(400); }
  const order = { sent: 1, delivered: 2, read: 3, failed: 4 };
  for (const e of evt.entry || []) for (const c of e.changes || []) for (const s of c.value?.statuses || []) {
    const row = db.prepare("SELECT id, status FROM whatsapp_messages WHERE wamid = ?").get(s.id);
    if (!row) continue;
    if ((order[s.status] || 0) > (order[row.status] || 0)) {
      db.prepare("UPDATE whatsapp_messages SET status = ?, error = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .run(s.status, s.errors?.[0] ? `${s.errors[0].code}: ${s.errors[0].title}`.slice(0, 300) : null, row.id);
    }
  }
  res.sendStatus(200);
}

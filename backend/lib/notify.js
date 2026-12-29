import nodemailer from "nodemailer";
import db from "../db.js";
import { config, smtpEnabled, whatsappEnabled } from "./config.js";
import { getSettings } from "./settings.js";

let transporter = null;
if (smtpEnabled()) {
  transporter = nodemailer.createTransport({
    host: config.smtp.host, port: config.smtp.port, secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
    pool: true, maxConnections: 2, rateDelta: 1000, rateLimit: 5,
  });
  transporter.verify().then(
    () => console.log("📧 Email (SMTP) is configured and working"),
    (e) => console.warn("⚠️  SMTP configured but login failed:", e.message)
  );
} else {
  console.log("📧 Email not configured (SMTP_HOST/SMTP_USER empty) — emails will be logged to console only");
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const mask = (s) => String(s || "").replace(/^(.{2}).*(@.*)$/, "$1***$2");

/** Sends ONE email. Always send to a single customer at a time — never put several customers in To/CC. */
export async function sendMail({ to, subject, html, replyTo, headers }) {
  if (!to || (Array.isArray(to) && to.length === 0)) return { ok: false, error: "no recipient" };
  if (!transporter) {
    console.log(`[email:not-sent] to=${Array.isArray(to) ? to.map(mask).join(",") : mask(to)} subject="${subject}"`);
    return { ok: false, error: "SMTP not configured" };
  }
  const s = getSettings();
  try {
    await transporter.sendMail({ from: config.smtp.from || `"${s.store_name}" <${config.smtp.user}>`, to, subject, html, replyTo, headers });
    return { ok: true };
  } catch (e) {
    console.error("Email send failed:", e.message);
    return { ok: false, error: e.message.slice(0, 200) };
  }
}

// ─── SMS (OTP only) ──────────────────────────────────────────────────
export async function sendSms(phone10, code) {
  const s = config.sms;
  const timeout = AbortSignal.timeout(15000);
  try {
    if (s.provider === "msg91") {
      // MSG91 OTP API v5 — uses your DLT-approved OTP template; we pass our own code via ##OTP##
      const u = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(s.msg91TemplateId)}&mobile=91${phone10}&otp=${code}`;
      const r = await fetch(u, { method: "POST", headers: { authkey: s.msg91AuthKey, "Content-Type": "application/json" }, body: "{}", signal: timeout });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.type === "error") throw new Error(d.message || `MSG91 ${r.status}`);
    } else if (s.provider === "fast2sms") {
      const r = await fetch("https://www.fast2sms.com/dev/bulkV2", {
        method: "POST", signal: timeout,
        headers: { authorization: s.fast2smsKey, "Content-Type": "application/json" },
        body: JSON.stringify({ route: "otp", variables_values: code, numbers: phone10 }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.return === false) throw new Error(Array.isArray(d.message) ? d.message.join(" ") : d.message || `Fast2SMS ${r.status}`);
    } else if (s.provider === "twilio") {
      const body = new URLSearchParams({ To: `+91${phone10}`, From: s.twilioFrom, Body: `${code} is your ${getSettings().store_name} verification code. Valid for 10 minutes. Do not share it with anyone.` });
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${s.twilioSid}/Messages.json`, {
        method: "POST", signal: timeout, body,
        headers: { Authorization: "Basic " + Buffer.from(`${s.twilioSid}:${s.twilioToken}`).toString("base64") },
      });
      if (!r.ok) throw new Error(`Twilio ${r.status}: ${(await r.text()).slice(0, 150)}`);
    } else {
      return { ok: false, error: "SMS not configured" };
    }
    return { ok: true };
  } catch (e) {
    console.error("SMS send failed:", e.message);
    return { ok: false, error: e.message };
  }
}

// ─── WhatsApp Business Platform (Cloud API) ──────────────────────────
/**
 * Sends an approved template message. params = array of body variable strings ({{1}}, {{2}} …).
 * Logged in whatsapp_messages; delivery status is updated by the WhatsApp webhook.
 */
export async function sendWhatsAppTemplate({ to, template, language, params = [], kind = "marketing", userId = null, orderId = null, batch = null }) {
  const phone = String(to || "").replace(/\D/g, "").slice(-10);
  const log = db.prepare("INSERT INTO whatsapp_messages (to_phone, user_id, order_id, kind, template, batch) VALUES (?, ?, ?, ?, ?, ?)")
    .run(phone, userId, orderId, kind, template, batch);
  const id = log.lastInsertRowid;
  const fail = (error) => { db.prepare("UPDATE whatsapp_messages SET status = 'failed', error = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(String(error).slice(0, 300), id); return { ok: false, error }; };
  if (!whatsappEnabled()) return fail("WhatsApp not configured");
  if (!/^[6-9]\d{9}$/.test(phone)) return fail("Invalid phone");
  const w = config.whatsapp;
  try {
    const r = await fetch(`https://graph.facebook.com/${w.apiVersion}/${w.phoneNumberId}/messages`, {
      method: "POST", signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to: `91${phone}`, type: "template",
        template: {
          name: template, language: { code: language || "en" },
          ...(params.length ? { components: [{ type: "body", parameters: params.map(t => ({ type: "text", text: String(t).slice(0, 1000) })) }] } : {}),
        },
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return fail(d?.error?.message || `WhatsApp API ${r.status}`);
    const wamid = d?.messages?.[0]?.id || null;
    db.prepare("UPDATE whatsapp_messages SET status = 'sent', wamid = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(wamid, id);
    return { ok: true, wamid };
  } catch (e) {
    return fail(e.message);
  }
}

export async function sendTelegram(text) {
  const { botToken, chatId } = config.telegram;
  if (!botToken || !chatId) return;
  try {
    const r = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
    });
    if (!r.ok) console.error("Telegram send failed:", r.status, await r.text());
  } catch (e) {
    console.error("Telegram send failed:", e.message);
  }
}

export const emailShell = (s, inner, footerExtra = "") => `
<div style="background:#f7f1f6;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#2b1d2a">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #eadbe6">
    <div style="background:#5b2a5e;padding:20px 24px;text-align:center">
      <div style="font-family:Georgia,serif;font-size:28px;color:#ffd9e8;font-style:italic">${esc(s.store_name)}</div>
    </div>
    <div style="padding:24px">${inner}</div>
    <div style="background:#faf5f9;padding:16px 24px;font-size:12px;color:#7a6878;text-align:center">
      Questions? Reply to this email or WhatsApp us at ${esc(s.store_phone)} (${esc(s.support_hours)})<br/>
      <a href="${config.siteUrl}" style="color:#b0306a">${config.siteUrl.replace(/^https?:\/\//, "")}</a>${footerExtra}
    </div>
  </div>
</div>`;

const itemsTable = (o) => `
<table style="width:100%;border-collapse:collapse;font-size:14px;margin:12px 0">
  ${o.items.map(i => `
  <tr>
    <td style="padding:8px 0;border-bottom:1px solid #f0e6ee">${esc(i.name)} <span style="color:#8a7787">× ${i.qty}</span></td>
    <td style="padding:8px 0;border-bottom:1px solid #f0e6ee;text-align:right">${inr(i.price * i.qty)}</td>
  </tr>`).join("")}
  <tr><td style="padding:6px 0;color:#7a6878">Subtotal</td><td style="text-align:right">${inr(o.subtotal)}</td></tr>
  ${o.discount ? `<tr><td style="padding:6px 0;color:#7a6878">Discount ${o.couponCode ? `(${esc(o.couponCode)})` : ""}</td><td style="text-align:right;color:#1f8a4c">− ${inr(o.discount)}</td></tr>` : ""}
  ${o.voucherDiscount ? `<tr><td style="padding:6px 0;color:#7a6878">BerryClub voucher</td><td style="text-align:right;color:#1f8a4c">− ${inr(o.voucherDiscount)}</td></tr>` : ""}
  ${o.giftWrap ? `<tr><td style="padding:6px 0;color:#7a6878">Gift packaging</td><td style="text-align:right">${o.giftFee ? inr(o.giftFee) : "FREE"}</td></tr>` : ""}
  <tr><td style="padding:6px 0;color:#7a6878">Shipping</td><td style="text-align:right">${o.shippingFee ? inr(o.shippingFee) : "FREE"}</td></tr>
  ${o.codFee ? `<tr><td style="padding:6px 0;color:#7a6878">COD charges</td><td style="text-align:right">${inr(o.codFee)}</td></tr>` : ""}
  <tr><td style="padding:10px 0;font-weight:bold;font-size:16px">Total</td><td style="text-align:right;font-weight:bold;font-size:16px">${inr(o.total)}</td></tr>
</table>`;

const addressBlock = (o) => `
<div style="background:#faf5f9;border-radius:10px;padding:12px 14px;font-size:14px;line-height:1.5">
  <b>${esc(o.customer.name)}</b><br/>
  ${esc(o.address.line1)}${o.address.line2 ? ", " + esc(o.address.line2) : ""}${o.address.landmark ? ", near " + esc(o.address.landmark) : ""}<br/>
  ${esc(o.address.city)}, ${esc(o.address.state)} – ${esc(o.address.pincode)}<br/>
  📞 ${esc(o.customer.phone)}${o.customer.email ? " · " + esc(o.customer.email) : ""}
</div>`;

const payLabel = (o) => o.paymentMethod === "cod" ? "Cash on Delivery" : o.paymentMethod === "upi_qr" ? "Paid via UPI QR" : "Paid online (Razorpay)";
const adminTo = (s) => (config.orderAlertEmails.length ? config.orderAlertEmails : [s.store_email]);
const orderLink = (o) => `${config.siteUrl}/account?tab=orders&order=${o.orderNumber}`;

export async function notifyNewOrder(order) {
  const s = getSettings();
  if (order.customer.email) {
    await sendMail({
      to: order.customer.email,
      subject: `Order confirmed — ${order.orderNumber} | ${s.store_name}`,
      html: emailShell(s, `
        <h2 style="margin:0 0 6px;color:#5b2a5e">Thank you, ${esc(order.customer.name.split(" ")[0])}! 💖</h2>
        <p style="margin:0 0 14px;color:#5d4b5b">Your order <b>${order.orderNumber}</b> is confirmed. We'll pack it with love and ship it within ${esc(s.dispatch_days)} business days.</p>
        ${itemsTable(order)}
        ${order.giftWrap && order.giftMessage ? `<p style="margin:10px 0;background:#fff7e6;padding:10px;border-radius:8px">🎁 Gift message: <i>${esc(order.giftMessage)}</i></p>` : ""}
        <p style="margin:14px 0 6px;font-weight:bold">Payment</p><p style="margin:0 0 14px">${payLabel(order)}</p>
        <p style="margin:0 0 6px;font-weight:bold">Delivering to</p>${addressBlock(order)}
        <p style="text-align:center;margin:22px 0 4px">
          <a href="${orderLink(order)}" style="background:#b0306a;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold;display:inline-block">Track your order</a>
        </p>`),
    });
  }
  await sendMail({
    to: adminTo(s),
    replyTo: order.customer.email || undefined,
    subject: `🛍️ New order ${order.orderNumber} — ${inr(order.total)} (${order.paymentMethod === "cod" ? "COD" : "PAID"})`,
    html: emailShell(s, `
      <h2 style="margin:0 0 6px;color:#5b2a5e">New order received</h2>
      <p style="margin:0 0 12px">Order <b>${order.orderNumber}</b> · ${payLabel(order)}</p>
      ${itemsTable(order)}
      ${addressBlock(order)}
      ${order.giftWrap ? `<p><b>🎁 Gift packaging</b>${order.giftMessage ? ` — message: ${esc(order.giftMessage)}` : ""}</p>` : ""}
      ${order.notes ? `<p><b>Customer note:</b> ${esc(order.notes)}</p>` : ""}
      <p style="text-align:center;margin:22px 0 4px">
        <a href="${config.siteUrl}/admin/orders/${order.id}" style="background:#5b2a5e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold;display:inline-block">Open in Admin Panel</a>
      </p>`),
  });
  await sendTelegram(
    `🛍️ <b>New order ${order.orderNumber}</b>\n` +
    `💰 ${inr(order.total)} — ${order.paymentMethod === "cod" ? "COD" : "PAID ONLINE ✅"}\n` +
    `👤 ${esc(order.customer.name)} · ${esc(order.customer.phone)}\n` +
    `📍 ${esc(order.address.city)}, ${esc(order.address.state)} ${esc(order.address.pincode)}\n\n` +
    order.items.map(i => `• ${esc(i.name)} × ${i.qty}`).join("\n") +
    (order.giftWrap ? "\n🎁 Gift packaging" : "") +
    `\n\n${config.siteUrl}/admin/orders/${order.id}`
  );
  await whatsappOrderUpdate(order, "Order confirmed");
}

const STATUS_COPY = {
  processing: ["We're preparing your order", "Your order is being prepared."],
  packed: ["Your order is packed 📦", "Your goodies are packed and waiting for pickup by our courier partner."],
  shipped: ["Your order is on its way 🚚", "Great news — your order has been shipped!"],
  out_for_delivery: ["Out for delivery today 🛵", "Your order is out for delivery and should reach you today."],
  delivered: ["Delivered 💝", "Your order has been delivered. We hope you love it! Tag us on Instagram to get featured."],
  cancelled: ["Order cancelled", "Your order has been cancelled. If you paid online, the refund will reach your original payment method in 5–7 business days."],
  returned: ["Return completed", "Your return has been processed and the refund has been initiated to your original payment method."],
};

export async function notifyStatusChange(order) {
  const copy = STATUS_COPY[order.status];
  if (!copy) return;
  const s = getSettings();
  if (order.customer.email) {
    await sendMail({
      to: order.customer.email,
      subject: `${copy[0]} — ${order.orderNumber}`,
      html: emailShell(s, `
        <h2 style="margin:0 0 6px;color:#5b2a5e">${copy[0]}</h2>
        <p style="color:#5d4b5b">Hi ${esc(order.customer.name.split(" ")[0])}, ${copy[1]}</p>
        ${["shipped", "out_for_delivery"].includes(order.status) && order.trackingNumber ? `
          <div style="background:#faf5f9;border-radius:10px;padding:12px 14px;font-size:14px">
            Courier: <b>${esc(order.courier || "—")}</b><br/>Tracking number: <b>${esc(order.trackingNumber)}</b>
            ${order.trackingUrl ? `<br/><a href="${esc(order.trackingUrl)}" style="color:#b0306a">Track with courier →</a>` : ""}
          </div>` : ""}
        <p style="text-align:center;margin:22px 0 4px">
          <a href="${orderLink(order)}" style="background:#b0306a;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold;display:inline-block">View order</a>
        </p>`),
    });
  }
  await whatsappOrderUpdate(order, copy[0].replace(/[^\p{L}\p{N} ]/gu, "").trim());
}

// Order updates on WhatsApp — only if the customer opted in at checkout and a template is configured
async function whatsappOrderUpdate(order, statusText) {
  const s = getSettings();
  if (!order.whatsappUpdates || !s.whatsapp_order_template || !whatsappEnabled()) return;
  await sendWhatsAppTemplate({
    to: order.customer.phone, template: s.whatsapp_order_template, language: s.whatsapp_template_language,
    params: [order.customer.name.split(" ")[0], order.orderNumber, statusText], kind: "order", orderId: order.id, userId: order.userId,
  });
}

export async function notifyAdmin(subject, text) {
  const s = getSettings();
  await sendMail({ to: adminTo(s), subject, html: emailShell(s, `<p style="white-space:pre-wrap">${esc(text)}</p>`) });
  await sendTelegram(`<b>${esc(subject)}</b>\n${esc(text).slice(0, 900)}`);
}

export async function notifyContact(msg) {
  const s = getSettings();
  await sendMail({
    to: adminTo(s),
    replyTo: msg.email,
    subject: `✉️ New message from ${msg.name || msg.email}`,
    html: emailShell(s, `<p><b>${esc(msg.name)}</b> (${esc(msg.email)}${msg.phone ? ", " + esc(msg.phone) : ""}) wrote:</p><p style="white-space:pre-wrap">${esc(msg.message)}</p>`),
  });
  await sendTelegram(`✉️ <b>New contact message</b>\n${esc(msg.name)} · ${esc(msg.email)}\n\n${esc(msg.message).slice(0, 800)}`);
}

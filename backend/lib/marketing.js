import db from "../db.js";
import { config } from "./config.js";
import { getSettings } from "./settings.js";
import { sendMail, sendWhatsAppTemplate, emailShell, esc } from "./notify.js";
import { unsubToken } from "../routes/store.js";
import { isHttpsUrl } from "./validate.js";

/** Customers who agreed to promotional email (verified email, opted in) + newsletter subscribers. Unsubscribed are excluded. */
export function emailAudience() {
  const users = db.prepare(`SELECT id, name, email, created_at FROM users WHERE role = 'customer' AND email IS NOT NULL AND email_verified = 1 AND marketing_email = 1`).all();
  const subs = db.prepare("SELECT email, created_at FROM newsletter WHERE unsubscribed_at IS NULL").all();
  const map = new Map();
  for (const s of subs) map.set(s.email.toLowerCase(), { email: s.email.toLowerCase(), name: "", source: "newsletter" });
  for (const u of users) map.set(u.email.toLowerCase(), { email: u.email.toLowerCase(), name: u.name, source: "account", userId: u.id });
  // Anyone who unsubscribed via a link stays out even if still marked elsewhere
  const unsub = new Set(db.prepare("SELECT email FROM newsletter WHERE unsubscribed_at IS NOT NULL").all().map(x => x.email.toLowerCase()));
  return [...map.values()].filter(x => !unsub.has(x.email));
}

export function whatsappAudience() {
  return db.prepare(`SELECT id, name, phone FROM users WHERE role = 'customer' AND phone IS NOT NULL AND phone_verified = 1 AND marketing_whatsapp = 1`).all();
}

// Admin writes plain text (no HTML) — escaped, **bold** supported, blank line = new paragraph
const textToHtml = (t) => esc(t).split(/\n{2,}/).map(p => `<p style="margin:0 0 12px;line-height:1.6;color:#4f3f4d">${p.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br/>")}</p>`).join("");

export function renderCampaign(c, { name = "", email = "preview@example.com" } = {}) {
  const s = getSettings();
  const unsub = `${config.siteUrl}/api/unsubscribe?e=${encodeURIComponent(email)}&t=${unsubToken(email)}`;
  const inner = `
    ${c.image_url && isHttpsUrl(c.image_url) ? `<img src="${esc(c.image_url)}" alt="" style="width:100%;border-radius:12px;margin:0 0 16px;display:block"/>` : ""}
    ${c.heading ? `<h2 style="margin:0 0 10px;color:#5b2a5e">${esc(c.heading)}</h2>` : ""}
    ${name ? `<p style="margin:0 0 12px;color:#4f3f4d">Hi ${esc(name.split(" ")[0])},</p>` : ""}
    ${textToHtml(c.body)}
    ${c.cta_text && c.cta_url && (isHttpsUrl(c.cta_url) || c.cta_url.startsWith("/")) ? `<p style="text-align:center;margin:22px 0 4px"><a href="${esc(c.cta_url.startsWith("/") ? config.siteUrl + c.cta_url : c.cta_url)}" style="background:#b0306a;color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:bold;display:inline-block">${esc(c.cta_text)}</a></p>` : ""}`;
  return { html: emailShell(s, inner, `<br/><br/>You're receiving this because you subscribed to ${esc(s.store_name)} offers. <a href="${unsub}" style="color:#7a6878">Unsubscribe</a>`), unsub };
}

/** Sends one email per recipient (nobody ever sees other recipients). Runs in the background; progress is stored per recipient. */
export async function runEmailCampaign(campaignId) {
  const c = db.prepare("SELECT * FROM email_campaigns WHERE id = ?").get(campaignId);
  if (!c) return;
  db.prepare("UPDATE email_campaigns SET status = 'sending' WHERE id = ?").run(c.id);
  const queue = db.prepare("SELECT * FROM email_recipients WHERE campaign_id = ? AND status = 'queued'").all(c.id);
  for (const r of queue) {
    const { html, unsub } = renderCampaign(c, { name: r.name || "", email: r.email });
    const out = await sendMail({ to: r.email, subject: c.subject, html, headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
    db.prepare("UPDATE email_recipients SET status = ?, error = ?, sent_at = CURRENT_TIMESTAMP WHERE id = ?").run(out.ok ? "sent" : "failed", out.ok ? null : out.error, r.id);
    await new Promise(res => setTimeout(res, 250));
  }
  const n = db.prepare("SELECT SUM(status='sent') sent, SUM(status='failed') failed FROM email_recipients WHERE campaign_id = ?").get(c.id);
  db.prepare("UPDATE email_campaigns SET status = 'sent', sent = ?, failed = ?, sent_at = CURRENT_TIMESTAMP WHERE id = ?").run(n.sent || 0, n.failed || 0, c.id);
}

export async function runWhatsAppBatch({ batch, template, language, params, recipients }) {
  for (const u of recipients) {
    const p = params.map(x => String(x).replace(/\{name\}/g, (u.name || "there").split(" ")[0]));
    await sendWhatsAppTemplate({ to: u.phone, template, language, params: p, kind: "marketing", userId: u.id, batch });
    await new Promise(res => setTimeout(res, 200));
  }
}

import crypto from "crypto";
import db from "../db.js";
import { config, smtpEnabled, smsEnabled } from "./config.js";
import { sendMail, sendSms, emailShell } from "./notify.js";
import { getSettings } from "./settings.js";

export class OtpError extends Error {
  constructor(message, status = 400, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;          // wrong guesses allowed per code
const RESEND_COOLDOWN_S = 30;    // between two codes to the same email/phone
const MAX_PER_HOUR = 5;          // codes per email/phone per hour
const MAX_PER_IP_HOUR = 40;      // codes requested from one IP per hour

const hash = (channel, target, purpose, code) =>
  crypto.createHmac("sha256", config.jwtSecret).update(`${channel}|${target}|${purpose}|${code}`).digest("hex");

const safeEqual = (a, b) => {
  const A = Buffer.from(a); const B = Buffer.from(b);
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

export const channelAvailable = (channel) => channel === "email" ? (smtpEnabled() || config.otpDevEcho) : (smsEnabled() || config.otpDevEcho);

/** Sends a one-time code. target must already be normalised (lower-case email / 10-digit phone). */
export async function sendOtp({ channel, target, purpose, ip }) {
  if (!channelAvailable(channel)) {
    throw new OtpError(channel === "phone" ? "Mobile OTP isn't available right now. Please use your email address." : "Email OTP isn't available right now. Please try mobile number.", 503);
  }
  const recent = db.prepare(`SELECT created_at FROM otp_codes WHERE target = ? AND channel = ? ORDER BY id DESC LIMIT 1`).get(target, channel);
  if (recent) {
    const ago = (Date.now() - new Date(recent.created_at + "Z").getTime()) / 1000;
    if (ago < RESEND_COOLDOWN_S) throw new OtpError(`Please wait ${Math.ceil(RESEND_COOLDOWN_S - ago)} seconds before requesting another code.`, 429, { retryAfter: Math.ceil(RESEND_COOLDOWN_S - ago) });
  }
  const perTarget = db.prepare(`SELECT COUNT(*) n FROM otp_codes WHERE target = ? AND channel = ? AND created_at >= datetime('now','-1 hour')`).get(target, channel).n;
  if (perTarget >= MAX_PER_HOUR) throw new OtpError("Too many codes requested. Please try again in an hour.", 429);
  if (ip) {
    const perIp = db.prepare(`SELECT COUNT(*) n FROM otp_codes WHERE ip = ? AND created_at >= datetime('now','-1 hour')`).get(ip).n;
    if (perIp >= MAX_PER_IP_HOUR * config.rateMultiplier) throw new OtpError("Too many codes requested from this network. Please try again later.", 429);
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  db.transaction(() => {
    // Only the newest code is valid
    db.prepare("UPDATE otp_codes SET consumed_at = CURRENT_TIMESTAMP WHERE target = ? AND channel = ? AND purpose = ? AND consumed_at IS NULL").run(target, channel, purpose);
    db.prepare(`INSERT INTO otp_codes (target, channel, purpose, code_hash, expires_at, ip) VALUES (?, ?, ?, ?, datetime('now', '+${CODE_TTL_MIN} minutes'), ?)`)
      .run(target, channel, purpose, hash(channel, target, purpose, code), ip || null);
  })();

  const s = getSettings();
  let delivered = false;
  if (channel === "email" && smtpEnabled()) {
    const r = await sendMail({
      to: target,
      subject: `${code} is your ${s.store_name} verification code`,
      html: emailShell(s, `
        <h2 style="margin:0 0 8px;color:#5b2a5e">Your verification code</h2>
        <p style="color:#5d4b5b;margin:0 0 16px">Use this code to continue. It expires in ${CODE_TTL_MIN} minutes.</p>
        <p style="font-size:34px;letter-spacing:10px;font-weight:bold;color:#2b1d2a;margin:0 0 16px">${code}</p>
        <p style="color:#8a7787;font-size:12px">Didn't ask for this? You can ignore this email — your account is safe. Never share this code with anyone, including people claiming to be from ${s.store_name}.</p>`),
    });
    delivered = r.ok;
  } else if (channel === "phone" && smsEnabled()) {
    const r = await sendSms(target, code);
    delivered = r.ok;
  }
  if (!delivered && !config.otpDevEcho) throw new OtpError("We couldn't send the code. Please check the details and try again.", 502);
  if (config.otpDevEcho) console.log(`[otp:dev] ${channel} ${target} → ${code}`);
  return { sent: true, expiresInMinutes: CODE_TTL_MIN, ...(config.otpDevEcho ? { devCode: code } : {}) };
}

/** Verifies and consumes a code. Throws OtpError on failure. */
export function verifyOtp({ channel, target, purpose, code }) {
  const c = String(code || "").replace(/\D/g, "");
  if (c.length !== 6) throw new OtpError("Enter the 6-digit code.");
  const row = db.prepare(`SELECT * FROM otp_codes WHERE target = ? AND channel = ? AND purpose = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1`).get(target, channel, purpose);
  if (!row || new Date(row.expires_at + "Z") < new Date()) throw new OtpError("This code has expired. Please request a new one.");
  if (row.attempts >= MAX_ATTEMPTS) {
    db.prepare("UPDATE otp_codes SET consumed_at = CURRENT_TIMESTAMP WHERE id = ?").run(row.id);
    throw new OtpError("Too many wrong attempts. Please request a new code.", 429);
  }
  if (!safeEqual(hash(channel, target, purpose, c), row.code_hash)) {
    const left = MAX_ATTEMPTS - row.attempts - 1;
    db.prepare("UPDATE otp_codes SET attempts = attempts + 1, consumed_at = CASE WHEN attempts + 1 >= ? THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id = ?").run(MAX_ATTEMPTS, row.id);
    throw new OtpError(left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.` : "Too many wrong attempts. Please request a new code.", left > 0 ? 400 : 429);
  }
  // Single use
  const r = db.prepare("UPDATE otp_codes SET consumed_at = CURRENT_TIMESTAMP WHERE id = ? AND consumed_at IS NULL").run(row.id);
  if (r.changes !== 1) throw new OtpError("This code was already used. Please request a new one.");
  return true;
}

// Housekeeping
export function purgeOldOtps() {
  db.prepare("DELETE FROM otp_codes WHERE created_at < datetime('now','-2 days')").run();
  db.prepare("DELETE FROM sessions WHERE expires_at < datetime('now','-1 day') OR (revoked_at IS NOT NULL AND revoked_at < datetime('now','-7 days'))").run();
}

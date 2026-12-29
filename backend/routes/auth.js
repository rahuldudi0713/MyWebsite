import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import db from "../db.js";
import { config } from "../lib/config.js";
import { createSession, requireAuth, revokeSession, revokeAllSessions } from "../lib/auth.js";
import { sendOtp, verifyOtp, OtpError, channelAvailable } from "../lib/otp.js";
import { mapUser, maskEmail, maskPhone } from "../lib/mappers.js";
import { clean, isEmail, normEmail, normPhone } from "../lib/validate.js";

const r = Router();
const DUMMY_HASH = bcrypt.hashSync("timing-equaliser", 10);
const limiter = (limit, mins = 15) => rateLimit({ windowMs: mins * 60 * 1000, limit: limit * config.rateMultiplier, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Please try again in a few minutes." } });
const sendLimiter = limiter(20);
const verifyLimiter = limiter(30);
const loginLimiter = limiter(15);

const handle = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e instanceof OtpError) return res.status(e.status).json({ error: e.message, ...e.extra });
    console.error(e);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  }
};

/** Parses {channel, identifier} → { channel, target } with a normalised email or 10-digit phone */
function readIdentifier(body) {
  const raw = String(body?.identifier ?? body?.value ?? "").trim();
  let channel = body?.channel === "phone" || body?.channel === "email" ? body.channel : (raw.includes("@") ? "email" : "phone");
  if (channel === "email") {
    const t = normEmail(raw);
    return isEmail(t) ? { channel, target: t } : { error: "Please enter a valid email address" };
  }
  const t = normPhone(raw);
  return t ? { channel, target: t } : { error: "Please enter a valid 10-digit mobile number" };
}

const userRow = (id) => db.prepare("SELECT * FROM users WHERE id = ?").get(id);
const findBy = (channel, target) => db.prepare(`SELECT * FROM users WHERE ${channel === "email" ? "email" : "phone"} = ?`).get(target);

// Past orders placed with a VERIFIED email/phone become visible in the account (never with an unverified one)
function linkGuestOrders(userId, channel, target) {
  if (channel === "email") db.prepare("UPDATE orders SET user_id = ? WHERE user_id IS NULL AND LOWER(email) = ?").run(userId, target);
  else db.prepare("UPDATE orders SET user_id = ? WHERE user_id IS NULL AND phone = ?").run(userId, target);
}

function markVerified(user, channel) {
  db.prepare(`UPDATE users SET ${channel === "email" ? "email_verified" : "phone_verified"} = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(user.id);
}

const authResponse = (req, user) => ({ token: createSession(user, req), user: mapUser(userRow(user.id)) });

r.get("/auth/methods", (_req, res) => res.json({ email: channelAvailable("email"), phone: channelAvailable("phone") }));

// Step 1 — send a code to an email or mobile number (works for both new and existing customers)
r.post("/auth/otp/send", sendLimiter, handle(async (req, res) => {
  const id = readIdentifier(req.body);
  if (id.error) return res.status(400).json({ error: id.error });
  const out = await sendOtp({ channel: id.channel, target: id.target, purpose: "login", ip: req.ip });
  res.json({ ...out, channel: id.channel, sentTo: id.channel === "email" ? maskEmail(id.target) : maskPhone(id.target) });
}));

// Step 2 — verify. Existing account → logged in. New → short-lived sign-up ticket to finish the profile.
r.post("/auth/otp/verify", verifyLimiter, handle(async (req, res) => {
  const id = readIdentifier(req.body);
  if (id.error) return res.status(400).json({ error: id.error });
  verifyOtp({ channel: id.channel, target: id.target, purpose: "login", code: req.body?.code });
  const u = findBy(id.channel, id.target);
  if (u) {
    markVerified(u, id.channel);
    linkGuestOrders(u.id, id.channel, id.target);
    return res.json(authResponse(req, u));
  }
  const signupToken = jwt.sign({ t: "signup", channel: id.channel, target: id.target }, config.jwtSecret, { expiresIn: "20m" });
  res.json({ needsSignup: true, signupToken, channel: id.channel, identifier: id.target });
}));

// Step 3 (new customers) — create the account with the verified email/phone
r.post("/auth/signup", verifyLimiter, handle(async (req, res) => {
  let t;
  try { t = jwt.verify(String(req.body?.signupToken || ""), config.jwtSecret); } catch { return res.status(400).json({ error: "Your verification expired. Please start again." }); }
  if (t?.t !== "signup") return res.status(400).json({ error: "Invalid sign-up request" });
  const name = clean(req.body?.name, 80);
  if (name.length < 2) return res.status(400).json({ error: "Please enter your name" });
  const password = String(req.body?.password || "");
  if (password && password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters (or leave it empty to log in with OTP)" });
  // The other contact (optional) is saved but stays UNVERIFIED until confirmed with its own OTP
  let email = null, phone = null;
  if (t.channel === "email") { email = t.target; const p = req.body?.phone ? normPhone(req.body.phone) : null; if (p && !findBy("phone", p)) phone = p; }
  else { phone = t.target; const e = req.body?.email ? normEmail(req.body.email) : null; if (e && isEmail(e) && !findBy("email", e)) email = e; }
  if (findBy(t.channel, t.target)) return res.status(409).json({ error: "An account already exists. Please log in." });
  const info = db.prepare(`INSERT INTO users (name, email, phone, password, email_verified, phone_verified, marketing_email, marketing_whatsapp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(name, email, phone, password ? bcrypt.hashSync(password, 10) : null, t.channel === "email" ? 1 : 0, t.channel === "phone" ? 1 : 0,
      req.body?.marketingEmail ? 1 : 0, req.body?.marketingWhatsapp ? 1 : 0);
  const u = userRow(info.lastInsertRowid);
  linkGuestOrders(u.id, t.channel, t.target);
  res.json(authResponse(req, u));
}));

// Password login (email or mobile + password)
r.post("/auth/login", loginLimiter, handle(async (req, res) => {
  const id = readIdentifier({ identifier: req.body?.identifier ?? req.body?.email });
  const fail = () => res.status(401).json({ error: "Incorrect login details. You can also log in with a one-time code." });
  if (id.error) return fail();
  const u = findBy(id.channel, id.target);
  // Always run bcrypt so response time doesn't reveal whether the account exists
  const ok = bcrypt.compareSync(String(req.body?.password || ""), u?.password || DUMMY_HASH);
  if (!u || !u.password || !ok) return fail();
  res.json(authResponse(req, u));
}));

r.post("/auth/logout", requireAuth, (req, res) => { revokeSession(req.sid); res.json({ ok: true }); });
r.post("/auth/logout-all", requireAuth, (req, res) => { revokeAllSessions(req.user.id); res.json({ ok: true }); });

r.get("/auth/me", requireAuth, (req, res) => res.json(mapUser(userRow(req.user.id))));

r.put("/auth/me", requireAuth, (req, res) => {
  const name = clean(req.body?.name, 80);
  if (name.length < 2) return res.status(400).json({ error: "Name is required" });
  const u = userRow(req.user.id);
  const me = req.body?.marketingEmail === undefined ? u.marketing_email : (req.body.marketingEmail ? 1 : 0);
  const mw = req.body?.marketingWhatsapp === undefined ? u.marketing_whatsapp : (req.body.marketingWhatsapp ? 1 : 0);
  db.prepare("UPDATE users SET name = ?, marketing_email = ?, marketing_whatsapp = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(name, me, mw, req.user.id);
  res.json(mapUser(userRow(req.user.id)));
});

r.put("/auth/password", requireAuth, loginLimiter, (req, res) => {
  const u = userRow(req.user.id);
  if (u.password && !bcrypt.compareSync(String(req.body?.currentPassword || ""), u.password)) return res.status(400).json({ error: "Current password is incorrect" });
  const np = String(req.body?.newPassword || "");
  if (np.length < 8) return res.status(400).json({ error: "New password must be at least 8 characters" });
  db.prepare("UPDATE users SET password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(bcrypt.hashSync(np, 10), u.id);
  revokeAllSessions(u.id, req.sid); // sign out other devices
  res.json({ success: true });
});

// Add / change email or mobile — the new value must be verified by OTP before it's saved
r.post("/auth/contact/send", requireAuth, sendLimiter, handle(async (req, res) => {
  const id = readIdentifier(req.body);
  if (id.error) return res.status(400).json({ error: id.error });
  const other = findBy(id.channel, id.target);
  if (other && other.id !== req.user.id) return res.status(409).json({ error: `This ${id.channel === "email" ? "email" : "number"} is linked to another account.` });
  const out = await sendOtp({ channel: id.channel, target: id.target, purpose: `change:${req.user.id}`, ip: req.ip });
  res.json({ ...out, channel: id.channel });
}));

r.post("/auth/contact/verify", requireAuth, verifyLimiter, handle(async (req, res) => {
  const id = readIdentifier(req.body);
  if (id.error) return res.status(400).json({ error: id.error });
  verifyOtp({ channel: id.channel, target: id.target, purpose: `change:${req.user.id}`, code: req.body?.code });
  const other = findBy(id.channel, id.target);
  if (other && other.id !== req.user.id) return res.status(409).json({ error: "This is linked to another account." });
  db.prepare(`UPDATE users SET ${id.channel === "email" ? "email = ?, email_verified = 1" : "phone = ?, phone_verified = 1"}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(id.target, req.user.id);
  linkGuestOrders(req.user.id, id.channel, id.target);
  res.json(mapUser(userRow(req.user.id)));
}));

export default r;

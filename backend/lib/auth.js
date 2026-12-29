import crypto from "crypto";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import db from "../db.js";

/**
 * Logins are server-side sessions. The browser holds a signed token that only contains the session id;
 * every request re-loads the session and the user from the database, so:
 *  - logging out really ends the session (the token stops working immediately)
 *  - a demoted admin / deleted user loses access immediately
 *  - req.user is always the authenticated account from the DB — never something the browser claims.
 */
const CUSTOMER_TTL = 30 * 24 * 3600 * 1000;
const ADMIN_TTL = 12 * 3600 * 1000;

export function createSession(user, req) {
  const sid = crypto.randomBytes(24).toString("hex");
  const ttl = user.role === "admin" ? ADMIN_TTL : CUSTOMER_TTL;
  const expires = new Date(Date.now() + ttl);
  db.prepare("INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?)")
    .run(sid, user.id, expires.toISOString().replace("T", " ").slice(0, 19), req?.ip || null, String(req?.headers?.["user-agent"] || "").slice(0, 200));
  db.prepare("UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?").run(user.id);
  return jwt.sign({ sid, uid: user.id }, config.jwtSecret, { expiresIn: Math.floor(ttl / 1000) });
}

export function revokeSession(sid) {
  db.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL").run(sid);
}
export function revokeAllSessions(userId, exceptSid = null) {
  db.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL AND id != COALESCE(?, '')").run(userId, exceptSid);
}

const readToken = (req) => {
  const h = req.headers.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
};

function resolve(req) {
  const t = readToken(req);
  if (!t) return { error: "none" };
  let payload;
  try { payload = jwt.verify(t, config.jwtSecret); } catch { return { error: "expired" }; }
  if (!payload?.sid || !payload?.uid) return { error: "expired" };
  const s = db.prepare("SELECT * FROM sessions WHERE id = ?").get(payload.sid);
  if (!s || s.revoked_at || s.user_id !== payload.uid || new Date(s.expires_at + "Z") < new Date()) return { error: "expired" };
  const u = db.prepare("SELECT id, name, email, phone, role, email_verified, phone_verified FROM users WHERE id = ?").get(s.user_id);
  if (!u) return { error: "expired" };
  // Touch the session at most every 5 minutes
  if (Date.now() - new Date(s.last_seen_at + "Z").getTime() > 5 * 60 * 1000) {
    db.prepare("UPDATE sessions SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?").run(s.id);
  }
  return { user: { ...u, email_verified: !!u.email_verified, phone_verified: !!u.phone_verified }, sid: s.id };
}

export const optionalAuth = (req, _res, next) => {
  const r = resolve(req);
  if (r.user) { req.user = r.user; req.sid = r.sid; }
  next();
};

export const requireAuth = (req, res, next) => {
  const r = resolve(req);
  if (r.error === "none") return res.status(401).json({ error: "Please log in to continue" });
  if (r.error) return res.status(401).json({ error: "Your session has expired. Please log in again." });
  req.user = r.user; req.sid = r.sid;
  next();
};

export const requireAdmin = (req, res, next) =>
  requireAuth(req, res, () => {
    if (req.user.role !== "admin") return res.status(403).json({ error: "Admin access only" });
    next();
  });

export function audit(req, action, entity, entityId, detail) {
  try {
    db.prepare("INSERT INTO admin_audit (admin_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?)")
      .run(req.user?.id || null, action, entity || null, entityId == null ? null : String(entityId), detail ? String(detail).slice(0, 500) : null);
  } catch { /* never block the request */ }
}

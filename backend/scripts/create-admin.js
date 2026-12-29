// Usage: npm run create-admin -- you@example.com "StrongPassword123" "Your Name"
// Creates a new admin, or resets the password of an existing user and makes them admin. Signs out their other sessions.
import bcrypt from "bcryptjs";
import db from "../db.js";

const [email, password, name = "Store Admin"] = process.argv.slice(2);
if (!email || !password || password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
  console.log('Usage: npm run create-admin -- you@example.com "StrongPassword123" "Your Name"   (min 10 chars, letters + numbers)');
  process.exit(1);
}
const hash = bcrypt.hashSync(password, 12);
const u = db.prepare("SELECT id FROM users WHERE email = ?").get(email.toLowerCase());
if (u) {
  db.prepare("UPDATE users SET password = ?, role = 'admin', email_verified = 1 WHERE id = ?").run(hash, u.id);
  db.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL").run(u.id);
} else {
  db.prepare("INSERT INTO users (name, email, password, role, email_verified) VALUES (?, ?, ?, 'admin', 1)").run(name, email.toLowerCase(), hash);
}
console.log(`✅ Admin ready: ${email}`);

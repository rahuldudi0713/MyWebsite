// Seeds categories, products, coupons, Our Story founder and the admin account.
// Runs automatically on first start (empty database). Run manually: `npm run seed` (only adds what's missing).
import fs from "fs";
import path from "path";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { fileURLToPath } from "url";
import db from "./db.js";
import { config } from "./lib/config.js";
import { slugify } from "./lib/mappers.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * First admin. There is NO default password any more:
 *  - ADMIN_PASSWORD from .env is used if set (min 10 chars), otherwise
 *  - a random password is generated and written ONCE to DATA_DIR/admin-initial-password.txt (delete it after logging in).
 */
export function ensureAdmin() {
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (admin) return;
  const { email, name } = config.admin;
  let password = config.admin.password;
  let generated = false;
  if (!password || password.length < 10 || password === "ChangeMe@123") {
    password = crypto.randomBytes(12).toString("base64url");
    generated = true;
  }
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email.toLowerCase());
  if (existing) db.prepare("UPDATE users SET role = 'admin', email_verified = 1 WHERE id = ?").run(existing.id);
  else db.prepare("INSERT INTO users (name, email, password, role, email_verified) VALUES (?, ?, ?, 'admin', 1)").run(name, email.toLowerCase(), bcrypt.hashSync(password, 12));
  if (generated && !existing) {
    const f = path.join(config.dataDir, "admin-initial-password.txt");
    fs.writeFileSync(f, `Admin login: ${email}\nPassword: ${password}\n\nLog in at /admin, change the password in Settings, then DELETE this file.\n`, { mode: 0o600 });
    console.log(`👑 Admin account created: ${email} — initial password saved in ${f}`);
  } else if (!existing) {
    console.log(`👑 Admin account created: ${email} (password from ADMIN_PASSWORD)`);
  }
}

export function seedCatalog({ force = false } = {}) {
  const hasProducts = db.prepare("SELECT COUNT(*) n FROM products").get().n > 0;
  if (hasProducts && !force) return false;
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, "seed-data.json"), "utf8"));
  const tx = db.transaction(() => {
    const insCat = db.prepare(`INSERT OR IGNORE INTO categories (slug, name, description, image, hover_image, sort_order, show_in_menu)
      VALUES (@slug, @name, @description, @image, @hover_image, @sort_order, @show_in_menu)`);
    for (const c of data.categories) insCat.run({ show_in_menu: 1, ...c });
    // Ratings start at zero — they are calculated from real customer reviews
    const insProd = db.prepare(`INSERT OR IGNORE INTO products (slug, name, category, price, mrp, images, description, details, includes, occasion, badge, sku, stock, tags, rating, reviews, is_best_seller, is_trending, sort_order)
      VALUES (@slug, @name, @category, @price, @mrp, @images, @description, @details, @includes, @occasion, @badge, @sku, @stock, @tags, 0, 0, @is_best_seller, @is_trending, @sort_order)`);
    // eslint-disable-next-line no-unused-vars
    for (const { rating, reviews, ...p } of data.products) insProd.run({ ...p, slug: slugify(p.name), images: JSON.stringify(p.images), includes: JSON.stringify(p.includes || []) });
    const insCoupon = db.prepare(`INSERT OR IGNORE INTO coupons (code, description, type, value, min_order, max_discount, first_order_only, is_public, per_user_limit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insCoupon.run("SUM15", "Summer sale — 15% off everything", "percent", 15, 0, 300, 0, 1, 2);
    insCoupon.run("WELCOME10", "BerryClub welcome — 10% off your first order", "percent", 10, 199, 200, 1, 1, 1);
    insCoupon.run("FLAT100", "₹100 off on orders above ₹999", "flat", 100, 999, null, 0, 1, null);
  });
  tx();
  console.log(`🌱 Seeded ${data.categories.length} categories, ${data.products.length} products and 3 coupons`);
  return true;
}

// Our Story: keep the existing founder profile (editable in Admin → Our Story)
export function seedContent() {
  if (db.prepare("SELECT COUNT(*) n FROM team_members").get().n > 0) return;
  if (db.prepare("SELECT value FROM kv WHERE key = 'team_seeded'").get()) return;
  db.prepare("INSERT INTO team_members (kind, name, role, photo, bio, sort_order) VALUES ('founder', ?, ?, ?, ?, 1)")
    .run("Rahul Dudi", "Founder & CEO", "/images/about/rahul.jpeg", "Rahul founded Berry Blush to make high-end accessory trends accessible to everyone — without the premium price tag.");
  db.prepare("INSERT INTO kv (key, value) VALUES ('team_seeded', '1')").run();
}

// Allow `node seed.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ensureAdmin();
  if (!seedCatalog()) console.log("Products already exist — nothing to seed. (Use the admin panel to add more.)");
  seedContent();
}

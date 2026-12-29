import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { config } from "./lib/config.js";

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(config.uploadsDir, { recursive: true });
fs.mkdirSync(config.privateUploadsDir, { recursive: true });

// Uses SQLite built into Node.js (22.13+) — nothing to compile, works the same on Windows, Mac and Linux.
const raw = new DatabaseSync(path.join(config.dataDir, "berryblush.db"));
raw.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");

let txDepth = 0;
const db = {
  prepare: (sql) => raw.prepare(sql),
  exec: (sql) => raw.exec(sql),
  // db.transaction(fn) returns a function that runs fn inside BEGIN/COMMIT (rolls back on error)
  transaction: (fn) => (...args) => {
    if (txDepth > 0) return fn(...args);
    raw.exec("BEGIN IMMEDIATE");
    txDepth++;
    try {
      const result = fn(...args);
      raw.exec("COMMIT");
      return result;
    } catch (e) {
      raw.exec("ROLLBACK");
      throw e;
    } finally {
      txDepth--;
    }
  },
};

// ─── Base schema (v22) ───────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password TEXT NOT NULL,
    phone TEXT,
    address TEXT,
    role TEXT NOT NULL DEFAULT 'customer',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    image TEXT,
    hover_image TEXT,
    sort_order INTEGER DEFAULT 0,
    show_in_menu INTEGER DEFAULT 1,
    is_active INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price INTEGER NOT NULL,
    mrp INTEGER NOT NULL,
    images TEXT NOT NULL DEFAULT '[]',
    description TEXT,
    details TEXT,
    includes TEXT DEFAULT '[]',
    occasion TEXT,
    badge TEXT,
    sku TEXT,
    stock INTEGER NOT NULL DEFAULT 50,
    tags TEXT DEFAULT '',
    rating REAL DEFAULT 0,
    reviews INTEGER DEFAULT 0,
    is_best_seller INTEGER DEFAULT 0,
    is_trending INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);

  CREATE TABLE IF NOT EXISTS coupons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL COLLATE NOCASE,
    description TEXT,
    type TEXT NOT NULL DEFAULT 'percent',
    value INTEGER NOT NULL,
    min_order INTEGER DEFAULT 0,
    max_discount INTEGER,
    usage_limit INTEGER,
    used_count INTEGER DEFAULT 0,
    first_order_only INTEGER DEFAULT 0,
    expires_at TEXT,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT UNIQUE,
    access_token TEXT NOT NULL,
    user_id INTEGER,
    customer_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    address_line1 TEXT NOT NULL,
    address_line2 TEXT,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    pincode TEXT NOT NULL,
    notes TEXT,
    subtotal INTEGER NOT NULL,
    discount INTEGER NOT NULL DEFAULT 0,
    coupon_code TEXT,
    shipping_fee INTEGER NOT NULL DEFAULT 0,
    cod_fee INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pending',
    razorpay_order_id TEXT,
    razorpay_payment_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    stock_applied INTEGER DEFAULT 0,
    courier TEXT,
    tracking_number TEXT,
    tracking_url TEXT,
    admin_note TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(email);

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER,
    name TEXT NOT NULL,
    image TEXT,
    price INTEGER NOT NULL,
    qty INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS order_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    note TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT,
    phone TEXT,
    message TEXT,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS newsletter (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE COLLATE NOCASE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

// ─── Versioned migrations ────────────────────────────────────────────
// Each migration runs once, in order. The DB remembers the last one in PRAGMA user_version.
const cols = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
const addColumn = (table, name, def) => { if (!cols(table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`); };

const MIGRATIONS = [
  // v1 — v23: accounts with OTP, per-user cart/wishlist/addresses, rewards, returns, Shiprocket, content & marketing
  () => {
    // 1) Rebuild users so email/password can be empty (phone-only accounts) and phone is unique.
    raw.exec("PRAGMA foreign_keys = OFF");
    db.transaction(() => {
      db.exec(`
        CREATE TABLE users_v23 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL DEFAULT '',
          email TEXT UNIQUE COLLATE NOCASE,
          phone TEXT UNIQUE,
          password TEXT,
          email_verified INTEGER NOT NULL DEFAULT 0,
          phone_verified INTEGER NOT NULL DEFAULT 0,
          role TEXT NOT NULL DEFAULT 'customer',
          marketing_email INTEGER NOT NULL DEFAULT 0,
          marketing_whatsapp INTEGER NOT NULL DEFAULT 0,
          legacy_address TEXT,
          last_login_at DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO users_v23 (id, name, email, phone, password, email_verified, role, legacy_address, created_at)
          SELECT id, name, LOWER(email),
            CASE WHEN phone IS NULL OR phone = '' OR phone IN (SELECT phone FROM users WHERE phone IS NOT NULL GROUP BY phone HAVING COUNT(*) > 1) THEN NULL ELSE phone END,
            password, CASE WHEN role = 'admin' THEN 1 ELSE 0 END, role, address, created_at
          FROM users;
        DROP TABLE users;
        ALTER TABLE users_v23 RENAME TO users;
      `);
    })();
    raw.exec("PRAGMA foreign_keys = ON");

    db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_seen_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME NOT NULL,
        revoked_at DATETIME,
        ip TEXT,
        user_agent TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS otp_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        target TEXT NOT NULL,
        channel TEXT NOT NULL,          -- email | phone
        purpose TEXT NOT NULL,          -- login | change
        code_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at DATETIME NOT NULL,
        consumed_at DATETIME,
        ip TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_otp_target ON otp_codes(target, purpose);

      CREATE TABLE IF NOT EXISTS cart_items (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        qty INTEGER NOT NULL,
        added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, product_id)
      );

      CREATE TABLE IF NOT EXISTS wishlist_items (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, product_id)
      );

      CREATE TABLE IF NOT EXISTS addresses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        house TEXT NOT NULL,
        street TEXT NOT NULL,
        landmark TEXT,
        city TEXT NOT NULL,
        state TEXT NOT NULL,
        pincode TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_addresses_user ON addresses(user_id);

      CREATE TABLE IF NOT EXISTS reward_stamps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'active',   -- active | revoked
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        revoked_at DATETIME
      );
      CREATE TABLE IF NOT EXISTS vouchers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        milestone INTEGER NOT NULL,
        type TEXT NOT NULL DEFAULT 'flat',
        value INTEGER NOT NULL,
        max_discount INTEGER,
        min_order INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',   -- active | reserved | used | revoked | expired
        expires_at TEXT NOT NULL,
        used_order_id INTEGER,
        used_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (user_id, milestone)
      );
      CREATE TABLE IF NOT EXISTS reward_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        order_id INTEGER,
        voucher_id INTEGER,
        note TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS return_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL,
        reason TEXT NOT NULL,
        comments TEXT,
        images TEXT DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'requested',  -- requested | approved | rejected | received | refunded
        admin_note TEXT,
        refund_amount INTEGER,
        refund_ref TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS shipment_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        awb TEXT,
        status TEXT,
        status_code TEXT,
        location TEXT,
        activity TEXT,
        event_time TEXT,
        source TEXT,                  -- webhook | poll | api
        dedupe_key TEXT UNIQUE,
        raw TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_ship_events_order ON shipment_events(order_id);

      CREATE TABLE IF NOT EXISTS webhook_events (
        provider TEXT NOT NULL,
        event_id TEXT NOT NULL,
        received_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (provider, event_id)
      );

      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY,
        value TEXT,
        expires_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        tagline TEXT,
        announcement TEXT,
        banner_desktop TEXT,
        banner_mobile TEXT,
        cta_text TEXT,
        cta_link TEXT,
        coupon_code TEXT,
        theme TEXT DEFAULT '{}',              -- {primary, primaryDark, accent, soft}
        featured_product_ids TEXT DEFAULT '[]',
        featured_category_slugs TEXT DEFAULT '[]',
        starts_at TEXT,
        ends_at TEXT,
        is_active INTEGER NOT NULL DEFAULT 0,
        priority INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS promo_media (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL DEFAULT 'video',   -- video | image
        title TEXT,
        tagline TEXT,
        media_url TEXT NOT NULL,
        poster_url TEXT,
        link_url TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        starts_at TEXT,
        ends_at TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS team_members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL DEFAULT 'team',    -- founder | cofounder | team
        name TEXT NOT NULL,
        role TEXT,
        photo TEXT,
        bio TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        order_id INTEGER,
        rating INTEGER NOT NULL,
        title TEXT,
        comment TEXT,
        images TEXT DEFAULT '[]',
        display_name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | rejected
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (product_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, status);

      CREATE TABLE IF NOT EXISTS email_campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject TEXT NOT NULL,
        heading TEXT,
        body TEXT NOT NULL,
        image_url TEXT,
        cta_text TEXT,
        cta_url TEXT,
        status TEXT NOT NULL DEFAULT 'draft',  -- draft | sending | sent
        total INTEGER DEFAULT 0,
        sent INTEGER DEFAULT 0,
        failed INTEGER DEFAULT 0,
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        sent_at DATETIME
      );
      CREATE TABLE IF NOT EXISTS email_recipients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        campaign_id INTEGER NOT NULL REFERENCES email_campaigns(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        name TEXT,
        status TEXT NOT NULL DEFAULT 'queued',  -- queued | sent | failed | skipped
        error TEXT,
        sent_at DATETIME,
        UNIQUE (campaign_id, email)
      );

      CREATE TABLE IF NOT EXISTS whatsapp_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        to_phone TEXT NOT NULL,
        user_id INTEGER,
        order_id INTEGER,
        kind TEXT NOT NULL DEFAULT 'marketing',  -- marketing | order
        template TEXT NOT NULL,
        wamid TEXT,
        status TEXT NOT NULL DEFAULT 'queued',   -- queued | sent | delivered | read | failed
        error TEXT,
        batch TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_wa_wamid ON whatsapp_messages(wamid);

      CREATE TABLE IF NOT EXISTS admin_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admin_id INTEGER,
        action TEXT NOT NULL,
        entity TEXT,
        entity_id TEXT,
        detail TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 2) Orders: delivery address parts, gift wrap, vouchers, UPI QR, invoices, Shiprocket, idempotency
    for (const [c, d] of [
      ["landmark", "TEXT"], ["gift_wrap", "INTEGER NOT NULL DEFAULT 0"], ["gift_message", "TEXT"], ["gift_fee", "INTEGER NOT NULL DEFAULT 0"],
      ["voucher_code", "TEXT"], ["voucher_discount", "INTEGER NOT NULL DEFAULT 0"], ["idempotency_key", "TEXT"],
      ["razorpay_qr_id", "TEXT"], ["qr_image_url", "TEXT"], ["qr_expires_at", "INTEGER"],
      ["invoice_number", "TEXT"], ["invoice_date", "TEXT"],
      ["sr_order_id", "TEXT"], ["sr_shipment_id", "TEXT"], ["awb_code", "TEXT"], ["courier_company_id", "TEXT"],
      ["label_url", "TEXT"], ["manifest_url", "TEXT"], ["sr_status", "TEXT"], ["sr_status_code", "TEXT"],
      ["sr_sync_state", "TEXT NOT NULL DEFAULT 'none'"], ["sr_error", "TEXT"], ["sr_attempts", "INTEGER NOT NULL DEFAULT 0"],
      ["sr_synced_at", "DATETIME"], ["sr_sync_started_at", "INTEGER"], ["pickup_scheduled_at", "DATETIME"], ["delivered_at", "DATETIME"],
      ["cancel_reason", "TEXT"], ["cancelled_by", "TEXT"], ["whatsapp_updates", "INTEGER NOT NULL DEFAULT 0"],
    ]) addColumn("orders", c, d);
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idem ON orders(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
      CREATE INDEX IF NOT EXISTS idx_orders_awb ON orders(awb_code);
      CREATE INDEX IF NOT EXISTS idx_orders_rzp ON orders(razorpay_order_id);
      CREATE INDEX IF NOT EXISTS idx_orders_qr ON orders(razorpay_qr_id);
    `);
    addColumn("order_items", "sku", "TEXT");
    addColumn("order_items", "hsn", "TEXT");
    addColumn("order_events", "source", "TEXT");

    // 3) Catalogue: highlight flags, HSN/weight; ratings now come from real reviews
    addColumn("products", "highlight", "INTEGER NOT NULL DEFAULT 0");
    addColumn("products", "highlight_badge", "TEXT");
    addColumn("products", "hsn", "TEXT");
    addColumn("products", "weight_grams", "INTEGER");
    addColumn("products", "legacy_rating", "REAL");
    addColumn("products", "legacy_reviews", "INTEGER");
    db.exec("UPDATE products SET legacy_rating = rating, legacy_reviews = reviews, rating = 0, reviews = 0");
    addColumn("categories", "highlight", "INTEGER NOT NULL DEFAULT 0");
    addColumn("categories", "highlight_badge", "TEXT");

    // 4) Coupons: show on product page, per-customer limits, terms
    addColumn("coupons", "is_public", "INTEGER NOT NULL DEFAULT 0");
    addColumn("coupons", "per_user_limit", "INTEGER");
    addColumn("coupons", "terms", "TEXT");

    // 5) Customer messages workflow
    addColumn("contacts", "status", "TEXT NOT NULL DEFAULT 'open'");
    addColumn("contacts", "resolved_at", "DATETIME");
    addColumn("contacts", "user_id", "INTEGER");
    addColumn("contacts", "admin_note", "TEXT");
    addColumn("newsletter", "unsubscribed_at", "DATETIME");

    // 6) Move the single saved address on old accounts into the address book
    const legacy = db.prepare("SELECT id, name, phone, legacy_address FROM users WHERE legacy_address IS NOT NULL AND legacy_address != ''").all();
    const ins = db.prepare("INSERT INTO addresses (user_id, name, phone, house, street, landmark, city, state, pincode, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)");
    for (const u of legacy) {
      try {
        const a = JSON.parse(u.legacy_address);
        if (a?.line1 && a?.city && a?.pincode) ins.run(u.id, u.name, u.phone || "", a.line1, a.line2 || a.line1, "", a.city, a.state || "", a.pincode);
      } catch { /* ignore malformed */ }
    }

    // 7) Existing order statuses map to the new lifecycle unchanged; existing orders are already linked by user_id.
  },
];

const current = db.prepare("PRAGMA user_version").get().user_version;
for (let v = current; v < MIGRATIONS.length; v++) {
  console.log(`🛠️  Applying database migration v${v + 1}…`);
  MIGRATIONS[v]();
  db.exec(`PRAGMA user_version = ${v + 1}`);
}

export default db;

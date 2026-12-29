// Webhook security & idempotency tests. Spawns its own throw-away server (port 5914, temp data dir).
// Run:  node tests/webhooks.test.mjs
import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { DatabaseSync } from "node:sqlite";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "bb-wh-"));
const PORT = 5914, BASE = `http://localhost:${PORT}/api`;
const RZP_SECRET = "whsec_test_" + crypto.randomBytes(8).toString("hex");
const SR_TOKEN = "srtok_" + crypto.randomBytes(8).toString("hex");
const results = [];
const check = (name, ok, info = "") => { results.push({ name, ok: !!ok }); console.log(`  ${ok ? "✅" : "❌"} ${name}${!ok && info ? ` — ${JSON.stringify(info).slice(0, 300)}` : ""}`); };

const srv = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "server.js"], {
  cwd: path.resolve(here, ".."),
  env: { ...process.env, NODE_ENV: "development", DATA_DIR: DATA, PORT: String(PORT), SERVE_FRONTEND: "false", RAZORPAY_KEY_ID: "rzp_test_dummy", RAZORPAY_KEY_SECRET: "dummy", RAZORPAY_WEBHOOK_SECRET: RZP_SECRET, SHIPROCKET_WEBHOOK_TOKEN: SR_TOKEN, SMTP_HOST: "", TELEGRAM_BOT_TOKEN: "" },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = ""; srv.stdout.on("data", d => (log += d)); srv.stderr.on("data", d => (log += d));
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const rzp = (body, { sig, id } = {}) => {
  const raw = JSON.stringify(body);
  return fetch(`${BASE}/payments/razorpay/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "x-razorpay-signature": sig ?? crypto.createHmac("sha256", RZP_SECRET).update(raw).digest("hex"), ...(id ? { "x-razorpay-event-id": id } : {}) }, body: raw }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
};
const sr = (body, token = SR_TOKEN) => fetch(`${BASE}/hooks/courier-tracking`, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": token }, body: JSON.stringify(body) }).then(r => r.status);

async function main() {
  for (let i = 0; i < 40 && !/running on/.test(log); i++) await wait(250);
  const db = new DatabaseSync(path.join(DATA, "berryblush.db"));
  const user = db.prepare("INSERT INTO users (name, email, email_verified) VALUES ('Webhook Tester', 'wh@example.com', 1)").run().lastInsertRowid;
  const mkOrder = (num, total, extra = {}) => {
    const id = db.prepare(`INSERT INTO orders (order_number, access_token, user_id, customer_name, email, phone, address_line1, address_line2, city, state, pincode, subtotal, discount, shipping_fee, cod_fee, total, payment_method, payment_status, status, razorpay_order_id, razorpay_qr_id, awb_code)
      VALUES (?, 'tok', ?, 'Webhook Tester', 'wh@example.com', '9876543210', 'H1', 'S1', 'Noida', 'Uttar Pradesh', '201301', ?, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?)`)
      .run(num, user, total, total, extra.method || "online", extra.paymentStatus || "pending", extra.status || "pending", extra.rzpOrder || null, extra.qr || null, extra.awb || null).lastInsertRowid;
    db.prepare("INSERT INTO order_items (order_id, product_id, name, price, qty) VALUES (?, 1, 'Test item', ?, 1)").run(id, total);
    return id;
  };
  const order = (id) => db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
  const events = (id, st) => db.prepare("SELECT COUNT(*) n FROM order_events WHERE order_id = ? AND status = ?").get(id, st).n;

  console.log("\n▶ Razorpay webhooks");
  const o1 = mkOrder("BB90001", 499, { rzpOrder: "order_T1" });
  const pay = (id, amount, orderId = "order_T1") => ({ event: "payment.captured", payload: { payment: { entity: { id, order_id: orderId, amount, status: "captured" } } } });
  check("Bad signature rejected", (await rzp(pay("pay_A", 49900), { sig: "deadbeef" })).status === 400);
  check("Order still unpaid after forged webhook", order(o1).payment_status === "pending");
  await rzp(pay("pay_X", 100), { id: "evt_mismatch" });
  check("Amount mismatch does NOT mark the order paid", order(o1).payment_status === "pending" && events(o1, "payment_mismatch") === 1);
  const ok = await rzp(pay("pay_A", 49900), { id: "evt_1" });
  check("Valid signed webhook confirms the order", ok.status === 200 && order(o1).payment_status === "paid" && order(o1).status === "confirmed");
  const replay = await rzp(pay("pay_A", 49900), { id: "evt_1" });
  check("Replayed event is ignored (idempotent)", replay.data.duplicate === true && events(o1, "confirmed") === 1);
  await rzp(pay("pay_B", 49900), { id: "evt_2" });
  check("Second payment for same order flagged as duplicate (refund needed)", events(o1, "duplicate_payment") === 1 && order(o1).razorpay_payment_id === "pay_A");
  const stock1 = db.prepare("SELECT stock FROM products WHERE id = 1").get().stock;
  await rzp(pay("pay_A", 49900), { id: "evt_3" });
  check("Stock deducted only once", db.prepare("SELECT stock FROM products WHERE id = 1").get().stock === stock1);

  const o2 = mkOrder("BB90002", 250, { method: "upi_qr", qr: "qr_T2" });
  await rzp({ event: "qr_code.credited", payload: { qr_code: { entity: { id: "qr_T2" } }, payment: { entity: { id: "pay_Q", amount: 25000, status: "captured" } } } }, { id: "evt_qr" });
  check("UPI QR credited webhook confirms the QR order", order(o2).payment_status === "paid" && order(o2).status === "confirmed");
  const o3 = mkOrder("BB90003", 250, { method: "upi_qr", qr: "qr_T3" });
  await rzp({ event: "qr_code.credited", payload: { qr_code: { entity: { id: "qr_T3" } }, payment: { entity: { id: "pay_Q3", amount: 100, status: "captured" } } } }, { id: "evt_qr3" });
  check("UPI QR with wrong amount is not accepted", order(o3).payment_status === "pending");

  console.log("\n▶ Shiprocket tracking webhooks");
  const o4 = mkOrder("BB90004", 399, { method: "cod", status: "confirmed", awb: "AWB123" });
  check("Webhook without token rejected", (await sr({ awb: "AWB123", current_status: "DELIVERED" }, "")) === 401);
  check("Webhook with wrong token rejected", (await sr({ awb: "AWB123", current_status: "DELIVERED" }, "nope")) === 401);
  check("Order unchanged after rejected webhooks", order(o4).status === "confirmed");
  await sr({ awb: "AWB123", current_status: "PICKED UP", current_status_id: 42, current_timestamp: "2026-11-10 10:00:00" });
  check("PICKED UP → order Shipped", order(o4).status === "shipped");
  await sr({ awb: "AWB123", current_status: "OUT FOR DELIVERY", current_status_id: 17, current_timestamp: "2026-11-11 09:00:00" });
  check("OUT FOR DELIVERY → order Out for delivery", order(o4).status === "out_for_delivery");
  await sr({ awb: "AWB123", current_status: "IN TRANSIT", current_status_id: 18, current_timestamp: "2026-11-10 18:00:00" });
  check("Late/out-of-order event doesn't move status backwards", order(o4).status === "out_for_delivery");
  const n1 = db.prepare("SELECT COUNT(*) n FROM shipment_events WHERE order_id = ?").get(o4).n;
  await sr({ awb: "AWB123", current_status: "OUT FOR DELIVERY", current_status_id: 17, current_timestamp: "2026-11-11 09:00:00" });
  check("Duplicate webhook stored once", db.prepare("SELECT COUNT(*) n FROM shipment_events WHERE order_id = ?").get(o4).n === n1);
  await sr({ awb: "AWB123", current_status: "DELIVERED", current_status_id: 7, current_timestamp: "2026-11-11 15:00:00" });
  check("DELIVERED → order Delivered with delivered_at", order(o4).status === "delivered" && !!order(o4).delivered_at);
  check("Delivered qualifying order earns exactly one BerryClub stamp", db.prepare("SELECT COUNT(*) n FROM reward_stamps WHERE order_id = ?").get(o4).n === 1);
  await sr({ awb: "AWB123", current_status: "DELIVERED", current_status_id: 7, current_timestamp: "2026-11-11 15:05:00" });
  check("Repeated DELIVERED doesn't add another stamp", db.prepare("SELECT COUNT(*) n FROM reward_stamps WHERE user_id = ?").get(user).n === 1);
  const unknown = await sr({ awb: "NOPE999", current_status: "DELIVERED" });
  check("Unknown AWB acknowledged (200) but changes nothing", unknown === 200);
  const o5 = mkOrder("BB90005", 399, { method: "cod", status: "shipped", awb: "AWB555" });
  await sr({ awb: "AWB555", current_status: "UNDELIVERED", current_status_id: 21, current_timestamp: "2026-11-12 10:00:00" });
  check("Failed delivery is recorded for admin (status unchanged)", order(o5).status === "shipped" && events(o5, "courier_delivery_failed") === 1);

  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} webhook checks passed`);
  srv.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(failed.length ? 1 : 0);
}
main().catch(e => { console.error(e, log.slice(-2000)); srv.kill(); process.exit(2); });

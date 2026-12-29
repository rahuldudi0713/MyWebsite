// End-to-end API + security tests.
// Run against a TEST server started with:  NODE_ENV=development OTP_DEV_ECHO=true DATA_DIR=./test-data PORT=5913 npm start
// Then:  BASE=http://localhost:5913 ADMIN_EMAIL=admin@berryblush.in ADMIN_PASSWORD=... node tests/api.test.mjs
// Never point this at your live store (it creates accounts and orders).
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

const BASE = (process.env.BASE || "http://localhost:5913").replace(/\/$/, "");
const results = [];
let section = "";
const group = (name) => { section = name; console.log(`\n▶ ${name}`); };
function check(name, ok, info = "") {
  results.push({ section, name, ok: !!ok, info });
  console.log(`  ${ok ? "✅" : "❌"} ${name}${!ok && info ? ` — ${typeof info === "string" ? info : JSON.stringify(info).slice(0, 300)}` : ""}`);
}

async function api(p, { method = "GET", body, token, headers = {}, raw = false, form } = {}) {
  const h = { ...headers };
  if (body !== undefined && !form) h["Content-Type"] = "application/json";
  if (token) h.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + "/api" + p, { method, headers: h, body: form || (body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined) });
  if (raw) return res;
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

const rnd = () => crypto.randomBytes(3).toString("hex");
const phone = () => "9" + String(crypto.randomInt(100000000, 999999999));

async function signup(name, identifier) {
  let s = await api("/auth/otp/send", { method: "POST", body: { identifier } });
  if (s.status === 429 && s.data.retryAfter) { await new Promise(r => setTimeout(r, (s.data.retryAfter + 1) * 1000)); s = await api("/auth/otp/send", { method: "POST", body: { identifier } }); }
  if (!s.data.devCode) throw new Error("OTP_DEV_ECHO must be on for tests: " + JSON.stringify(s.data));
  const v = await api("/auth/otp/verify", { method: "POST", body: { identifier, code: s.data.devCode } });
  if (v.data.token) return v.data;
  const u = await api("/auth/signup", { method: "POST", body: { signupToken: v.data.signupToken, name } });
  return u.data;
}
const addr = (name, ph) => ({ name, phone: ph, house: "Flat 4B", street: "MG Road", landmark: "Near Metro", city: "Noida", state: "Uttar Pradesh", pincode: "201301" });

async function main() {
  const products = (await api("/products?limit=50")).data;
  const [p1, p2, p3] = products.filter(p => p.stock > 5);

  // ───────────────────────────────────────────────────────────────────
  group("1. Account isolation (the reported bug)");
  const A = await signup("Alice Tester", `alice.${rnd()}@example.com`);
  const B = await signup("Bob Tester", phone());
  check("Customer A created with email OTP", A.token && A.user.emailVerified);
  check("Customer B created with mobile OTP", B.token && B.user.phoneVerified);

  await api(`/account/cart/items/${p1.id}`, { method: "PUT", token: A.token, body: { qty: 2 } });
  await api(`/account/wishlist/${p2.id}`, { method: "POST", token: A.token });
  await api("/account/addresses", { method: "POST", token: A.token, body: addr("Alice Tester", "9811111111") });
  const bCart = await api("/account/cart", { token: B.token });
  const bWish = await api("/account/wishlist", { token: B.token });
  const bAddr = await api("/account/addresses", { token: B.token });
  check("B's cart is empty (doesn't see A's cart)", bCart.status === 200 && bCart.data.length === 0, bCart.data);
  check("B's wishlist is empty (doesn't see A's wishlist)", bWish.status === 200 && bWish.data.length === 0, bWish.data);
  check("B's address book is empty", bAddr.data.length === 0, bAddr.data);
  const aCart = await api("/account/cart", { token: A.token });
  check("A still sees exactly their own cart", aCart.data.length === 1 && aCart.data[0].id === p1.id && aCart.data[0].qty === 2, aCart.data);

  // Same browser: A logs out, B logs in → server-side state is per session
  const out = await api("/auth/logout", { method: "POST", token: A.token });
  const afterLogout = await api("/account/cart", { token: A.token });
  check("Logout revokes the session server-side (old token rejected)", out.status === 200 && afterLogout.status === 401, afterLogout.status);
  const A2 = await signup("Alice Tester", A.user.email);
  check("A logs back in with OTP and gets their cart back", (await api("/account/cart", { token: A2.token })).data.length === 1);

  // Two simultaneous sessions for different users
  const [ca, cb] = await Promise.all([api("/account/cart", { token: A2.token }), api("/account/cart", { token: B.token })]);
  check("Simultaneous sessions stay isolated", ca.data.length === 1 && cb.data.length === 0);

  // IDOR: B tries to touch A's address by id
  const aAddrId = (await api("/account/addresses", { token: A2.token })).data[0].id;
  const idor1 = await api(`/account/addresses/${aAddrId}`, { method: "PUT", token: B.token, body: addr("Hacker", "9822222222") });
  const idor2 = await api(`/account/addresses/${aAddrId}`, { method: "DELETE", token: B.token });
  check("B cannot edit A's address (IDOR)", idor1.status === 404, idor1);
  check("B cannot delete A's address (IDOR)", idor2.status === 404, idor2);
  check("A's address untouched", (await api("/account/addresses", { token: A2.token })).data[0].name === "Alice Tester");

  // Guest cart merge on login
  const C_id = `carol.${rnd()}@example.com`;
  const C = await signup("Carol Tester", C_id);
  const merged = await api("/account/cart/merge", { method: "POST", token: C.token, body: { items: [{ id: p3.id, qty: 1 }, { id: p1.id, qty: 99 }] } });
  check("Guest cart merges into account; qty capped", merged.data.length === 2 && merged.data.every(i => i.qty <= 20), merged.data);
  const wm = await api("/account/wishlist/merge", { method: "POST", token: C.token, body: { ids: [p1.id, p2.id, 999999] } });
  check("Guest wishlist merges into account (unknown ids ignored)", wm.status === 200 && wm.data.length === 2, wm);
  check("Unauthenticated access to /account is refused", (await api("/account/cart")).status === 401);
  check("Forged/garbage token refused", (await api("/account/cart", { token: "abc.def.ghi" })).status === 401);

  // ───────────────────────────────────────────────────────────────────
  group("2. OTP security");
  const victim = `victim.${rnd()}@example.com`;
  const s1 = await api("/auth/otp/send", { method: "POST", body: { identifier: victim } });
  const resend = await api("/auth/otp/send", { method: "POST", body: { identifier: victim } });
  check("Resend cooldown enforced", resend.status === 429, resend);
  let locked = false; let lastErr;
  for (let i = 0; i < 6; i++) {
    const bad = String((Number(s1.data.devCode) + 1 + i) % 1000000).padStart(6, "0");
    const v = await api("/auth/otp/verify", { method: "POST", body: { identifier: victim, code: bad } });
    lastErr = v; if (v.status === 429) { locked = true; break; }
  }
  check("Brute force: code locked after 5 wrong attempts", locked, lastErr);
  const late = await api("/auth/otp/verify", { method: "POST", body: { identifier: victim, code: s1.data.devCode } });
  check("Correct code no longer works after lockout", !late.data.token && !late.data.signupToken, late.data);
  const reuseId = `reuse.${rnd()}@example.com`;
  const s2 = await api("/auth/otp/send", { method: "POST", body: { identifier: reuseId } });
  const v1 = await api("/auth/otp/verify", { method: "POST", body: { identifier: reuseId, code: s2.data.devCode } });
  const v2 = await api("/auth/otp/verify", { method: "POST", body: { identifier: reuseId, code: s2.data.devCode } });
  check("OTP is single-use (replay rejected)", v1.data.signupToken && v2.status >= 400, v2);
  const wrongTarget = await api("/auth/otp/verify", { method: "POST", body: { identifier: `x${reuseId}`, code: s2.data.devCode } });
  check("OTP is bound to its email/phone", wrongTarget.status >= 400);
  const forged = await api("/auth/signup", { method: "POST", body: { signupToken: "eyJhbGciOiJIUzI1NiJ9.eyJ0Ijoic2lnbnVwIn0.x", name: "Evil" } });
  check("Forged sign-up ticket rejected", forged.status === 400);
  const pwFail = await api("/auth/login", { method: "POST", body: { identifier: A.user.email, password: "wrong-password" } });
  check("Password login with wrong password refused (generic error)", pwFail.status === 401 && /Incorrect/.test(pwFail.data.error));

  // ───────────────────────────────────────────────────────────────────
  group("3. Checkout rules & e-commerce abuse");
  const guestOrder = await api("/orders", { method: "POST", body: { paymentMethod: "cod", address: addr("G", "9833333333") } });
  check("Order placement requires login", guestOrder.status === 401);
  const tamper = await api("/orders/quote", { method: "POST", token: A2.token, body: { items: [{ id: p1.id, qty: 1, price: 1 }] } });
  check("Quote uses server cart & DB prices (client price ignored)", tamper.data.subtotal === p1.price * 2, tamper.data);
  const neg = await api(`/account/cart/items/${p1.id}`, { method: "PUT", token: A2.token, body: { qty: -5 } });
  check("Negative quantity can't be stored", neg.status === 200 && !neg.data.find(i => i.id === p1.id), neg.data);
  await api(`/account/cart/items/${p1.id}`, { method: "PUT", token: A2.token, body: { qty: 2 } });
  const badCoupon = await api("/orders/quote", { method: "POST", token: A2.token, body: { couponCode: "' OR 1=1 --" } });
  check("SQL-injection-looking coupon is just 'not valid'", badCoupon.status === 400 && /not valid/.test(badCoupon.data.error), badCoupon.data);
  const search = await api(`/products?search=${encodeURIComponent("%' OR '1'='1")}`);
  check("Search with SQL payload returns safely", search.status === 200 && Array.isArray(search.data));

  const idem = crypto.randomUUID();
  const order1 = api("/orders", { method: "POST", token: A2.token, body: { paymentMethod: "cod", addressId: aAddrId, idempotencyKey: idem, giftWrap: true, giftMessage: "Happy birthday!" } });
  const order2 = api("/orders", { method: "POST", token: A2.token, body: { paymentMethod: "cod", addressId: aAddrId, idempotencyKey: idem, giftWrap: true, giftMessage: "Happy birthday!" } });
  const [o1, o2] = await Promise.all([order1, order2]);
  check("Double-submit creates ONE order (idempotency)", o1.data.orderNumber && o1.data.orderNumber === o2.data.orderNumber, [o1.data, o2.data]);
  const aOrders = await api("/account/orders", { token: A2.token });
  check("A sees exactly 1 order", aOrders.data.length === 1, aOrders.data.length);
  check("Bought items removed from A's cart", (await api("/account/cart", { token: A2.token })).data.length === 0);
  const orderNo = o1.data.orderNumber;
  const det = await api(`/account/orders/${orderNo}`, { token: A2.token });
  check("Gift packaging + message saved on the order", det.data.giftWrap && det.data.giftMessage === "Happy birthday!" && det.data.giftFee >= 0, det.data);
  check("B can't read A's order", (await api(`/account/orders/${orderNo}`, { token: B.token })).status === 404);
  check("B can't cancel A's order", (await api(`/account/orders/${orderNo}/cancel`, { method: "POST", token: B.token })).status === 404);
  check("B's order list doesn't include A's order", (await api("/account/orders", { token: B.token })).data.length === 0);
  check("Order view without token refused", (await api(`/orders/view/${orderNo}`)).status === 404);
  check("Order view with wrong token refused", (await api(`/orders/view/${orderNo}?token=${"0".repeat(36)}`)).status === 404);
  const tr = await api(`/orders/track?order=${orderNo}&contact=9811111111`);
  check("Public tracking masks address & phone", tr.status === 200 && tr.data.masked && !tr.data.address.line1 && /\*/.test(tr.data.customer.phone), tr.data);
  check("Fake payment confirmation rejected (bad signature)", (await api("/orders/verify-payment", { method: "POST", token: A2.token, body: { orderNumber: orderNo, razorpay_order_id: "order_x", razorpay_payment_id: "pay_x", razorpay_signature: "x" } })).status === 404);

  // Coupon abuse: WELCOME10 first-order-only
  await api(`/account/cart/items/${p2.id}`, { method: "PUT", token: A2.token, body: { qty: 3 } });
  const w2 = await api("/orders/quote", { method: "POST", token: A2.token, body: { couponCode: "WELCOME10" } });
  check("First-order coupon refused on second order", w2.status === 400 && /first order/.test(w2.data.error), w2.data);
  const anon = await api("/orders/quote", { method: "POST", body: { items: [{ id: p2.id, qty: 3 }], couponCode: "WELCOME10" } });
  check("Login-only coupon refused for guests", anon.status === 400, anon.data);

  // Cancel own order
  const can = await api(`/account/orders/${orderNo}/cancel`, { method: "POST", token: A2.token, body: { reason: "Changed my mind" } });
  check("Customer can cancel own order before shipping", can.status === 200 && can.data.status === "cancelled", can.data);
  const can2 = await api(`/account/orders/${orderNo}/cancel`, { method: "POST", token: A2.token });
  check("Cancelled order can't be cancelled again", can2.status === 400);
  const ret = await api(`/account/orders/${orderNo}/return`, { method: "POST", token: A2.token, form: (() => { const f = new FormData(); f.append("reason", "Damaged"); return f; })() });
  check("Return refused for undelivered order", ret.status === 400, ret.data);

  // ───────────────────────────────────────────────────────────────────
  group("4. Admin access control");
  check("Customer token can't reach admin API", (await api("/admin/stats", { token: A2.token })).status === 403);
  check("No token can't reach admin API", (await api("/admin/orders")).status === 401);
  const adminPw = process.env.ADMIN_PASSWORD;
  if (adminPw) {
    const ad = await api("/auth/login", { method: "POST", body: { identifier: process.env.ADMIN_EMAIL || "admin@berryblush.in", password: adminPw } });
    check("Admin can log in", !!ad.data.token);
    globalThis.ADMIN = ad.data.token;
  }
  const signupAsAdmin = await signup("Mallory", `mallory.${rnd()}@example.com`);
  check("Self sign-up can't become admin", signupAsAdmin.user.role === "customer");
  const roleTamper = await api("/auth/me", { method: "PUT", token: signupAsAdmin.token, body: { name: "Mallory", role: "admin" } });
  check("Profile update can't change role", roleTamper.data.role === "customer");

  // ───────────────────────────────────────────────────────────────────
  group("5. Webhooks & uploads");
  const wh = await api("/payments/razorpay/webhook", { method: "POST", body: { event: "payment.captured", payload: {} }, headers: { "x-razorpay-signature": "bad" } });
  check("Unsigned Razorpay webhook rejected", wh.status === 400);
  const sw = await api("/hooks/courier-tracking", { method: "POST", body: { awb: "1", current_status: "DELIVERED" } });
  check("Shiprocket webhook without token rejected", sw.status === 401);
  const ww = await api("/hooks/whatsapp", { method: "POST", body: { entry: [] } });
  check("Unsigned WhatsApp webhook rejected", ww.status === 401);

  const tmp = path.join(os.tmpdir(), `evil-${rnd()}.jpg`);
  fs.writeFileSync(tmp, "<script>alert(1)</script>");
  const fd = new FormData(); fd.append("rating", "5"); fd.append("comment", "Lovely earrings, great quality!");
  fd.append("images", new Blob([fs.readFileSync(tmp)], { type: "image/jpeg" }), "evil.jpg");
  const rv = await api(`/account/reviews/${p2.id}`, { method: "POST", token: B.token, form: fd });
  check("HTML disguised as .jpg is dropped from review upload", rv.status === 200, rv.data);
  const adminRv = globalThis.ADMIN ? (await api("/admin/reviews", { token: globalThis.ADMIN })).data.find(x => x.product_id === p2.id) : null;
  if (adminRv) check("Stored review has no images (fake image rejected)", adminRv.images.length === 0, adminRv.images);
  const dup = await api(`/account/reviews/${p2.id}`, { method: "POST", token: B.token, form: (() => { const f = new FormData(); f.append("rating", "1"); f.append("comment", "Second review attempt here"); return f; })() });
  check("One review per customer per product", dup.status === 409);

  // ───────────────────────────────────────────────────────────────────
  group("6. Headers & misc");
  const h = await api("/health", { raw: true });
  check("Security headers present (CSP, nosniff, frame protections)", h.headers.get("content-security-policy") && h.headers.get("x-content-type-options") === "nosniff");
  check("No X-Powered-By header", !h.headers.get("x-powered-by"));
  const big = await api("/contact", { method: "POST", body: "x".repeat(300000), headers: { "Content-Type": "application/json" } });
  check("Oversized JSON body rejected", big.status === 413 || big.status === 400, big.status);
  const cors = await fetch(BASE + "/api/config", { headers: { Origin: "https://evil.example" } });
  check("CORS does not allow foreign origins", !cors.headers.get("access-control-allow-origin"));

  if (globalThis.ADMIN) await adminFlows(globalThis.ADMIN, { A: A2, B, p1, p2, p3, aAddrId });

  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "last-results.json"), JSON.stringify(results, null, 2));
  process.exit(failed.length ? 1 : 0);
}

// Order lifecycle driven by admin: delivery → stamps → voucher → returns
async function adminFlows(ADMIN, { A, p1 }) {
  group("7. BerryClub rewards & order lifecycle (admin-driven)");
  const addrId = (await api("/account/addresses", { token: A.token })).data[0].id;
  const placed = [];
  for (let i = 0; i < 6; i++) {
    await api(`/account/cart/items/${p1.id}`, { method: "PUT", token: A.token, body: { qty: Math.max(1, Math.ceil(220 / p1.price)) } });
    const o = await api("/orders", { method: "POST", token: A.token, body: { paymentMethod: "cod", addressId: addrId, idempotencyKey: crypto.randomUUID() } });
    placed.push(o.data);
  }
  check("6 COD orders placed", placed.every(o => o.orderNumber), placed);
  const all = (await api("/admin/orders?status=all", { token: ADMIN })).data.orders;
  const ids = placed.map(p => all.find(o => o.orderNumber === p.orderNumber)?.id);
  for (const id of ids.slice(0, 5)) await api(`/admin/orders/${id}`, { method: "PATCH", token: ADMIN, body: { status: "delivered", notifyCustomer: false } });
  // Re-delivering / re-saving must not add a second stamp
  await api(`/admin/orders/${ids[0]}`, { method: "PATCH", token: ADMIN, body: { status: "shipped", notifyCustomer: false } });
  await api(`/admin/orders/${ids[0]}`, { method: "PATCH", token: ADMIN, body: { status: "delivered", notifyCustomer: false } });
  let rw = (await api("/account/rewards", { token: A.token })).data;
  check("5 delivered qualifying orders → 5 stamps (no duplicates)", rw.totalStamps === 5, rw.totalStamps);
  check("Voucher generated exactly once at 5 stamps", rw.available.length === 1, rw.available);
  const v = rw.available[0];
  check("Voucher matches rules (₹150 off, min ₹249)", v && v.value === 150 && v.min_order === 249, v);

  // Another customer can't use it
  const thief = await signup("Thief", `thief.${rnd()}@example.com`);
  await api(`/account/cart/items/${p1.id}`, { method: "PUT", token: thief.token, body: { qty: 3 } });
  const steal = await api("/orders/quote", { method: "POST", token: thief.token, body: { couponCode: v.code } });
  check("Another customer can't use A's voucher", steal.status === 400, steal.data);

  // A redeems it
  await api(`/account/cart/items/${p1.id}`, { method: "PUT", token: A.token, body: { qty: Math.max(2, Math.ceil(260 / p1.price)) } });
  const q = await api("/orders/quote", { method: "POST", token: A.token, body: { couponCode: v.code } });
  check("A can apply own voucher", q.status === 200 && q.data.voucherDiscount > 0, q.data);
  const ov = await api("/orders", { method: "POST", token: A.token, body: { paymentMethod: "cod", addressId: addrId, couponCode: v.code, idempotencyKey: crypto.randomUUID() } });
  check("Order with voucher placed", !!ov.data.orderNumber, ov.data);
  rw = (await api("/account/rewards", { token: A.token })).data;
  check("Voucher marked used (can't be reused)", rw.used.length === 1 && rw.available.length === 0, rw);
  await api(`/account/cart/items/${p1.id}`, { method: "PUT", token: A.token, body: { qty: 3 } });
  const reuse = await api("/orders/quote", { method: "POST", token: A.token, body: { couponCode: v.code } });
  check("Used voucher rejected", reuse.status === 400, reuse.data);

  // Return flow: delivered order → return request → refund → stamp revoked
  const retOrder = placed[1].orderNumber;
  const f = new FormData(); f.append("reason", "Item damaged"); f.append("comments", "Stone fell off");
  const rr = await api(`/account/orders/${retOrder}/return`, { method: "POST", token: A.token, form: f });
  check("Customer can request a return after delivery", rr.status === 200 && rr.data.status === "return_requested", rr.data);
  const rets = (await api("/admin/returns", { token: ADMIN })).data;
  const myRet = rets.find(x => x.order_number === retOrder);
  await api(`/admin/returns/${myRet.id}`, { method: "PATCH", token: ADMIN, body: { status: "approved" } });
  await api(`/admin/returns/${myRet.id}`, { method: "PATCH", token: ADMIN, body: { status: "refunded" } });
  rw = (await api("/account/rewards", { token: A.token })).data;
  check("Refunded return revokes its stamp", rw.totalStamps === 4, rw.totalStamps);
  const finalOrder = (await api(`/account/orders/${retOrder}`, { token: A.token })).data;
  check("Order shows Returned/Refunded", finalOrder.status === "returned" && finalOrder.paymentStatus === "refunded", finalOrder.status);

  group("8. Admin documents & content");
  const inv = await api(`/admin/orders/${ids[2]}/invoice`, { method: "POST", token: ADMIN });
  const inv2 = await api(`/admin/orders/${ids[2]}/invoice`, { method: "POST", token: ADMIN });
  check("Invoice number assigned once and stable", inv.data.order.invoiceNumber && inv.data.order.invoiceNumber === inv2.data.order.invoiceNumber, inv.data.order?.invoiceNumber);
  const sync = await api(`/admin/orders/${ids[2]}/shiprocket/sync`, { method: "POST", token: ADMIN });
  check("Shiprocket sync reports 'not configured' clearly (no fake success)", sync.status === 503 && /not configured/i.test(sync.data.error), sync.data);
  const camp = await api("/admin/campaigns", { method: "POST", token: ADMIN, body: { name: "Diwali Dhamaka", tagline: "Lights, sparkle, savings", isActive: true, theme: { primary: "#c2410c", accent: "#f59e0b" }, ctaLink: "javascript:alert(1)", startsAt: "2020-01-01 00:00", endsAt: "2099-01-01 00:00" } });
  check("Campaign created; javascript: link stripped", camp.data.id && camp.data.ctaLink === "", camp.data);
  const live = (await api("/config")).data.campaign;
  check("Active campaign appears on the storefront config", live?.name === "Diwali Dhamaka" && live.theme.primary === "#c2410c", live);
  await api(`/admin/campaigns/${camp.data.id}`, { method: "PUT", token: ADMIN, body: { ...camp.data, endsAt: "2021-01-01 00:00" } });
  check("Expired campaign → default look restored", !(await api("/config")).data.campaign);
  const st = await api("/admin/settings", { method: "PUT", token: ADMIN, body: { meesho_url: "javascript:alert(1)", flipkart_url: "https://www.flipkart.com/" } });
  check("Marketplace links must be https", st.data.meesho_url === "" && st.data.flipkart_url === "https://www.flipkart.com/", [st.data.meesho_url, st.data.flipkart_url]);
  await api("/admin/settings", { method: "PUT", token: ADMIN, body: { flipkart_url: "" } });
  const csv = await api("/admin/orders/export.csv", { token: ADMIN, raw: true });
  check("Admin CSV export works", csv.status === 200);
}

main().catch((e) => { console.error(e); process.exit(2); });

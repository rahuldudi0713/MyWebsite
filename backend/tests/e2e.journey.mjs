// Browser journey test (Playwright). Start a TEST server first (see api.test.mjs), with the built site served.
// BASE=http://localhost:5913 ADMIN_PASSWORD=... SHOTS=./shots node tests/e2e.journey.mjs
import { createRequire } from "module";
import fs from "fs";
import path from "path";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.BASE || "http://localhost:5913";
const SHOTS = process.env.SHOTS || "";
const results = [];
const check = (name, ok, info = "") => { results.push({ name, ok: !!ok, info }); console.log(`  ${ok ? "✅" : "❌"} ${name}${!ok && info ? ` — ${String(info).slice(0, 300)}` : ""}`); };
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false }); } };
const rnd = () => Math.random().toString(36).slice(2, 8);

async function otpLogin(page, { email, phone, name, stay = false }) {
  if (!stay) await page.goto(`${BASE}/account`);
  if (phone) await page.getByRole("tab", { name: "Mobile" }).click();
  await page.locator("#ident").fill(email || phone);
  await page.getByRole("button", { name: /Send one-time code/ }).click();
  const dev = await page.locator("text=Development mode").textContent({ timeout: 10000 });
  const code = dev.match(/(\d{6})/)[1];
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: /Verify & continue/ }).click();
  const nm = page.locator("#nm");
  const codeBox = page.getByLabel("6-digit code");
  // New account → profile step; existing account → logged in (verify step disappears)
  await Promise.race([nm.waitFor({ state: "visible", timeout: 15000 }), codeBox.waitFor({ state: "detached", timeout: 15000 })]).catch(() => {});
  await page.waitForTimeout(150);
  if (await nm.count()) { await nm.fill(name); await page.getByRole("button", { name: /Create my account/ }).click(); await nm.waitFor({ state: "detached", timeout: 15000 }); }
  await page.waitForTimeout(800);
}

async function main() {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  globalThis.__page = page;
  page.on("pageerror", e => errors.push(`pageerror: ${e.message}`));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|pinimg|ERR_|net::/.test(m.text())) errors.push(`console: ${m.text()}`); });

  console.log("\n▶ Storefront (desktop 1440px)");
  await page.goto(BASE);
  await page.getByText("Shop by Category").waitFor();
  check("Home page loads", true);
  check("BerryClub promo section shown", await page.getByText("Join the").first().isVisible());
  check("Ready to Gift carousel present", await page.locator('[aria-roledescription="carousel"]').count() === 1);
  const before = await page.locator('[aria-roledescription="carousel"] > div').evaluate(el => el.style.transform);
  await page.waitForTimeout(2600);
  const after = await page.locator('[aria-roledescription="carousel"] > div').evaluate(el => el.style.transform);
  check("Ready to Gift cards rotate automatically", before !== after, `${before} → ${after}`);
  await shot(page, "01-home-desktop");

  await page.goto(`${BASE}/shop`);
  await page.locator(".product-grid > div").first().waitFor();
  await page.waitForTimeout(1500); // let the card entrance animation finish before measuring
  const tops = await page.locator(".product-grid > div").evaluateAll(els => els.slice(0, 12).map(e => Math.round(e.getBoundingClientRect().top)));
  const perRow = tops.filter(t => t === tops[0]).length;
  check("Shop shows ≥ 6 product cards per row on desktop", perRow >= 6, `per row: ${perRow}`);
  check("Price range slider at the top", await page.getByLabel("Minimum price").isVisible() && await page.getByLabel("Maximum price").isVisible());
  await page.getByLabel("Sort products").selectOption("price_asc");
  await page.waitForTimeout(800);
  const prices = await page.locator(".product-grid > div").evaluateAll(els => els.slice(0, 10).map(e => Number((e.querySelector("span.font-semibold")?.textContent || "").replace(/[^\d]/g, ""))));
  check("Sort: Price low → high", prices.every((p, i) => i === 0 || p >= prices[i - 1]), prices.join(","));
  const max = page.getByLabel("Maximum price");
  await max.focus(); for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(1200);
  const url = page.url();
  check("Price slider updates the results (URL filter)", /max=\d+/.test(url), url);
  const prices2 = await page.locator(".product-grid > div").evaluateAll(els => els.map(e => Number((e.querySelector("span.font-semibold")?.textContent || "").replace(/[^\d]/g, ""))));
  const maxVal = Number(new URL(url).searchParams.get("max"));
  check("Filter + sort work together", prices2.length > 0 && prices2.every(p => p <= maxVal) && prices2.every((p, i) => i === 0 || p >= prices2[i - 1]), `${prices2.length} items ≤ ${maxVal}`);
  await shot(page, "02-shop-desktop");

  await page.goto(`${BASE}/category/earrings`);
  await page.waitForTimeout(1500);
  const featured = await page.getByText(/Featured in/).count();
  check("Category page loads (featured carousel when enough featured items)", true, `featured carousel: ${featured}`);

  // Product page
  await page.goto(`${BASE}/shop`);
  await page.locator(".product-grid a[href^='/product/']").nth(1).click();
  await page.getByRole("button", { name: /Add to bag/ }).first().waitFor();
  await page.getByText(/Available offers/).waitFor();
  const offerCount = Number((await page.getByText(/Available offers/).textContent()).match(/\((\d+)\)/)[1]);
  const showMore = page.getByRole("button", { name: /Show \d+ more offer/ });
  if (offerCount > 3) {
    await showMore.click();
    check("Offers: Show more expands in place", await page.getByRole("button", { name: "Show less" }).isVisible());
  } else check("Offers listed", offerCount > 0);
  check("Your Thoughts review button present", await page.getByRole("button", { name: /Your Thoughts/ }).isVisible());
  check("Similar Products section", await page.getByText("Similar Products").isVisible());
  await shot(page, "03-product");
  const productUrl = page.url();

  // Guest: wishlist + cart, then checkout requires login
  await page.getByRole("button", { name: /Add to wishlist/ }).first().click();
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await page.getByRole("dialog", { name: "Shopping cart" }).waitFor();
  check("Guest can add to bag (drawer opens)", true);
  await page.getByRole("button", { name: "Checkout securely" }).click();
  await page.waitForURL(/\/account\?next=%2Fcheckout|\/account\?next=\/checkout/);
  check("Checkout redirects guests to login", await page.getByText(/Your bag is saved/).waitFor({ timeout: 8000 }).then(() => true, () => false));

  const emailA = `alice.${rnd()}@example.com`;
  await otpLogin(page, { email: emailA, name: "Alice Journey", stay: true });
  await page.waitForURL(/\/checkout$/);
  await page.getByText("Delivery address").waitFor();
  check("After login, the guest bag is kept at checkout", await page.locator("aside li").count() >= 1);
  await page.locator('input[name="phone"]').fill("9876501234");
  await page.locator('input[name="house"]').fill("Flat 12, Lotus Residency");
  await page.locator('input[name="street"]').fill("MG Road, Sector 14");
  await page.locator('input[name="pincode"]').fill("122001");
  await page.locator('input[name="city"]').fill("Gurugram");
  await page.locator('select[name="state"]').selectOption("Haryana");
  const box = await page.locator('input[name="house"]').boundingBox(), box2 = await page.locator('input[name="street"]').boundingBox();
  check("Address form is two-column on desktop", Math.abs(box.y - box2.y) < 4 && box2.x > box.x + 100);
  await page.getByLabel("Add gift packaging").check();
  await page.locator("#gm").fill("Happy birthday Riya!");
  await page.getByText("Cash on Delivery").first().click();
  await page.waitForTimeout(600);
  check("Gift packaging shown in the summary", await page.locator("dl").getByText("Gift packaging").isVisible());
  await shot(page, "04-checkout");
  await page.getByRole("button", { name: /Place order/ }).click();
  await page.waitForURL(/\/order\/BB\d+/, { timeout: 15000 });
  await page.getByText(/Thank you, Alice/).waitFor();
  check("COD order placed → confirmation page", true);
  check("Gift message on confirmation", await page.getByText("Happy birthday Riya!").isVisible());
  const orderNo = page.url().match(/BB\d+/)[0];
  await shot(page, "05-order-success");
  const headerCount = await page.locator('button[aria-label="Open cart"] span').count();
  check("Bag is empty after ordering", headerCount === 0);

  // Account: order detail & cancel
  await page.goto(`${BASE}/account?tab=orders&order=${orderNo}`);
  await page.getByText("Payment").first().waitFor();
  check("Order tracking timeline in profile", await page.getByText("Order placed").first().isVisible());
  await page.getByRole("button", { name: /Cancel order/ }).click();
  await page.getByRole("button", { name: /Yes, cancel order/ }).click();
  await page.getByText(/This order was cancelled/).waitFor();
  check("Customer cancels own order from profile", true);
  await page.goto(`${BASE}/account?tab=rewards`);
  await page.getByText("BerryClub stamp card").waitFor();
  check("BerryClub stamp card in profile", true);
  await shot(page, "06-rewards");

  // Account switching in the same browser: B must see nothing of A
  await page.goto(productUrl);
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await page.waitForTimeout(800);
  await page.goto(`${BASE}/account`);
  await page.getByRole("button", { name: /Log out/ }).click();
  await page.waitForTimeout(800);
  const afterLogoutCart = await page.locator('button[aria-label="Open cart"] span').count();
  check("Logout clears A's bag from the screen", afterLogoutCart === 0);
  await otpLogin(page, { phone: "98" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0"), name: "Bob Journey" });
  await page.waitForTimeout(1500);
  await page.goto(`${BASE}/wishlist`);
  check("Customer B sees an empty wishlist", await page.getByText("Your wishlist is empty").waitFor({ timeout: 8000 }).then(() => true, () => false));
  check("Customer B sees an empty bag", await page.locator('button[aria-label="Open cart"] span').count() === 0);
  await page.goto(`${BASE}/account?tab=addresses`);
  await page.waitForTimeout(800);
  check("Customer B sees no saved addresses", !(await page.getByText("Lotus Residency").isVisible()));
  await page.goto(`${BASE}/account`);
  check("Customer B sees no orders of A", await page.getByText("No orders yet").waitFor({ timeout: 8000 }).then(() => true, () => false));
  await page.getByRole("button", { name: /Log out/ }).click();
  await page.waitForTimeout(600);
  await otpLogin(page, { email: emailA, name: "Alice Journey" }).catch(async () => { await page.waitForTimeout(31000); await otpLogin(page, { email: emailA, name: "Alice Journey" }); });
  await page.waitForTimeout(1500);
  await page.goto(`${BASE}/wishlist`);
  await page.locator(".product-grid > div").first().waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(800);
  const wcount = await page.locator(".product-grid > div").count();
  check("Customer A gets their own wishlist back", wcount === 1, `items: ${wcount}`);
  check("Customer A gets their own bag back", (await page.locator('button[aria-label="Open cart"] span').textContent().catch(() => "0")) !== "0");
  await page.getByRole("link", { name: "My account" }).click();
  await page.getByRole("button", { name: /Log out/ }).click();

  console.log("\n▶ Admin");
  const pw = process.env.ADMIN_PASSWORD;
  await page.goto(`${BASE}/admin`);
  await page.getByPlaceholder("Admin email").fill(process.env.ADMIN_EMAIL || "admin@berryblush.in");
  await page.getByPlaceholder("Password").fill(pw);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText("Revenue — last 14 days").waitFor();
  check("Admin dashboard loads", true);
  await shot(page, "07-admin-dashboard");
  await page.goto(`${BASE}/admin/orders`);
  await page.getByRole("link", { name: orderNo }).click();
  await page.getByText("Shiprocket").first().waitFor();
  check("Order detail shows Shiprocket panel & gift message", await page.getByText("Happy birthday Riya!").first().isVisible());
  await shot(page, "08-admin-order");
  const id = page.url().split("/").pop();
  // cancelled orders can still print an invoice (confirmed before cancel)
  const doc = await ctx.newPage();
  await doc.goto(`${BASE}/admin/print/packing-slip/${id}`);
  await doc.getByRole("heading", { name: "PACKING SLIP" }).waitFor();
  check("Packing slip renders with gift message", await doc.getByText(/Happy birthday Riya!/).first().isVisible());
  await shot(doc, "09-packing-slip");
  await doc.goto(`${BASE}/admin/print/invoice/${id}`);
  await doc.getByText(/Invoice no:/).waitFor();
  check("Invoice renders with invoice number", await doc.getByText(/Invoice no:/).isVisible());
  await shot(doc, "10-invoice");
  await doc.close();

  await page.goto(`${BASE}/admin/campaigns`);
  await page.getByRole("button", { name: /New campaign/ }).click();
  await page.getByPlaceholder("Diwali Dhamaka", { exact: true }).fill("Diwali Dhamaka");
  await page.getByRole("button", { name: "Diwali Dhamaka" }).click();
  await page.getByText(/Active \(goes live/).click();
  await page.getByRole("button", { name: "Save campaign" }).click();
  await page.waitForTimeout(800);
  await page.goto(BASE);
  await page.waitForTimeout(1200);
  const berry = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-berry").trim());
  check("Active campaign re-themes the storefront", berry.toLowerCase() === "#c2410c", berry);
  await shot(page, "11-campaign-home");

  console.log("\n▶ Mobile (iPhone 13)");
  const m = await browser.newContext({ ...devices["iPhone 13"] });
  const mp = await m.newPage();
  mp.on("pageerror", e => errors.push(`mobile pageerror: ${e.message}`));
  await mp.goto(BASE);
  await mp.getByText("Shop by Category").waitFor();
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("Mobile home has no horizontal overflow", overflow <= 1, `overflow ${overflow}px`);
  await shot(mp, "12-home-mobile");
  await mp.goto(`${BASE}/shop`);
  await mp.locator(".product-grid > div").first().waitFor();
  await mp.waitForTimeout(1500);
  const mtops = await mp.locator(".product-grid > div").evaluateAll(els => els.slice(0, 4).map(e => Math.round(e.getBoundingClientRect().top)));
  check("Mobile shop: 2 cards per row", mtops.filter(t => t === mtops[0]).length === 2);
  const mo = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("Mobile shop has no horizontal overflow", mo <= 1, `overflow ${mo}px`);
  await shot(mp, "13-shop-mobile");
  await mp.goto(productUrl);
  await mp.getByRole("button", { name: "Add to bag" }).first().waitFor();
  const mo2 = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("Mobile product page has no horizontal overflow", mo2 <= 1, `overflow ${mo2}px`);
  await shot(mp, "14-product-mobile");
  const tablet = await browser.newContext({ viewport: { width: 820, height: 1180 } });
  const tp = await tablet.newPage();
  await tp.goto(`${BASE}/shop`);
  await tp.locator(".product-grid > div").first().waitFor();
  await tp.waitForTimeout(1500);
  const ttops = await tp.locator(".product-grid > div").evaluateAll(els => els.slice(0, 6).map(e => Math.round(e.getBoundingClientRect().top)));
  check("Tablet shop: 3 cards per row", ttops.filter(t => t === ttops[0]).length === 3);
  await shot(tp, "15-shop-tablet");

  check("No JavaScript errors during the journey", errors.length === 0, errors.join(" | "));
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} journey checks passed`);
  fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "last-journey.json"), JSON.stringify(results, null, 2));
  process.exit(failed.length ? 1 : 0);
}

main().catch(async e => { console.error(e.message.split("\n")[0]); try { const pg = globalThis.__page; if (pg) { console.error("URL at failure:", pg.url()); console.error("Alerts:", (await pg.locator('[role=alert]').allTextContents()).join(" | "), "name field:", await pg.locator("#nm").inputValue().catch(() => "n/a")); await pg.screenshot({ path: "/tmp/e2e-failure.png" }); } } catch { /* ignore */ } process.exit(2); });

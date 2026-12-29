# Berry Blush v23 — Implementation, Testing & Security Report

Date: 10 November 2026 · Codebase: `berryblush_store_v22` → v23 (same stack: React 19 + Vite + Tailwind / Express 4 + SQLite in Node 22).
The site was upgraded in place — no rebuild from scratch, all existing features kept.

**Contents**
1. Summary of implemented features (by requirement)
2. Files modified / created
3. Database changes & migration
4. Configuration (env vars, payments, email/SMS/WhatsApp, Shiprocket, invoice details) → see SETUP_GUIDE.md
5. Functional testing report
6. Cybersecurity testing report (findings, severity, root cause, fix, retest)
7. Remaining issues & limitations (please read)

---

## 1. Summary of implemented features

Status key: ✅ implemented & tested here · 🔌 implemented against the provider's official API, **needs your credentials to verify live** · ⚠️ partial / note

| # | Requirement | Status | How it works |
|---|---|---|---|
| 1 | Customer auth & account management | ✅ | Email or mobile + OTP (sign-up and login in one flow), optional password, account recovery via OTP, profile edit, add/change email or phone with OTP, logout + "sign out everywhere". Profile auto-created on sign-up. Mobile OTP SMS 🔌 (MSG91/Fast2SMS/Twilio). |
| 1 | Login required to order, cart kept | ✅ | Browse & add to bag as guest; checkout redirects to login with `?next=/checkout`; guest bag/wishlist merged into the account; redirected back to checkout. |
| 1 | **Data isolation (critical bug)** | ✅ | Root cause and fix in §6 F-01. Cart, wishlist, addresses, orders, reviews, rewards keyed by `user_id` from the server session; legacy shared browser keys purged; tested with account switching, simultaneous sessions, refresh, logout/login (API + real browser). |
| 2 | BerryClub stamps & vouchers | ✅ | Stamp on delivered order with value ≥ ₹199 after discounts (unique per order); every 5 stamps → ₹150 OFF voucher, min ₹249 (unique per milestone); revoked on cancel/return/refund; voucher reserved/used/released with the order; ledger history; all rules in Admin → Settings. Dashboard: stamp card, progress, counts, available/used/expired vouchers with expiry. |
| 3 | "We are also available on" | ✅ | Meesho, Flipkart, Amazon, Instagram cards with hover animation, `rel="noopener noreferrer"`. Links (https-only) and official logos are set in Admin → Settings; platforms without a link are hidden — no placeholder links. |
| 4 | Promotional video & content section | ✅ | "Styled by You" now driven by Admin → Promo videos: videos/images, poster thumbnails, play controls, muted by default (no autoplay audio), lazy-loaded only when visible, schedule/activate, reorder, "shop this look" link. Falls back to the two original reels. |
| 5 | Festival & campaign management | ✅ | Campaigns with banner (desktop/mobile), theme colours (7 presets incl. Diwali, Christmas, Valentine's, New Year, Raksha Bandhan, Holi), tagline, announcement, coupon, featured products/categories, start/end (IST), priority, activate/deactivate, **Save & preview** (admin-only preview mode). Expired → default look returns automatically. |
| 6 | Compact product cards, 6 per row | ✅ | One card component everywhere; grid 2 → 3 → 4 → 5 → 6 columns (≥1300 px); verified 6/row at 1440 px, 3 on tablet, 2 on phone. |
| 7 | Ready to Gift rotation | ✅ | Seamless right→left loop advancing every ~1.1 s, pauses on hover/focus/hidden tab, arrows + pause button, no layout shift, no auto-motion with "reduce motion". |
| 8 | Join the BerryClub section | ✅ | Gradient promo box, benefit cards with icons/animation, join button (→ sign-up) or "View my stamps", conditions in plain words. Tagline editable (default: "Join BerryClub and enjoy up to 10% OFF on eligible purchases!" — backed by the real WELCOME10 coupon). |
| 9 | Shop All featured carousel per category | ✅ | Animated right→left showcase of highlighted/best-seller/trending items of the selected category (images, titles, prices, labels), pauses on hover/touch; full listing below. |
| 10 | Filter & sort | ✅ | Price range dual slider at the top (bounds per category), sort incl. Low→High / High→Low, chips, filters + sort combined server-side (verified). |
| 11 | Bulk email & WhatsApp | ✅ / 🔌 | Email: consent-based audience, select all/individual, subject/heading/body/banner/CTA, preview, one email per person (no To/CC lists), unsubscribe link + List-Unsubscribe, per-recipient sent/failed status. WhatsApp: official Cloud API, approved templates with variables, opted-in audience, delivery status via signed webhook. Order updates on WhatsApp (opt-in at checkout). |
| 12 | Our Story founder/co-founder/team | ✅ | Founder & Co-Founder side by side, team cards below; Admin → Our Story team (add/edit/remove/reorder/hide). |
| 13 | Product offers + Show more | ✅ | Live offers (MRP discount, public coupons incl. campaign coupon, free-shipping threshold, BerryClub, gift wrap, COD) with min order, validity, per-customer limits and exclusions; 3 shown + Show more/less in place; copy-code buttons. |
| 14 | Reviews ("Your Thoughts") | ✅ | Stars, headline, comment, up to 4 photos (content-checked), privacy-safe display name/anonymous, verified-purchase label, dynamic ratings & distribution, sort (newest/highest/lowest/with photos), one review per customer per product, rate limited, admin moderation (approve/reject/delete). |
| 15 | Similar products | ✅ | Same category (by price closeness), topped up from other categories; small cards in a rail. |
| 16 | Gift packaging & message | ✅ | Above the coupon box: image, select/deselect, fee from settings, 250-char message; saved with the order; shown in order summary, emails, admin, packing slip; sent to Shiprocket as giftwrap charges. |
| 17 | Tracking, cancellation, returns | ✅ | Statuses: Order Placed, Payment Confirmed, Processing, Packed, Shipped, Out for Delivery, Delivered, Cancelled, Return Requested, Returned/Refunded. Customer cancel (configurable cut-off, never after AWB), returns within configurable window with reason/comments/photos (private), admin approve/receive/refund/reject, refund status visible to customer, notifications. |
| 18 | UPI QR payment | 🔌 | Razorpay QR Codes API: single-use, fixed-amount QR for the exact total, 15-min expiry + regenerate, polling + `qr_code.credited` webhook, amount verified server-side, failed/cancelled handled, duplicate payment flagged. Never marked paid by a button or screenshot. Requires Razorpay to enable QR Codes. |
| 19 | Compact address form | ✅ | Full Name, Mobile, House/Flat, Street/Locality, Landmark (optional), City, State, PIN; 2 columns on desktop, 1 on mobile; saved address book picker. |
| 20 | Shiprocket | 🔌 | Auto sync after payment/COD confirmation (idempotent claim + existing-order lookup), stores SR order/shipment/AWB/courier/label, serviceability & courier choice, AWB, pickup, **real Shiprocket label**, manifest, tracking refresh, cancel, retries (max 5), background poll, admin shipments view with filters, token-verified de-duplicated webhook with forward-only status mapping, event log. |
| 21 | Invoice & packing slip | ✅ | Separate print-ready A4 documents + Shiprocket label button; invoice numbers per financial year; GST/CGST/SGST/IGST only when GSTIN & rate configured; nothing invented. |
| 22 | Special / highlight items | ✅ | Toggle + badge for products and categories; shimmering badge, soft glow animation, "Special Collection" rail, featured in Shop carousel, sorted first. |
| 23 | Customer messages | ✅ | Name, email, phone, message, date/time, read/unread, open/resolved, internal note, search & filter, admin-only. |
| 24 | Animations & UI | ✅ | Route fade transitions, scroll reveals, card lift/zoom, image zoom on product page, animated badges, cart/wishlist badge pop, smooth carousels, loading skeletons, nav underline, all disabled under reduced-motion. |
| 25–27 | Security testing, journey testing, regression | ✅ | §5–§6. |

---

## 2. Files

**Created (backend):** `lib/otp.js`, `lib/rewards.js`, `lib/shiprocket.js`, `lib/marketing.js`, `lib/reviews.js`, `lib/uploads.js`, `routes/auth.js`, `routes/account.js`, `routes/webhooks.js` (replaces `routes/webhook.js`), `tests/api.test.mjs`, `tests/webhooks.test.mjs`, `tests/e2e.journey.mjs`
**Created (frontend):** `src/admin/Campaigns.jsx`, `src/admin/Content.jsx`, `src/admin/Moderation.jsx`, `src/admin/Marketing.jsx`, `src/admin/Print.jsx`
**Created (docs):** `docs/V23_REPORT.md`

**Modified (backend):** `db.js` (versioned migrations), `server.js`, `seed.js`, `scripts/create-admin.js`, `lib/auth.js`, `lib/config.js`, `lib/mappers.js`, `lib/notify.js`, `lib/orders.js`, `lib/pricing.js`, `lib/razorpay.js`, `lib/settings.js`, `lib/validate.js`, `routes/admin.js`, `routes/orders.js`, `routes/store.js`, `.env.example`, `package.json` (patched dependency versions + test scripts)
**Modified (frontend):** `src/App.jsx`, `src/index.css`, `src/lib/{api,format,hooks}.js`, `src/context/{Auth,Cart,Store}Context.jsx`, `src/components/{ui,ProductCard,OrderView}.jsx`, `src/components/home/HomeSections.jsx`, `src/components/layout/Header.jsx`, `src/pages/{Home,Shop,ProductDetail,Cart,Checkout,Account,OrderSuccess,Wishlist,Info}.jsx`, `src/admin/{AdminApp,Dashboard,Orders,Products,Misc,ui}.jsx`
**Modified (project):** `SETUP_GUIDE.md`, `README.md`, `render.yaml`, `.gitignore`, `package.json`, lock files.

---

## 3. Database changes & migration

Automatic, one-time migration on first start (`backend/db.js`, `PRAGMA user_version` 0 → 1). Full details and the before/after table are in **SETUP_GUIDE.md §1**. Summary: `users` rebuilt (email/phone/password optional, verification & consent flags), 20 new tables, new columns on `orders`, `order_items`, `order_events`, `products`, `categories`, `coupons`, `contacts`, `newsletter`. Tested by creating a real v22 database with the v22 code (2 customers, a saved address, a COD order) and upgrading it: users, address and order were preserved and linked correctly.

## 4. Configuration

See **SETUP_GUIDE.md**: env vars (§14), Razorpay & UPI QR (§5), email (§6), SMS OTP (§4), WhatsApp (§7), Shiprocket incl. the credentials you must provide (§8), invoice/company details (§9), local setup (§2) and production deployment (§11).

---

## 5. Functional testing report

Three automated suites were written and run against a fresh server (development mode with on-screen OTP codes) serving the production build. All three suites pass in full after the final regression run (also after dependency upgrades).

| Suite | File | Result |
|---|---|---|
| API, isolation & abuse | `backend/tests/api.test.mjs` | **78 / 78 passed** |
| Payment & courier webhooks | `backend/tests/webhooks.test.mjs` | **21 / 21 passed** |
| Real browser journey (Chromium; desktop 1440 px, iPhone 13, tablet 820 px) | `backend/tests/e2e.journey.mjs` | **42 / 42 passed** |
| Lint (ESLint, React hooks rules) | `npm run lint` | 0 errors (10 style warnings) |
| Dependency audit | `npm audit` (site + backend) | 0 known vulnerabilities |

### 5.1 Browser journey checks
- ✅ Home page loads
- ✅ BerryClub promo section shown
- ✅ Ready to Gift carousel present
- ✅ Ready to Gift cards rotate automatically
- ✅ Shop shows ≥ 6 product cards per row on desktop
- ✅ Price range slider at the top
- ✅ Sort: Price low → high
- ✅ Price slider updates the results (URL filter)
- ✅ Filter + sort work together
- ✅ Category page loads (featured carousel when enough featured items)
- ✅ Offers: Show more expands in place
- ✅ Your Thoughts review button present
- ✅ Similar Products section
- ✅ Guest can add to bag (drawer opens)
- ✅ Checkout redirects guests to login
- ✅ After login, the guest bag is kept at checkout
- ✅ Address form is two-column on desktop
- ✅ Gift packaging shown in the summary
- ✅ COD order placed → confirmation page
- ✅ Gift message on confirmation
- ✅ Bag is empty after ordering
- ✅ Order tracking timeline in profile
- ✅ Customer cancels own order from profile
- ✅ BerryClub stamp card in profile
- ✅ Logout clears A's bag from the screen
- ✅ Customer B sees an empty wishlist
- ✅ Customer B sees an empty bag
- ✅ Customer B sees no saved addresses
- ✅ Customer B sees no orders of A
- ✅ Customer A gets their own wishlist back
- ✅ Customer A gets their own bag back
- ✅ Admin dashboard loads
- ✅ Order detail shows Shiprocket panel & gift message
- ✅ Packing slip renders with gift message
- ✅ Invoice renders with invoice number
- ✅ Active campaign re-themes the storefront
- ✅ Mobile home has no horizontal overflow
- ✅ Mobile shop: 2 cards per row
- ✅ Mobile shop has no horizontal overflow
- ✅ Mobile product page has no horizontal overflow
- ✅ Tablet shop: 3 cards per row
- ✅ No JavaScript errors during the journey

### 5.2 API, isolation & abuse checks (78/78)

**1. Account isolation (the reported bug)**
- ✅ Customer A created with email OTP
- ✅ Customer B created with mobile OTP
- ✅ B's cart is empty (doesn't see A's cart)
- ✅ B's wishlist is empty (doesn't see A's wishlist)
- ✅ B's address book is empty
- ✅ A still sees exactly their own cart
- ✅ Logout revokes the session server-side (old token rejected)
- ✅ A logs back in with OTP and gets their cart back
- ✅ Simultaneous sessions stay isolated
- ✅ B cannot edit A's address (IDOR)
- ✅ B cannot delete A's address (IDOR)
- ✅ A's address untouched
- ✅ Guest cart merges into account; qty capped
- ✅ Guest wishlist merges into account (unknown ids ignored)
- ✅ Unauthenticated access to /account is refused
- ✅ Forged/garbage token refused

**2. OTP security**
- ✅ Resend cooldown enforced
- ✅ Brute force: code locked after 5 wrong attempts
- ✅ Correct code no longer works after lockout
- ✅ OTP is single-use (replay rejected)
- ✅ OTP is bound to its email/phone
- ✅ Forged sign-up ticket rejected
- ✅ Password login with wrong password refused (generic error)

**3. Checkout rules & e-commerce abuse**
- ✅ Order placement requires login
- ✅ Quote uses server cart & DB prices (client price ignored)
- ✅ Negative quantity can't be stored
- ✅ SQL-injection-looking coupon is just 'not valid'
- ✅ Search with SQL payload returns safely
- ✅ Double-submit creates ONE order (idempotency)
- ✅ A sees exactly 1 order
- ✅ Bought items removed from A's cart
- ✅ Gift packaging + message saved on the order
- ✅ B can't read A's order
- ✅ B can't cancel A's order
- ✅ B's order list doesn't include A's order
- ✅ Order view without token refused
- ✅ Order view with wrong token refused
- ✅ Public tracking masks address & phone
- ✅ Fake payment confirmation rejected (bad signature)
- ✅ First-order coupon refused on second order
- ✅ Login-only coupon refused for guests
- ✅ Customer can cancel own order before shipping
- ✅ Cancelled order can't be cancelled again
- ✅ Return refused for undelivered order

**4. Admin access control**
- ✅ Customer token can't reach admin API
- ✅ No token can't reach admin API
- ✅ Admin can log in
- ✅ Self sign-up can't become admin
- ✅ Profile update can't change role

**5. Webhooks & uploads**
- ✅ Unsigned Razorpay webhook rejected
- ✅ Shiprocket webhook without token rejected
- ✅ Unsigned WhatsApp webhook rejected
- ✅ HTML disguised as .jpg is dropped from review upload
- ✅ Stored review has no images (fake image rejected)
- ✅ One review per customer per product

**6. Headers & misc**
- ✅ Security headers present (CSP, nosniff, frame protections)
- ✅ No X-Powered-By header
- ✅ Oversized JSON body rejected
- ✅ CORS does not allow foreign origins

**7. BerryClub rewards & order lifecycle (admin-driven)**
- ✅ 6 COD orders placed
- ✅ 5 delivered qualifying orders → 5 stamps (no duplicates)
- ✅ Voucher generated exactly once at 5 stamps
- ✅ Voucher matches rules (₹150 off, min ₹249)
- ✅ Another customer can't use A's voucher
- ✅ A can apply own voucher
- ✅ Order with voucher placed
- ✅ Voucher marked used (can't be reused)
- ✅ Used voucher rejected
- ✅ Customer can request a return after delivery
- ✅ Refunded return revokes its stamp
- ✅ Order shows Returned/Refunded

**8. Admin documents & content**
- ✅ Invoice number assigned once and stable
- ✅ Shiprocket sync reports 'not configured' clearly (no fake success)
- ✅ Campaign created; javascript: link stripped
- ✅ Active campaign appears on the storefront config
- ✅ Expired campaign → default look restored
- ✅ Marketplace links must be https
- ✅ Admin CSV export works

### 5.3 Webhook checks (21/21)
- ✅ Razorpay: bad signature rejected; order unpaid after forged webhook; **amount mismatch not accepted**; valid signed webhook confirms; **replayed event ignored**; second payment flagged as duplicate (refund needed); stock deducted once; UPI QR `qr_code.credited` confirms; QR with wrong amount refused
- ✅ Shiprocket: missing/wrong token rejected; order unchanged after rejected calls; Picked up → Shipped; Out for delivery; **out-of-order event doesn't move status back**; duplicate event stored once; Delivered (+ delivered date); exactly one BerryClub stamp; repeated Delivered adds none; unknown AWB acknowledged without changes; failed delivery flagged for admin

### 5.4 Coverage of the 35-step customer journey you listed

| # | Step | Result |
|---|---|---|
| 1 | Homepage loading & navigation | ✅ browser |
| 2 | Marketplace links | ✅ https-only validation tested; section hidden until you add real links |
| 3 | Promotional videos | ✅ renders, lazy-loads, muted; admin CRUD built (manual) |
| 4 | Category navigation | ✅ browser |
| 5 | Product search | ✅ API (incl. injection payload) |
| 6 | Filters & sorting | ✅ browser (slider + sort combined) |
| 7 | Product detail pages | ✅ browser |
| 8 | Offers & coupons | ✅ browser (Show more) + API coupon rules |
| 9 | Wishlist | ✅ API + browser |
| 10 | Cart | ✅ API + browser |
| 11 | Register with email OTP | ✅ API + browser |
| 12 | Register with phone OTP | ✅ flow tested in dev mode; real SMS delivery 🔌 needs provider |
| 13 | Login & logout | ✅ incl. server-side revocation |
| 14 | Switching accounts | ✅ API + same-browser switch in Chromium |
| 15 | Cart & wishlist isolation | ✅ |
| 16 | BerryClub stamps | ✅ (6 orders, duplicates, revocation) |
| 17 | Voucher generation & redemption | ✅ (generated once, theft blocked, single use) |
| 18 | Gift packaging & message | ✅ |
| 19 | Address validation | ✅ client + server |
| 20 | UPI QR payments | ✅ server logic & webhook; 🔌 live QR needs Razorpay to enable QR Codes |
| 21 | Successful & failed payments | ✅ webhook suite; 🔌 Razorpay test-mode run recommended with your keys |
| 22 | Order creation | ✅ incl. idempotency |
| 23 | Shiprocket sync | ✅ idempotency logic & clear "not configured" response; 🔌 live API needs your API user |
| 24 | AWB generation | 🔌 needs Shiprocket account |
| 25 | Shipping label | 🔌 needs Shiprocket account (button uses Shiprocket's real label URL) |
| 26 | Invoice printing | ✅ browser |
| 27 | Packing slip printing | ✅ browser |
| 28 | Automatic tracking updates | ✅ webhook suite |
| 29 | Order cancellation | ✅ API + browser |
| 30 | Return requests | ✅ API (incl. refund → stamp revoked) |
| 31 | Reviews & image uploads | ✅ API (incl. fake image rejected, one per product) |
| 32 | Customer messages | ✅ API (contact) + admin screen built |
| 33 | Admin campaign management | ✅ browser (create → storefront re-themed) + API (expiry restores default) |
| 34 | Bulk email & WhatsApp | ✅ audience/consent/preview logic; 🔌 sending needs SMTP / WhatsApp credentials |
| 35 | Mobile, tablet, desktop | ✅ no horizontal overflow; 2/3/6 cards per row |

---

## 6. Cybersecurity testing report

**Method.** Code review of every route and data path (v22 baseline and new code), plus automated attack scripts against an isolated test server: authentication/OTP abuse, IDOR on every per-customer resource, privilege escalation, price/cart/coupon/voucher/reward tampering, forged/replayed webhooks, malicious uploads, injection payloads, CORS, headers and oversized requests; `npm audit` for dependencies. No third-party scanner (e.g. OWASP ZAP/Burp) or external penetration test was run, and nothing was tested against your live site.

### 6.1 Findings (all fixed and re-tested unless marked)

| ID | Severity | Finding | Root cause | Fix | Retest |
|---|---|---|---|---|---|
| F-01 | **Critical** | **Another customer's cart & wishlist visible after switching accounts** (the bug you reported) | Cart/wishlist saved in fixed browser keys `bb_cart_v2` / `bb_wishlist_v2`, never linked to a user; logout didn't clear them | Server-side `cart_items`/`wishlist_items` per `user_id`; guest-only browser key merged at login then removed; legacy keys purged; state switched on account change; stale responses discarded | ✅ API §1 + browser account-switch checks |
| F-02 | High | Saved checkout address shown to the next person in the same browser | Address draft stored in shared key `bb_checkout_draft` | Removed; server-side address book per account | ✅ browser "B sees no saved addresses" |
| F-03 | High | Order-history takeover: registering with someone else's email exposed their past orders (names, phones, addresses) | v22 linked guest orders to any new account with the same email **without verifying it**, and account order list matched by email | Orders linked only after OTP verification of that email/phone; account orders queried by `user_id` only | ✅ API (B can't list/read/cancel A's orders) |
| F-04 | High | Logout didn't end the session; stolen token valid 30 days; password change didn't sign out other devices | Stateless JWT only removed from the browser | Server-side sessions (revoked on logout, logout-all, password change; 12 h for admins) | ✅ API "old token rejected" |
| F-05 | High | Default admin password `ChangeMe@123` | Seed used a hard-coded fallback | No default; random password written once to a private file, or ADMIN_PASSWORD (10+ chars); stronger admin password rules | ✅ code + first-run log |
| F-06 | High (dependency) | DoS issues in `body-parser` and `multer`; `nodemailer` address-parsing issues; dev-only `zod` | Outdated packages | Upgraded (express 4.22.3, multer 2.5.0, nodemailer 10.5.0); minimum versions pinned | ✅ `npm audit` = 0 |
| F-07 | Medium | Public order tracking revealed full address & phone to anyone with order no. + email/phone (order numbers are sequential) | Full order returned | Tracking response masked (city/state/PIN, masked phone); full details only to the logged-in owner or the secret checkout token | ✅ API |
| F-08 | Medium | Uploads trusted the browser's file type | MIME check only | Content sniffing (magic bytes) for images/videos, random names, size limits, uploads served with `nosniff` + sandbox CSP; return photos private (admin-only route) | ✅ API (HTML disguised as JPG dropped) |
| F-09 | Medium | No Content-Security-Policy | Disabled for Razorpay compatibility | Strict CSP allowing only self + Razorpay domains, `frame-ancestors 'self'`, `object-src 'none'`, HSTS in production, Permissions-Policy | ✅ header check + no browser errors |
| F-10 | Medium | Duplicate orders from double clicks / retries | No idempotency | Idempotency key per checkout attempt (unique per customer) | ✅ API (2 parallel submits → 1 order) |
| F-11 | Medium | Webhook replay & amount not checked; second payment on a paid order unnoticed | Missing checks | Event de-duplication, amount must equal order total, duplicate payments flagged to admin | ✅ webhook suite |
| F-12 | Medium | Coupon abuse: first-order coupon reusable with a different email; no per-customer limit | Checks by typed email | Checks by verified account; per-customer limits; login required for limited coupons; vouchers bound to their owner and reserved per order | ✅ API |
| F-13 | Medium | OTP brute force / replay / spam (new feature) | — | Hashed codes, 10-min expiry, single use, 5 attempts, 30 s resend cooldown, per-target and per-IP hourly caps, route rate limits, generic responses | ✅ API §2 |
| F-14 | Low | CSV export formula injection (`=HYPERLINK…` in a customer name) | Raw values | Cells starting with `= + - @` are neutralised | ✅ code |
| F-15 | Low | Possible open redirect via `?next=` after login | Unchecked path | Only same-site relative paths accepted | ✅ code |
| F-16 | Low | Admin settings accepted any URL scheme for social links (`javascript:`) | No validation | https-only links; media paths validated; numeric settings validated | ✅ API |
| F-17 | Compliance | Product star ratings were typed in by hand | Manual fields | Ratings computed only from approved customer reviews; old values kept but hidden | ✅ |

**Bugs found and fixed during development (caught by the tests):** wishlist merge route shadowed by `/wishlist/:productId` (guest wishlist not moved to the account) → fixed + regression test; a race right after sign-up where the bag could appear empty → fixed (single shared merge per login); guest items are now dropped rather than kept if a merge fails, so they can never merge into a different account later.

### 6.2 Verified secure behaviours (from the suites)
SQL/NoSQL-style payloads in search and coupons handled safely (parameterised queries throughout); customer tokens get 403 on admin APIs; self-registration can't set `role`; garbage/forged tokens rejected; oversized JSON rejected; foreign origins get no CORS headers; `X-Powered-By` removed; prices always taken from the database; negative/oversized quantities refused; vouchers can't be used by other customers or twice; stamps can't be earned twice for one order; customers can't cancel/return others' orders; returns only after delivery and within the window; fake payment confirmations rejected (signature verified server-side).

---

## 7. Remaining issues & limitations (honest list)

1. **Live third-party integrations were not executed** here: Razorpay (online + QR), Shiprocket, SMS OTP, WhatsApp and SMTP were built against their official APIs, with server-side verification and clear "not configured" behaviour, but this environment had no credentials and restricted internet. Before launch, run the controlled tests in SETUP_GUIDE §5 and §8 (Razorpay test mode; one Shiprocket shipment cancelled before pickup). Shiprocket request fields follow its documented API — confirm with that first test order.
2. **Razorpay QR Codes** must be enabled on your account by Razorpay; until then keep UPI QR off (customers can still pay by UPI inside Razorpay Checkout).
3. **Indian SMS OTP requires DLT registration** (sender ID + template) — plan a few days.
4. Return **pickups** are arranged by you (Shiprocket return-order API not automated); returned items are **not auto-restocked** (adjust stock after inspection).
5. Catalogue has no size/colour **variants** (packing slip shows "—" for variant).
6. The login token is kept in the browser's localStorage (protected by CSP, React's escaping and server-side revocation). Moving to httpOnly cookies + CSRF tokens is a possible future hardening.
7. **SQLite on one server** suits the current scale; very high traffic or multiple servers would need PostgreSQL.
8. Email campaigns report SMTP acceptance; **bounces/spam complaints** are visible only in your email provider's dashboard.
9. Stock is reserved at order confirmation: two shoppers buying the very last unit at the same second could both succeed (stock floors at 0). Coupon *total* usage limits can be exceeded by a few under extreme concurrency.
10. Most seeded **product photos are Pinterest hotlinks** — replace with your own (they also didn't load in the sandboxed browser tests).
11. Not done: third-party penetration test, load testing, full WCAG accessibility audit, testing on physical iOS/Android devices and Safari.
12. **Legal**: policy texts, GST rate/HSN and invoice format should be reviewed by your CA/lawyer.
13. Official marketplace **logos** aren't bundled (brand assets) — upload them from each platform's seller/brand resources in Admin → Settings; a neutral icon is shown until then.

This report describes what was actually tested. It does not mean the website is "100% secure" — no website is; keep dependencies updated (`npm audit`), keep backups, and re-run the test suites after changes.

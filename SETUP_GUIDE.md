# 🍓 Berry Blush — Setup & Launch Guide (v23)

Everything you need to configure, test and deploy your store. Work through it top to bottom.
Already running v22? Start with **[section 1 — Upgrading from v22](#1-upgrading-from-v22)**.

> The full list of changes, test results and the security report is in **[docs/V23_REPORT.md](docs/V23_REPORT.md)**.

---

## 0. What you have

| Part | Where | What it does |
|---|---|---|
| **Website** | `src/` (React + Vite + Tailwind) | Home, shop, categories, gifts, product pages, bag, checkout (UPI QR / Razorpay / COD), account (orders, tracking, cancellations, returns, BerryClub, addresses, profile), wishlist, Our Story, Contact/FAQ, policies |
| **Backend** | `backend/` (Node.js + Express + SQLite) | Accounts & OTP login, per-customer carts/wishlists/addresses, pricing, orders, payments, rewards, reviews, Shiprocket, emails/SMS/WhatsApp |
| **Admin panel** | `yourdomain.com/admin` | Dashboard, orders, shipments (Shiprocket), returns & refunds, invoices/packing slips/labels, products, categories, coupons, customers, messages, reviews, email & WhatsApp campaigns, festival campaigns, promo videos, Our Story team, settings, activity log |
| **Tests** | `backend/tests/` | API + security suite, webhook suite, browser journey (Playwright) |

### What's new in v23 (short version)

| Area | Change |
|---|---|
| 🔒 **Account privacy (critical fix)** | Cart, wishlist, addresses, orders and rewards are now stored **per account on the server**. Logging out or switching accounts can no longer show another customer's data. |
| 🔑 Login | Email **or** mobile number with a **one-time code (OTP)**; optional password; "sign out everywhere"; login is required to place an order (the bag is kept). |
| 💳 Payments | **UPI QR** (scan & pay, verified with Razorpay — never by screenshot), Razorpay Checkout, COD. Double-click/retry can't create duplicate orders. |
| 🎁 Checkout | Compact 2-column address form, saved address book, **gift packaging + message**, coupon/voucher box. |
| 🚚 Orders | Full tracking timeline, **customer cancellation**, **returns with photos**, refunds (Razorpay refund button). |
| 📦 **Shiprocket** | Automatic order sync, courier selection + AWB, real Shiprocket **labels**, pickup, **tracking webhook** → order status updates automatically. |
| 🧾 Documents | Professional **invoice** (GST-aware, sequential numbers) and **packing slip**, printable/downloadable. |
| 👑 **BerryClub** | 1 stamp per delivered order ≥ ₹199 → 5 stamps unlock a ₹150 OFF voucher (min ₹249). All rules editable. |
| 🏠 Website | Festival campaigns (banner/colours/dates), "We are also available on" (Meesho/Flipkart/Amazon/Instagram), promo videos, rotating Ready-to-Gift carousel, BerryClub section, 6-per-row compact cards, Shop featured carousel, price slider, product offers, reviews with photos, similar products, Our Story team, animations. |
| 📣 Marketing | Individual (privacy-safe) email campaigns with unsubscribe; WhatsApp template campaigns; consent tracked per customer. |

---

## 1. Upgrading from v22

Your existing database is upgraded **automatically** the first time v23 starts. Nothing is deleted.

1. **Back up first** — download your whole `DATA_DIR` folder (`berryblush.db`, `uploads/`, `.jwt-secret`). On Render: Shell → `tar czf /tmp/backup.tgz -C /var/data .` then download it, or use Render's disk snapshots.
2. Replace the project files with v23 (keep your `backend/.env`), then add the new variables you need from `backend/.env.example` (at minimum check `SITE_URL`, `JWT_SECRET`, SMTP).
3. Deploy / restart (`npm run deploy:build && npm start`). The log shows `🛠️ Applying database migration v1…` once.

**What the migration does**

| Before (v22) | After (v23) |
|---|---|
| `users` (email required, password required) | Email **or** phone, password optional, `email_verified`/`phone_verified`, marketing consent. Existing accounts keep their password and can also log in with email OTP. Duplicate phone numbers across accounts are cleared (phone must be unique now). |
| One saved address per account (JSON) | Moved into the new **address book** (`addresses` table) as the default address. |
| Product `rating` / `reviews` were typed in by hand | Ratings now come only from **real approved reviews**. Old values are kept in `legacy_rating`/`legacy_reviews` but no longer shown. |
| Cart & wishlist in a shared browser key | Server-side per account. Old browser keys are removed on first visit — **guests' existing bags are emptied once** (this is what stops data leaking between accounts). |
| Orders | Unchanged and still linked to the same accounts. New columns added for gift packaging, vouchers, UPI QR, invoices and Shiprocket. |

New tables: `sessions, otp_codes, cart_items, wishlist_items, addresses, reward_stamps, vouchers, reward_ledger, return_requests, shipment_events, webhook_events, kv, campaigns, promo_media, team_members, reviews, email_campaigns, email_recipients, whatsapp_messages, admin_audit`. The schema and migrations live in `backend/db.js` (`PRAGMA user_version` tracks the version, so future migrations run once).

**After upgrading:** everyone is logged out once (sessions are now server-side). Admins log in again at `/admin` with the same password.

---

## 2. Run it on your computer (test first)

You need **Node.js 22.13 or newer** (Node 22 or 24 LTS) — https://nodejs.org. Nothing else: the database is SQLite, built into Node.

```bash
npm run setup                                   # installs website + backend
cp backend/.env.example backend/.env            # Windows: copy backend\.env.example backend\.env
```

Open `backend/.env` and, **for local testing only**, set:
```
NODE_ENV=development
SITE_URL=http://localhost:5173
ADMIN_PASSWORD=ChooseAStrongPass123
OTP_DEV_ECHO=true        # shows login codes on screen so you can test without email/SMS
```

Start both parts (two terminals in the `berryblush` folder):
```bash
npm run dev:api      # backend → http://localhost:5000
npm run dev          # website → http://localhost:5173   (admin: http://localhost:5173/admin)
```
Or exactly like production in one terminal: `npm run deploy:build && npm start` → http://localhost:5000

On first start the database is created with your 24 products, 7 categories, 3 coupons (`SUM15`, `WELCOME10`, `FLAT100`) and the founder profile.
If you left `ADMIN_PASSWORD` empty, a random admin password is written to `backend/data/admin-initial-password.txt`.

**Try the full journey:** add items as a guest → Checkout → log in with an email (the code appears on screen in dev mode) → place a COD order with gift packaging → Admin → Orders → mark it *Delivered* → your BerryClub stamp appears in My Account → BerryClub.

> Start over with a fresh database: stop the backend and delete `backend/data`.

### Automated tests
Run them against a **test** server, never your live store (they create accounts and orders):
```bash
# terminal 1 — throw-away test server serving the built site
npm run build
cd backend && NODE_ENV=development OTP_DEV_ECHO=true RATE_LIMIT_MULTIPLIER=20 DATA_DIR=./test-data PORT=5913 ADMIN_PASSWORD=TestAdmin12345 node server.js
# terminal 2
cd backend
BASE=http://localhost:5913 ADMIN_PASSWORD=TestAdmin12345 npm run test:api        # API + security (78 checks)
npm run test:webhooks                                                             # payment & courier webhooks (21 checks, own server)
npm i --no-save playwright && npx playwright install chromium                      # once, for the browser test
BASE=http://localhost:5913 ADMIN_PASSWORD=TestAdmin12345 npm run test:e2e        # real browser journey (42 checks)
```
Delete `backend/test-data` afterwards.

---

## 3. Things to set before launch ✏️ (Admin → Settings, no code)

| Section | What to fill in |
|---|---|
| **Store details** | Store name, support email, phone, WhatsApp chat number (with 91), support hours |
| **Invoices & business address** | Legal business name, **GSTIN** (only if registered), **GST rate** for your products, default **HSN** (imitation jewellery is commonly 7117 — confirm with your CA), invoice prefix, **business state**, **pickup PIN code**, full warehouse/business address, invoice footer |
| **We are also available on** | Your real store links for **Meesho, Flipkart, Amazon** and your Instagram profile (`https://…`). A platform with an empty link is hidden — there are no placeholder links. Optionally upload each platform's official logo (from their seller/brand resources). |
| **Announcement bar** | Default text (a running festival campaign replaces it automatically) |
| **Shipping & payments** | Shipping fee, free-shipping limit, COD on/off/fee/max, online payments, **UPI QR** on/off, dispatch & delivery days |
| **Cancellations & returns** | Return window (days); how long customers can cancel themselves (up to *Packed*, and never after an AWB exists) |
| **Gift packaging** | On/off, charge (0 = free), a photo of your gift wrap |
| **BerryClub rewards** | Min order for a stamp (₹199), stamps needed (5), voucher type/value (₹150 flat), voucher min order (₹249), validity days, tagline, welcome coupon code shown as a benefit (`WELCOME10`) |
| **Reviews** | Require approval before publishing (recommended: on) |
| **Shiprocket** | Auto-send orders on/off, pickup location nickname, default weight & box size |
| **WhatsApp order updates** | Approved template name & language (see section 7) |

Other places in the admin:

| What | Where |
|---|---|
| Founder, **Co-Founder**, **team members** (photo, name, designation, description, order) | Admin → **Our Story team** |
| Promotional / product / styling **videos & images** ("Styled by You") | Admin → **Promo videos** (upload MP4/WEBM up to 80 MB; 720p, 5–15 MB is ideal) |
| **Festival campaigns** (Diwali, Christmas, Valentine's, New Year, Raksha Bandhan, Holi…) | Admin → **Festivals & Campaigns** — banner (desktop + mobile), colours (presets included), tagline, announcement, coupon, featured products, start/end date, **Save & preview** |
| **Special / Highlight** a product or category | Product/category edit → *✨ Special / Highlight this item* + badge (Special Collection, Featured Product, New Arrival, Trending, Limited Edition…) |
| Coupons shown in product-page **Offers** | Admin → Coupons → *Show on product pages*, *Uses / customer*, *Exclusions / terms* |

⚠️ **Product photos**: most seeded product images still point to Pinterest. Hotlinked images can disappear and you need rights to photos you sell with — upload your own in Admin → Products before launch.

Hero/ad banners and policy wording are still files: `public/images/banners/`, `public/images/ads/`, and `src/pages/Info.jsx` → `Policy` (have policies reviewed; they mention your settings automatically).

---

## 4. Customer login (email & mobile OTP) 🔑

- Customers enter an **email or mobile number** → receive a **6-digit code** → verified → logged in (new customers add their name). A password is optional; "Forgot password?" = log in with a code.
- Codes expire in **10 minutes**, are **single-use**, stored only as a hash, lock after **5 wrong attempts**, can be resent after **30 s**, max **5 per hour** per email/phone and 40/hour per network.
- **Email OTP** works as soon as SMTP (section 6) is configured.
- **Mobile OTP** needs an SMS provider. In India every OTP SMS must use a **DLT-registered sender ID and template** — your provider walks you through it (allow 2–7 days).

| Provider | `.env` | Notes |
|---|---|---|
| **MSG91** (recommended) | `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` | Create an OTP template containing `##OTP##` and link it to your DLT template. |
| Fast2SMS | `SMS_PROVIDER=fast2sms`, `FAST2SMS_API_KEY` | Uses the OTP route. |
| Twilio | `SMS_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Indian delivery still requires DLT registration. |

Without an SMS provider the *Mobile* tab is disabled and customers use email. Customers can add/verify the other contact later in **My Account → Profile** (always by OTP).

**Why this fixes the shared cart/wishlist problem:** every cart, wishlist, address, order, review and reward row has the customer's `user_id`, and every request loads it from the **server-side session** — the website never tells the server whose data to show. Logout revokes the session on the server and clears the screen; guest bags are merged into the account at login and removed from the browser.

---

## 5. Payments — Razorpay & UPI QR 💳

1. Sign up at https://dashboard.razorpay.com.
2. **Test mode first:** Account & Settings → **API Keys** → *Generate Test Key*:
   ```
   RAZORPAY_KEY_ID=rzp_test_xxxxxxxx
   RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxx
   ```
   Restart. Checkout shows **Pay online** (UPI, cards, netbanking, wallets). Test UPI ID `success@razorpay`.
3. **Webhook** (confirms payments even if the customer closes the tab): Account & Settings → **Webhooks** → *Add New Webhook*
   - URL: `https://YOURDOMAIN/api/payments/razorpay/webhook`
   - Secret: any long random text → also put it in `RAZORPAY_WEBHOOK_SECRET`
   - Events: ✅ `payment.captured` ✅ `order.paid` ✅ `payment.failed` ✅ `qr_code.credited`
4. **UPI QR (scan & pay):** uses the Razorpay **QR Codes API**, an on-demand feature. Ask Razorpay support to *enable QR Codes* on your account (test and live), then set `RAZORPAY_QR_ENABLED=true` and turn on **Admin → Settings → UPI QR payments**.
   - The QR is **single-use for the exact order total** and expires after 15 minutes (customers can generate a new one).
   - The order is marked paid **only** after Razorpay confirms the payment (webhook or the server checking Razorpay) and the **amount matches**. There is no "I've paid" button and no screenshot upload.
   - A second payment on an already-paid order is flagged to you for refund (Admin alert + order timeline).
5. **Go live:** complete KYC → Live Mode → live keys + the webhook again in Live Mode → restart.

**Refunds:** open the order → **Refund via Razorpay** (full or partial). Cancelled prepaid orders show *Refund due* until refunded. For COD returns, pay the customer by UPI/bank and click *Mark refunded* on the return.

---

## 6. Email (SMTP) 📧

Used for OTP codes, order confirmations/status updates, admin alerts and promotional campaigns.

**Gmail (quick start):** enable 2-Step Verification → https://myaccount.google.com/apppasswords → create an app password →
```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=yourgmail@gmail.com
SMTP_PASS=abcdabcdabcdabcd
MAIL_FROM="Berry Blush" <yourgmail@gmail.com>
ORDER_ALERT_EMAILS=rahuldudi7555@gmail.com
```
Restart → **Admin → Settings → Send test notification**.

**For promotional campaigns** use a provider made for bulk mail with your own domain — **Brevo** (`smtp-relay.brevo.com`, 587) or **Zoho ZeptoMail/Zoho Mail** — and add the **SPF, DKIM and DMARC** DNS records they give you. Gmail limits you to ~500 emails/day and campaigns from Gmail often land in spam.

How campaigns protect privacy: each customer gets **their own email** (nobody sees other addresses — no To/CC/BCC lists), with a one-click **unsubscribe** link and `List-Unsubscribe` header. Only customers who **opted in** (verified email + consent) and newsletter subscribers are listed. Delivery status (sent / failed + reason) is shown per recipient. Bounces after acceptance by your mail server are reported by your email provider, not the website.

---

## 7. WhatsApp Business Platform (optional) 💬

1. https://business.facebook.com → create/verify your business → https://developers.facebook.com → **Create App** (type *Business*) → add **WhatsApp**.
2. Add and verify your business phone number (it can't be used in the normal WhatsApp app at the same time).
3. Create a **System User** with a **permanent token** (Business Settings → Users → System users → Generate token with `whatsapp_business_messaging` permission).
4. `backend/.env`:
   ```
   WHATSAPP_TOKEN=EAAG...
   WHATSAPP_PHONE_NUMBER_ID=1234567890
   WHATSAPP_APP_SECRET=<App → Settings → Basic → App secret>
   WHATSAPP_VERIFY_TOKEN=<any random text>
   ```
5. Webhook (delivery ticks): WhatsApp → Configuration → Callback URL `https://YOURDOMAIN/api/hooks/whatsapp`, Verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to **messages**.
6. **Templates** (WhatsApp Manager → Message templates), wait for approval:
   - *Utility* template for order updates, e.g. `order_update`: "Hi {{1}}, your Berry Blush order {{2}} is now: {{3}}." → enter its name in **Admin → Settings → WhatsApp order updates**. Customers who tick *Send me order updates on WhatsApp* at checkout receive it.
   - *Marketing* templates for campaigns → send from **Admin → Email & WhatsApp → WhatsApp** to customers who opted in to WhatsApp offers. Use `{name}` in a variable for the first name.
Meta charges per conversation (see Meta's current pricing for India).

---

## 8. Shiprocket 🚚

### A. Credentials you need to provide
| Item | Where to get it | Where it goes |
|---|---|---|
| **API user email + password** | Shiprocket → Settings → **API** → Configure → *Create an API User* (use a different email from your main login) | `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD` |
| **Pickup location nickname** | Shiprocket → Settings → **Pickup Addresses** (e.g. `Primary`) | Admin → Settings → Shiprocket |
| **Pickup PIN code** | your warehouse | Admin → Settings → Invoices & business address |
| **Webhook token** | any long random text you choose | `SHIPROCKET_WEBHOOK_TOKEN` + Shiprocket webhook settings |
| Default weight & box size | your typical parcel | Admin → Settings → Shiprocket (per-product weight on each product) |

### B. Webhook (automatic tracking)
Shiprocket → Settings → **API → Webhooks** (tracking):
- URL: `https://YOURDOMAIN/api/hooks/courier-tracking`
  (Shiprocket rejects URLs containing "shiprocket", "kartrocket", "sr" or "kr" — this path is safe.)
- Token: the same value as `SHIPROCKET_WEBHOOK_TOKEN` (sent in the `x-api-key` header; wrong/missing token → rejected).

Every update is stored (**Shipment events**), duplicates are ignored, and the order status only ever moves forward: *Picked up/In transit → Shipped → Out for delivery → Delivered*. Delivery failures, RTO and lost shipments are flagged to you instead of changing the order. A background job also re-checks open shipments every few hours in case a webhook is missed, and retries failed syncs (max 5 times).

### C. How orders flow
1. Customer pays (or chooses COD) → order **confirmed** → automatically sent to Shiprocket (if *auto-send* is on). COD amount sent = order total (items − discounts + shipping + gift wrap + COD fee).
2. **Admin → Orders → open order → Shiprocket panel**: *Choose courier & generate AWB* (live rates & ETA, recommended courier marked) → *Generate label* → **Print / download label** (Shiprocket's real courier label) → *Request pickup*.
3. **Admin → Shipments** shows everything with filters: *Not sent, Sync failed, Awaiting AWB, In transit, Delivery issues*. *Retry sync* is safe — it never creates a duplicate (the website checks Shiprocket for an existing order first).
4. Customer sees live status in **My Account → Orders**.
5. Cancelling an order that's in Shiprocket without an AWB cancels it there too. After an AWB exists, cancel it in Shiprocket and in the admin.

### D. Testing Shiprocket safely
Shiprocket has no public sandbox. Test with a **controlled real order**: put your API user in `.env`, place a COD order to your own address for a cheap product, sync it, generate the AWB/label, then **cancel the shipment in Shiprocket before pickup** (no charge if it isn't picked up). Watch the order timeline and *Tracking events* fill in. Until credentials are added, every Shiprocket button returns a clear "not configured" message — nothing is simulated.

---

## 9. Invoices & packing slips 🧾

Admin → order → **Print invoice** / **Print packing slip** / **Print shipping label** (three separate documents). Use the browser's *Save as PDF* to download. Each can be reprinted any time.

- **Invoice numbers** are assigned the first time you open an order's invoice, sequentially per Indian financial year, e.g. `BB/2026-27/00001`.
- If **GSTIN** and **GST rate** are set: titled *Tax Invoice*, prices treated as GST-inclusive, taxable value + **CGST/SGST** (same state as your business state) or **IGST** (other states) per line, HSN codes shown.
- If not GST-registered: titled *Invoice* with "no GST charged" — the website never invents GST details.
- **Packing slip**: logo, order ID, date, customer name/phone/address, warehouse address, product table with SKU and quantity, **gift message & "don't include prices" instruction** for gift orders, COD amount to collect.

Company details you need to configure (Admin → Settings → Invoices): legal business name, business address, business state, GSTIN, GST rate, default HSN, invoice prefix, footer note, plus SKU/HSN/weight on each product.

---

## 10. Telegram instant alerts (free, optional) 📱

1. Telegram → **@BotFather** → `/newbot` → copy the token. 2. Send your bot a message.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` → copy `"chat":{"id":…}`.
4. `.env`: `TELEGRAM_BOT_TOKEN=…`, `TELEGRAM_CHAT_ID=…` → restart → *Send test notification*.
You'll get new orders, cancellations, return requests, payment problems and delivery issues.

---

## 11. Deploy (go live) 🚀

One server runs the website, API and admin. It needs a **persistent disk** for `DATA_DIR` (database + uploads).

### Option A — Render.com (easiest)
1. Push to a **private** GitHub repo (`.env` files are git-ignored).
2. Render → **New → Blueprint** → choose the repo (reads `render.yaml`: web service + 1 GB disk, Singapore).
3. Fill in the secret variables (same names as `backend/.env.example`). `SITE_URL` = your final https domain.
4. Deploy → `https://<name>.onrender.com/admin`. Custom domain: Settings → Custom Domains → add DNS records → HTTPS is automatic.
Promo videos are stored on the disk — increase the disk size if you upload many.

### Option B — Your own VPS (Ubuntu)
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs nginx
sudo npm i -g pm2
git clone <your-private-repo> berryblush && cd berryblush
npm run deploy:build
cp backend/.env.example backend/.env && nano backend/.env     # DATA_DIR=/home/<you>/berryblush-data
pm2 start "npm start" --name berryblush && pm2 save && pm2 startup
```
Nginx (`/etc/nginx/sites-available/berryblush`):
```nginx
server {
  server_name berryblush.in www.berryblush.in;
  client_max_body_size 100M;   # promo video uploads
  location / {
    proxy_pass http://127.0.0.1:5000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
```bash
sudo ln -s /etc/nginx/sites-available/berryblush /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d berryblush.in -d www.berryblush.in
```
Update later: `git pull && npm run deploy:build && pm2 restart berryblush`. If you put Cloudflare in front of Nginx, set `TRUST_PROXY_HOPS=2`.

### Option C — Docker
```bash
docker build -t berryblush .
docker run -d -p 5000:5000 -v berryblush-data:/data --env-file backend/.env --name berryblush berryblush
```

### Production settings that matter for security
- `NODE_ENV=production` (disables `OTP_DEV_ECHO` and test multipliers, enables HSTS)
- `SITE_URL=https://…` and HTTPS everywhere
- `JWT_SECRET` = 64+ random characters; keep `DATA_DIR` private and backed up
- `ADMIN_PASSWORD` strong (10+ chars, letters + numbers) — there is no default password any more
- Never commit `backend/.env`

---

## 12. Launch checklist ✅

- [ ] Backup of the v22 `DATA_DIR` taken before upgrading
- [ ] `NODE_ENV=production`, `SITE_URL` https, `JWT_SECRET` set, admin password changed (dashboard shows a setup checklist)
- [ ] Admin → Settings: store, **invoice/GST**, marketplace links, shipping, returns, gift packaging, BerryClub reviewed
- [ ] Own product photos uploaded; SKUs, HSN and weights filled in
- [ ] Our Story: founder/co-founder/team added
- [ ] SMTP working (test notification received) — email OTP depends on it
- [ ] SMS provider + DLT template (for mobile OTP)
- [ ] Razorpay **live** keys + webhook (incl. `qr_code.credited`); QR Codes enabled by Razorpay if you want UPI QR
- [ ] Shiprocket API user + pickup location + webhook token; one controlled test shipment cancelled before pickup
- [ ] WhatsApp templates approved (optional)
- [ ] One real live test order with UPI → confirmation email → Shiprocket sync → refund it from the admin
- [ ] Policies reviewed by a CA/lawyer (returns window and cancellation rules match your settings)
- [ ] Weekly backups of `DATA_DIR` (+ Admin → Orders → Export CSV)

---

## 13. Daily workflow

1. 📱 Telegram/email: "New order BB10023" (already sent to Shiprocket automatically)
2. Admin → **Shipments** → open the order → *Choose courier & generate AWB* → *Generate label* → **Print shipping label**, **Print packing slip**, **Print invoice** → *Request pickup*
3. Pack (gift orders are clearly marked with the message card text)
4. Tracking updates arrive automatically → customer is notified at Shipped / Out for delivery / Delivered → BerryClub stamp is added on delivery
5. **Returns** tab: approve → mark received → refund (Razorpay button or manual for COD) → stamp is removed automatically
6. **Messages**, **Reviews** (approve photos), **Dashboard alerts** for refunds due, sync failures and delivery issues

**Forgot the admin password?** On the server: `npm --prefix backend run create-admin -- you@email.com "NewStrongPass123" "Your Name"` (signs out that admin's other sessions).

---

## 14. Environment variables (backend/.env)

| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV` | ✅ | `production` on the live server |
| `PORT` | | default 5000 |
| `SITE_URL` | ✅ | public https address (emails, links) |
| `JWT_SECRET` | ✅ | session signing secret (64+ chars) |
| `DATA_DIR` | ✅ | database & uploads folder (persistent disk) |
| `CORS_ORIGINS` | | only if the frontend is on another domain |
| `TRUST_PROXY_HOPS` | | proxies in front (default 1) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | first start | first admin account |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | for online payments | Razorpay API keys |
| `RAZORPAY_WEBHOOK_SECRET` | strongly recommended | verifies Razorpay webhooks |
| `RAZORPAY_QR_ENABLED` | for UPI QR | `true` after Razorpay enables QR Codes |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | for email OTP & emails | SMTP account |
| `ORDER_ALERT_EMAILS` | | who gets admin alerts |
| `SMS_PROVIDER` + provider keys | for mobile OTP | `msg91` / `fast2sms` / `twilio` |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_API_VERSION` | optional | WhatsApp Cloud API |
| `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_WEBHOOK_TOKEN` | for Shiprocket | API user + webhook token |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | optional | phone alerts |
| `OTP_DEV_ECHO`, `RATE_LIMIT_MULTIPLIER` | dev only | ignored in production |

Frontend (`.env` in the project root): `VITE_API_URL` — leave empty when the backend serves the site (recommended).

---

## 15. Reference

**Commands**
| Command | What |
|---|---|
| `npm run setup` | install everything |
| `npm run dev` / `npm run dev:api` | local development |
| `npm run build` / `npm run deploy:build` | build the website / install + build for production |
| `npm start` | production server (website + API + admin) |
| `npm run lint` | code checks |
| `npm --prefix backend run create-admin -- email "pass" "name"` | create/reset an admin |
| `npm --prefix backend run test:api` / `test:webhooks` / `test:e2e` | test suites (see section 2) |

**API overview**
- Public: `GET /api/config`, `/api/categories`, `/api/products`, `/api/products/:slug`, `/api/products/:id/offers`, `/api/products/:id/reviews`, `/api/products-price-range`, `/api/team`, `/api/promo`, `POST /api/contact`, `/api/newsletter`, `GET /api/orders/track`, `/api/unsubscribe`
- Auth: `POST /api/auth/otp/send`, `/auth/otp/verify`, `/auth/signup`, `/auth/login`, `/auth/logout`, `/auth/logout-all`, `GET|PUT /api/auth/me`, `PUT /auth/password`, `POST /auth/contact/send|verify`
- Customer (login required, always scoped to the logged-in account): `/api/account/cart…`, `/account/wishlist…`, `/account/addresses…`, `/account/orders…` (+ `/cancel`, `/return`), `/account/rewards`, `POST /account/reviews/:productId`
- Orders: `POST /api/orders/quote`, `POST /api/orders` (login), `/orders/verify-payment`, `/orders/payment-failed`, `GET /orders/:no/payment-status`, `POST /orders/:no/regenerate-qr`, `GET /orders/view/:no`
- Webhooks: `POST /api/payments/razorpay/webhook`, `POST /api/hooks/courier-tracking`, `GET|POST /api/hooks/whatsapp`
- Admin (admin session required): everything under `/api/admin/*`

**Security built in (summary — details in docs/V23_REPORT.md)**: server-side sessions with logout/revocation; OTP hashing, expiry, single use, attempt limits and resend throttling; per-account data scoping on every query (no IDOR); prices, stock, coupons, vouchers and totals computed only on the server; idempotent order creation; signed and replay-protected Razorpay webhooks with amount checks; token-checked, de-duplicated Shiprocket webhooks; signed WhatsApp webhooks; upload content sniffing (no SVG/HTML/executables), random file names, size limits, private storage for return photos; strict Content-Security-Policy, HSTS, nosniff, frame protection; rate limits; CSV-injection-safe exports; admin activity log; no secrets in the browser.

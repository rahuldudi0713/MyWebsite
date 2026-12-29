# Berry Blush 🍓 (v23)

Full-stack accessories store — React (Vite + Tailwind) website, Express + SQLite backend, per-account carts/wishlists, email & mobile OTP login, Razorpay (Checkout + UPI QR) & COD, BerryClub rewards, Shiprocket shipping, invoices/packing slips, reviews, festival campaigns, email/WhatsApp marketing and a full admin panel.

**👉 Start with [SETUP_GUIDE.md](SETUP_GUIDE.md)** — upgrade notes, configuration, payments, Shiprocket, deployment and launch checklist.
**📋 What changed, test results & security report: [docs/V23_REPORT.md](docs/V23_REPORT.md)**

```bash
npm run setup                          # install
cp backend/.env.example backend/.env   # configure
npm run dev:api                        # backend  → http://localhost:5000
npm run dev                            # website  → http://localhost:5173  (admin at /admin)
```

```
berryblush/
├── src/                 React website
│   ├── pages/           Home, Shop, ProductDetail, Cart, Checkout, OrderSuccess, TrackOrder, Account (orders/BerryClub/addresses/profile), Wishlist, Info
│   ├── components/      Header, Footer, CartDrawer, ProductCard, OrderView, home sections, UI kit
│   ├── admin/           Dashboard, Orders & Shipments, Returns, Products, Categories, Coupons, Customers, Messages, Reviews,
│   │                    Marketing, Campaigns, Promo videos, Our Story team, Settings, Activity log, Print (invoice/packing slip)
│   ├── context/         Store settings & campaign theme, auth (sessions), per-account cart/wishlist, toasts
│   └── lib/             API client, formatting, hooks
├── public/              Images, reels, icons
├── backend/
│   ├── server.js        Express app (API + built website, security headers, webhooks)
│   ├── db.js            SQLite schema + versioned migrations
│   ├── seed.js          First-run catalogue, coupons, founder, admin
│   ├── lib/             auth, otp, pricing, orders, rewards, razorpay, shiprocket, notify (email/SMS/WhatsApp), marketing, uploads…
│   ├── routes/          store, auth, account, orders, admin, webhooks
│   └── tests/           api.test.mjs · webhooks.test.mjs · e2e.journey.mjs
├── docs/V23_REPORT.md
├── Dockerfile · render.yaml
└── SETUP_GUIDE.md
```

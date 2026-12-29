import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import rateLimit from "express-rate-limit";
import fs from "fs";
import path from "path";
import { config, razorpayEnabled, qrEnabled, shiprocketEnabled, smsEnabled, whatsappEnabled } from "./lib/config.js";
import "./db.js";
import { ensureAdmin, seedCatalog, seedContent } from "./seed.js";
import storeRoutes from "./routes/store.js";
import authRoutes from "./routes/auth.js";
import accountRoutes from "./routes/account.js";
import orderRoutes from "./routes/orders.js";
import adminRoutes from "./routes/admin.js";
import { razorpayWebhook, shiprocketWebhook, whatsappVerify, whatsappWebhook } from "./routes/webhooks.js";
import { startShiprocketJobs } from "./lib/shiprocket.js";
import { purgeOldOtps } from "./lib/otp.js";
import { releaseStaleReservations } from "./lib/orders.js";

ensureAdmin();
seedCatalog();
seedContent();

const app = express();
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));
app.disable("x-powered-by");

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'", "https://checkout.razorpay.com"],
      "frame-src": ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
      "connect-src": ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com", "https://checkout.razorpay.com"],
      "img-src": ["'self'", "data:", "blob:", "https:"],
      "media-src": ["'self'", "blob:", "https:"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "font-src": ["'self'", "data:"],
      "form-action": ["'self'", "https://api.razorpay.com"],
      "frame-ancestors": ["'self'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
      "upgrade-insecure-requests": config.isProd ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "same-site" },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  hsts: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
}));
app.use((_req, res, next) => { res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(self \"https://checkout.razorpay.com\")"); next(); });
app.use(compression());
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
  credentials: false,
}));

// Webhooks need the raw body for signature checks (before express.json)
app.post("/api/payments/razorpay/webhook", express.raw({ type: "*/*", limit: "1mb" }), razorpayWebhook);
app.get("/api/hooks/whatsapp", whatsappVerify);
app.post("/api/hooks/whatsapp", express.raw({ type: "*/*", limit: "2mb" }), whatsappWebhook);
app.post("/api/hooks/courier-tracking", express.json({ limit: "1mb" }), shiprocketWebhook);

app.use(express.json({ limit: "200kb" }));
app.use(express.urlencoded({ extended: false, limit: "50kb" }));

// Baseline protection against floods (stricter limits exist on login/OTP/order routes)
app.use("/api", rateLimit({ windowMs: 60 * 1000, limit: 300 * config.rateMultiplier, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Please slow down." } }));
app.use("/api", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "Berry Blush API" }));
app.use("/api", storeRoutes);
app.use("/api", authRoutes);
app.use("/api/account", accountRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

// Uploaded images/videos — served as static files with nosniff; never executable
app.use("/uploads", express.static(config.uploadsDir, {
  maxAge: "30d", immutable: true, dotfiles: "deny", index: false,
  setHeaders: (res) => { res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; sandbox"); },
}));

// Serve the built React app (npm run build in the project root creates ../dist)
const indexHtml = path.join(config.frontendDist, "index.html");
if (config.serveFrontend && fs.existsSync(indexHtml)) {
  app.use("/assets", express.static(path.join(config.frontendDist, "assets"), { maxAge: "1y", immutable: true }));
  app.use(express.static(config.frontendDist, { maxAge: "1d", index: false }));
  app.get("*", (_req, res) => { res.setHeader("Cache-Control", "no-cache"); res.sendFile(indexHtml); });
  console.log("🖥️  Serving website from", config.frontendDist);
} else if (config.serveFrontend) {
  console.log("ℹ️  Frontend build not found (run `npm run build` in the project root). API only.");
}

// Error handler — never leaks stack traces or internals
app.use((err, _req, res, _next) => { // eslint-disable-line no-unused-vars
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid request" });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Request too large" });
  console.error(err);
  res.status(err.status || 500).json({ error: err.expose ? err.message : "Something went wrong" });
});

// Housekeeping
setInterval(() => { try { purgeOldOtps(); releaseStaleReservations(); } catch (e) { console.error(e.message); } }, 30 * 60 * 1000).unref();
startShiprocketJobs();

app.listen(config.port, () => {
  console.log(`🍓 Berry Blush running on http://localhost:${config.port}`);
  console.log(`💳 Online payments: ${razorpayEnabled() ? "Razorpay ENABLED (" + (config.razorpay.keyId.startsWith("rzp_live") ? "LIVE" : "TEST") + " mode)" : "not configured — Cash on Delivery only"}${qrEnabled() ? " · UPI QR on" : ""}`);
  console.log(`🚚 Shiprocket: ${shiprocketEnabled() ? "configured" : "not configured"} · 📱 SMS OTP: ${smsEnabled() ? config.sms.provider : "off"} · 💬 WhatsApp: ${whatsappEnabled() ? "on" : "off"}`);
  if (config.otpDevEcho) console.log("⚠️  OTP_DEV_ECHO is on — codes are returned in API responses. Never use this in production.");
});

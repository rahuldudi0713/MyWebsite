import "dotenv/config";
import path from "path";
import crypto from "crypto";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const isProd = process.env.NODE_ENV === "production";
const env = (k, d = "") => (process.env[k] ?? d).toString().trim();

const dataDir = path.resolve(root, env("DATA_DIR", "./data"));

// Login-session secret: use JWT_SECRET if set, otherwise create a random one once and keep it in the data folder
let jwtSecret = env("JWT_SECRET");
if (!jwtSecret) {
  const file = path.join(dataDir, ".jwt-secret");
  try {
    jwtSecret = fs.readFileSync(file, "utf8").trim();
  } catch {
    fs.mkdirSync(dataDir, { recursive: true });
    jwtSecret = crypto.randomBytes(48).toString("hex");
    fs.writeFileSync(file, jwtSecret, { mode: 0o600 });
    console.log("🔑 Generated a login secret in", file);
  }
}
if (isProd && jwtSecret.length < 32) console.warn("⚠️  JWT_SECRET is shorter than 32 characters — use a long random value in production.");

export const config = {
  isProd,
  port: Number(env("PORT")) || 5000,
  jwtSecret,
  dataDir,
  uploadsDir: path.join(dataDir, "uploads"),
  // Return-request photos are personal data: stored outside the public uploads folder, served to admins only
  privateUploadsDir: path.join(dataDir, "private-uploads"),
  corsOrigins: env("CORS_ORIGINS", "http://localhost:5173").split(",").map(s => s.trim()).filter(Boolean),
  siteUrl: env("SITE_URL", "http://localhost:5173").replace(/\/$/, ""),
  serveFrontend: env("SERVE_FRONTEND") !== "false",
  frontendDist: path.resolve(root, env("FRONTEND_DIST", "../dist")),

  admin: {
    email: env("ADMIN_EMAIL", "admin@berryblush.in"),
    password: env("ADMIN_PASSWORD"),
    name: env("ADMIN_NAME", "Store Admin"),
  },

  // Only for local development: prints OTP codes in API responses so you can test without email/SMS.
  // Ignored when NODE_ENV=production.
  otpDevEcho: !isProd && env("OTP_DEV_ECHO") === "true",
  // Test-only: multiplies per-IP rate limits so automated tests can run. Ignored in production.
  rateMultiplier: isProd ? 1 : Math.max(1, Number(env("RATE_LIMIT_MULTIPLIER", "1")) || 1),

  razorpay: {
    keyId: env("RAZORPAY_KEY_ID"),
    keySecret: env("RAZORPAY_KEY_SECRET"),
    webhookSecret: env("RAZORPAY_WEBHOOK_SECRET"),
    // UPI QR (Razorpay QR Codes API) is an on-demand feature: enable it from Razorpay support first, then set true
    qrEnabled: env("RAZORPAY_QR_ENABLED") === "true",
  },

  smtp: {
    host: env("SMTP_HOST"),
    port: Number(env("SMTP_PORT")) || 465,
    secure: env("SMTP_SECURE") ? env("SMTP_SECURE") === "true" : (Number(env("SMTP_PORT")) || 465) === 465,
    user: env("SMTP_USER"),
    pass: env("SMTP_PASS"),
    from: env("MAIL_FROM"),
  },
  orderAlertEmails: env("ORDER_ALERT_EMAILS").split(",").map(s => s.trim()).filter(Boolean),

  telegram: { botToken: env("TELEGRAM_BOT_TOKEN"), chatId: env("TELEGRAM_CHAT_ID") },

  // SMS for mobile OTP: msg91 | fast2sms | twilio  (empty = phone OTP disabled)
  sms: {
    provider: env("SMS_PROVIDER").toLowerCase(),
    msg91AuthKey: env("MSG91_AUTH_KEY"),
    msg91TemplateId: env("MSG91_OTP_TEMPLATE_ID"),
    fast2smsKey: env("FAST2SMS_API_KEY"),
    twilioSid: env("TWILIO_ACCOUNT_SID"),
    twilioToken: env("TWILIO_AUTH_TOKEN"),
    twilioFrom: env("TWILIO_FROM"),
  },

  // WhatsApp Business Platform (Meta Cloud API)
  whatsapp: {
    token: env("WHATSAPP_TOKEN"),
    phoneNumberId: env("WHATSAPP_PHONE_NUMBER_ID"),
    appSecret: env("WHATSAPP_APP_SECRET"),
    verifyToken: env("WHATSAPP_VERIFY_TOKEN"),
    apiVersion: env("WHATSAPP_API_VERSION", "v21.0"),
  },

  // Shiprocket — create an API user in Shiprocket → Settings → API → Configure
  shiprocket: {
    email: env("SHIPROCKET_EMAIL"),
    password: env("SHIPROCKET_PASSWORD"),
    webhookToken: env("SHIPROCKET_WEBHOOK_TOKEN"),
    baseUrl: env("SHIPROCKET_BASE_URL", "https://apiv2.shiprocket.in/v1/external").replace(/\/$/, ""),
  },
};

export const razorpayEnabled = () => Boolean(config.razorpay.keyId && config.razorpay.keySecret);
export const qrEnabled = () => razorpayEnabled() && config.razorpay.qrEnabled;
export const smtpEnabled = () => Boolean(config.smtp.host && config.smtp.user);
export const smsEnabled = () => {
  const s = config.sms;
  if (s.provider === "msg91") return Boolean(s.msg91AuthKey && s.msg91TemplateId);
  if (s.provider === "fast2sms") return Boolean(s.fast2smsKey);
  if (s.provider === "twilio") return Boolean(s.twilioSid && s.twilioToken && s.twilioFrom);
  return false;
};
export const whatsappEnabled = () => Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId);
export const shiprocketEnabled = () => Boolean(config.shiprocket.email && config.shiprocket.password);

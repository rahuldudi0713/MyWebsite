import crypto from "crypto";
import { config } from "./config.js";

const auth = () => "Basic " + Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString("base64");

async function rzp(method, path, body) {
  const r = await fetch(`https://api.razorpay.com/v1${path}`, {
    method, signal: AbortSignal.timeout(20000),
    headers: { "Content-Type": "application/json", Authorization: auth() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.error?.description || `Razorpay error ${r.status}`);
  return data;
}

// Creates an order on Razorpay. amount is in rupees; Razorpay expects paise.
export const createRazorpayOrder = ({ amount, receipt, notes }) =>
  rzp("POST", "/orders", { amount: Math.round(amount * 100), currency: "INR", receipt, notes, payment_capture: 1 });

export const fetchRazorpayOrderPayments = (razorpayOrderId) => rzp("GET", `/orders/${encodeURIComponent(razorpayOrderId)}/payments`);

/**
 * UPI QR (Razorpay QR Codes API). single_use + fixed_amount: the QR accepts exactly the order total, once.
 * close_by must be 2 min – 2 h in the future.
 */
export const createUpiQr = ({ amount, orderNumber, expiresAt }) =>
  rzp("POST", "/payments/qr_codes", {
    type: "upi_qr", name: `Order ${orderNumber}`, usage: "single_use", fixed_amount: true,
    payment_amount: Math.round(amount * 100), description: `Berry Blush order ${orderNumber}`,
    close_by: Math.floor(expiresAt / 1000), notes: { order_number: orderNumber },
  });
export const fetchQrPayments = (qrId) => rzp("GET", `/payments/qr_codes/${encodeURIComponent(qrId)}/payments`);
export const closeQr = (qrId) => rzp("POST", `/payments/qr_codes/${encodeURIComponent(qrId)}/close`);

export const refundPayment = (paymentId, amountRupees, notes) =>
  rzp("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: Math.round(amountRupees * 100), notes });

const safeEqual = (a, b) => {
  const A = Buffer.from(String(a)); const B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

// Signature sent to the browser after successful checkout
export function verifyPaymentSignature({ orderId, paymentId, signature }) {
  if (!orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac("sha256", config.razorpay.keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqual(expected, signature);
}

// Signature on webhook calls (uses the separate webhook secret)
export function verifyWebhookSignature(rawBody, signature) {
  if (!config.razorpay.webhookSecret || !signature) return false;
  const expected = crypto.createHmac("sha256", config.razorpay.webhookSecret).update(rawBody).digest("hex");
  return safeEqual(expected, signature);
}

export const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

export const mapProduct = (p) => {
  if (!p) return null;
  const images = parse(p.images, []);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category,
    price: p.price,
    mrp: p.mrp,
    discountPercent: p.mrp > p.price ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0,
    images,
    image: images[0] || "",
    hoverImage: images[1] || images[0] || "",
    description: p.description || "",
    details: p.details || "",
    includes: parse(p.includes, []),
    occasion: p.occasion || "",
    badge: p.badge || "",
    sku: p.sku || "",
    hsn: p.hsn || "",
    weightGrams: p.weight_grams || null,
    stock: p.stock,
    inStock: p.stock > 0,
    tags: (p.tags || "").split(",").map(t => t.trim()).filter(Boolean),
    // rating & reviews are aggregates of approved customer reviews (kept up to date by lib/reviews.js)
    rating: p.rating || 0,
    reviews: p.reviews || 0,
    isBestSeller: !!p.is_best_seller,
    isTrending: !!p.is_trending,
    highlight: !!p.highlight,
    highlightBadge: p.highlight ? (p.highlight_badge || "Special Collection") : "",
    isActive: !!p.is_active,
    sortOrder: p.sort_order,
    createdAt: p.created_at,
  };
};

export const mapCategory = (c) => c && ({
  id: c.id,
  slug: c.slug,
  name: c.name,
  description: c.description || "",
  image: c.image || "",
  hoverImage: c.hover_image || c.image || "",
  sortOrder: c.sort_order,
  showInMenu: !!c.show_in_menu,
  isActive: !!c.is_active,
  highlight: !!c.highlight,
  highlightBadge: c.highlight ? (c.highlight_badge || "Featured") : "",
  productCount: c.product_count,
});

export const mapAddress = (a) => a && ({
  id: a.id, name: a.name, phone: a.phone, house: a.house, street: a.street, landmark: a.landmark || "",
  city: a.city, state: a.state, pincode: a.pincode, isDefault: !!a.is_default,
});

export const mapUser = (u, extra = {}) => ({
  id: u.id, name: u.name, email: u.email || "", phone: u.phone || "",
  emailVerified: !!u.email_verified, phoneVerified: !!u.phone_verified,
  hasPassword: !!u.password, role: u.role,
  marketingEmail: !!u.marketing_email, marketingWhatsapp: !!u.marketing_whatsapp,
  createdAt: u.created_at, ...extra,
});

export const mapOrder = (o, items = [], events = [], extra = {}) => o && ({
  id: o.id,
  orderNumber: o.order_number,
  accessToken: o.access_token,
  userId: o.user_id,
  customer: { name: o.customer_name, email: o.email || "", phone: o.phone },
  address: { line1: o.address_line1, line2: o.address_line2 || "", landmark: o.landmark || "", city: o.city, state: o.state, pincode: o.pincode },
  notes: o.notes || "",
  subtotal: o.subtotal,
  discount: o.discount,
  couponCode: o.coupon_code || "",
  voucherCode: o.voucher_code || "",
  voucherDiscount: o.voucher_discount || 0,
  giftWrap: !!o.gift_wrap,
  giftMessage: o.gift_message || "",
  giftFee: o.gift_fee || 0,
  shippingFee: o.shipping_fee,
  codFee: o.cod_fee,
  total: o.total,
  paymentMethod: o.payment_method,
  paymentStatus: o.payment_status,
  razorpayOrderId: o.razorpay_order_id || "",
  razorpayPaymentId: o.razorpay_payment_id || "",
  razorpayQrId: o.razorpay_qr_id || "",
  status: o.status,
  courier: o.courier || "",
  trackingNumber: o.tracking_number || o.awb_code || "",
  trackingUrl: o.tracking_url || "",
  whatsappUpdates: !!o.whatsapp_updates,
  invoiceNumber: o.invoice_number || "",
  invoiceDate: o.invoice_date || "",
  cancelReason: o.cancel_reason || "",
  cancelledBy: o.cancelled_by || "",
  deliveredAt: o.delivered_at || null,
  shipment: {
    srOrderId: o.sr_order_id || "", shipmentId: o.sr_shipment_id || "", awb: o.awb_code || "",
    courierCompanyId: o.courier_company_id || "", labelUrl: o.label_url || "", manifestUrl: o.manifest_url || "",
    status: o.sr_status || "", statusCode: o.sr_status_code || "", syncState: o.sr_sync_state || "none",
    error: o.sr_error || "", attempts: o.sr_attempts || 0, syncedAt: o.sr_synced_at || null, pickupScheduledAt: o.pickup_scheduled_at || null,
  },
  adminNote: o.admin_note,
  createdAt: o.created_at,
  updatedAt: o.updated_at,
  items: items.map(i => ({ id: i.id, productId: i.product_id, name: i.name, image: i.image, price: i.price, qty: i.qty, sku: i.sku || "", hsn: i.hsn || "" })),
  events: events.map(e => ({ status: e.status, note: e.note || "", at: e.created_at, source: e.source || "" })),
  ...extra,
});

// Strip internal fields before sending an order to the customer who owns it
export const publicOrder = (o) => {
  if (!o) return o;
  // eslint-disable-next-line no-unused-vars
  const { adminNote, razorpayOrderId, razorpayQrId, userId, shipment, events, ...rest } = o;
  return {
    ...rest,
    events: (events || []).filter(e => e.source !== "admin_private").map(({ source, ...e }) => e), // eslint-disable-line no-unused-vars
    shipment: { awb: shipment?.awb || "", status: shipment?.status || "" },
  };
};

export const slugify = (s) =>
  String(s || "").toLowerCase().trim().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

export const maskPhone = (p) => (p ? String(p).replace(/^(\d{2})\d+(\d{2})$/, "$1******$2") : "");
export const maskEmail = (e) => (e ? String(e).replace(/^(.)[^@]*(@.*)$/, "$1***$2") : "");

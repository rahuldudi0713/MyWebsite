import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Printer, AlertTriangle } from "lucide-react";
import { api, img } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { fmtDate, METHOD_LABEL, PAYMENT_LABEL } from "../lib/format";
import { PageLoader } from "../components/ui";

const r2 = (n) => Math.round(n * 100) / 100;
const money = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CSS = `
  @page { size: A4; margin: 12mm; }
  .doc { max-width: 190mm; margin: 0 auto; background: #fff; color: #1f1720; font-family: Poppins, Arial, sans-serif; font-size: 11.5px; line-height: 1.45; }
  .doc table { width: 100%; border-collapse: collapse; }
  .doc th, .doc td { border: 1px solid #d9cdd6; padding: 6px 7px; vertical-align: top; }
  .doc th { background: #f6eef4; text-align: left; font-weight: 600; font-size: 10.5px; text-transform: uppercase; letter-spacing: .04em; }
  .doc .num { text-align: right; white-space: nowrap; }
  .doc .box { border: 1px solid #d9cdd6; border-radius: 6px; padding: 8px 10px; }
  .doc h1 { font-size: 20px; font-weight: 700; letter-spacing: .06em; }
  @media print { body { background: #fff !important; } .no-print { display: none !important; } .doc { max-width: none; } }
`;

function Header({ seller, title, sub }) {
  return (
    <div className="flex items-start justify-between gap-6 pb-4 border-b-2 border-[#4a1d4f]">
      <div>
        <img src="/images/brand/logo-wide.png" alt="" style={{ height: 46 }} />
        <p style={{ fontWeight: 700, marginTop: 6 }}>{seller.name}</p>
        <p style={{ whiteSpace: "pre-line", maxWidth: 280 }}>{seller.address}</p>
        {seller.gstin && <p><b>GSTIN:</b> {seller.gstin}</p>}
        <p>{seller.phone}{seller.email ? ` · ${seller.email}` : ""}</p>
      </div>
      <div style={{ textAlign: "right" }}>
        <h1>{title}</h1>
        {sub}
      </div>
    </div>
  );
}

const addrLines = (o) => [o.customer.name, o.address.line1, [o.address.line2, o.address.landmark && `Near ${o.address.landmark}`].filter(Boolean).join(", "), `${o.address.city}, ${o.address.state} – ${o.address.pincode}`, `Mobile: ${o.customer.phone}`].filter(Boolean);

function Invoice({ order: o, seller }) {
  const registered = Boolean(seller.gstin) && seller.gstRate > 0;
  const rate = registered ? seller.gstRate / 100 : 0;
  const intra = registered && seller.state && seller.state.toLowerCase() === o.address.state.toLowerCase();
  const disc = (o.discount || 0) + (o.voucherDiscount || 0);
  const lines = o.items.map(i => {
    const gross = i.price * i.qty;
    const share = o.subtotal ? (disc * gross) / o.subtotal : 0;
    const net = gross - share;
    const taxable = r2(net / (1 + rate));
    return { ...i, gross, share: r2(share), taxable, tax: r2(net - taxable) };
  });
  const charges = [["Shipping charges", o.shippingFee], ["Gift packaging", o.giftFee], ["COD handling", o.codFee]].filter(([, v]) => v > 0).map(([label, v]) => {
    const taxable = r2(v / (1 + rate));
    return { label, amount: v, taxable, tax: r2(v - taxable) };
  });
  const taxableTotal = r2([...lines, ...charges].reduce((a, x) => a + x.taxable, 0));
  const taxTotal = r2(o.total - taxableTotal);
  return (
    <div className="doc p-6">
      <Header seller={seller} title={registered ? "TAX INVOICE" : "INVOICE"} sub={<>
        <p><b>Invoice no:</b> {o.invoiceNumber}</p>
        <p><b>Invoice date:</b> {o.invoiceDate ? fmtDate(o.invoiceDate) : fmtDate(new Date().toISOString())}</p>
        <p><b>Order ID:</b> {o.orderNumber}</p>
        <p><b>Order date:</b> {fmtDate(o.createdAt)}</p>
      </>} />
      <div className="grid grid-cols-2 gap-4 my-4">
        <div className="box"><p style={{ fontWeight: 700, marginBottom: 4 }}>Bill to</p>{addrLines(o).map((l, i) => <p key={i}>{l}</p>)}{o.customer.email && <p>{o.customer.email}</p>}</div>
        <div className="box"><p style={{ fontWeight: 700, marginBottom: 4 }}>Ship to</p>{addrLines(o).map((l, i) => <p key={i}>{l}</p>)}<p style={{ marginTop: 4 }}><b>Place of supply:</b> {o.address.state}</p></div>
      </div>
      <table>
        <thead><tr><th>#</th><th>Item</th><th>SKU</th>{registered && <th>HSN</th>}<th className="num">Qty</th><th className="num">Unit price</th><th className="num">Discount</th><th className="num">Taxable value</th>{registered && <th className="num">{intra ? `CGST ${seller.gstRate / 2}% + SGST ${seller.gstRate / 2}%` : `IGST ${seller.gstRate}%`}</th>}<th className="num">Amount</th></tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.id}><td>{i + 1}</td><td>{l.name}</td><td>{l.sku || "—"}</td>{registered && <td>{l.hsn || "—"}</td>}<td className="num">{l.qty}</td><td className="num">{money(l.price)}</td><td className="num">{l.share ? `− ${money(l.share)}` : "—"}</td><td className="num">{money(l.taxable)}</td>{registered && <td className="num">{money(l.tax)}</td>}<td className="num">{money(l.gross - l.share)}</td></tr>
          ))}
          {charges.map(c => (
            <tr key={c.label}><td /><td colSpan={registered ? 5 : 4}>{c.label}</td><td className="num">—</td><td className="num">{money(c.taxable)}</td>{registered && <td className="num">{money(c.tax)}</td>}<td className="num">{money(c.amount)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="grid grid-cols-[1fr_260px] gap-4 mt-4">
        <div>
          <p><b>Payment method:</b> {METHOD_LABEL[o.paymentMethod]}</p>
          <p><b>Payment status:</b> {o.paymentMethod === "cod" && o.paymentStatus !== "paid" ? "To be collected on delivery" : PAYMENT_LABEL[o.paymentStatus]}</p>
          {o.razorpayPaymentId && <p><b>Transaction ref:</b> {o.razorpayPaymentId}</p>}
          {o.couponCode && <p><b>Coupon:</b> {o.couponCode} (− {money(o.discount)})</p>}
          {o.voucherCode && <p><b>BerryClub voucher:</b> {o.voucherCode} (− {money(o.voucherDiscount)})</p>}
          {!registered && <p style={{ marginTop: 8, color: "#6b5a68" }}>{seller.gstin ? "GST rate not configured — tax not itemised." : "The seller is not registered under GST. No GST has been charged on this invoice."}</p>}
          {registered && <p style={{ marginTop: 8, color: "#6b5a68" }}>Prices are inclusive of GST. Tax shown is included in the amounts above.</p>}
        </div>
        <table>
          <tbody>
            <tr><td>Items (MRP-discounted)</td><td className="num">{money(o.subtotal)}</td></tr>
            {disc > 0 && <tr><td>Discounts</td><td className="num">− {money(disc)}</td></tr>}
            {charges.map(c => <tr key={c.label}><td>{c.label}</td><td className="num">{money(c.amount)}</td></tr>)}
            <tr><td>Taxable value</td><td className="num">{money(taxableTotal)}</td></tr>
            {registered && (intra
              ? <><tr><td>CGST</td><td className="num">{money(taxTotal / 2)}</td></tr><tr><td>SGST</td><td className="num">{money(taxTotal - r2(taxTotal / 2))}</td></tr></>
              : <tr><td>IGST</td><td className="num">{money(taxTotal)}</td></tr>)}
            <tr><td style={{ fontWeight: 700, fontSize: 13 }}>Invoice total</td><td className="num" style={{ fontWeight: 700, fontSize: 13 }}>{money(o.total)}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="flex justify-between items-end mt-10">
        <p style={{ color: "#6b5a68" }}>{seller.footer}</p>
        <div style={{ textAlign: "center" }}><div style={{ borderTop: "1px solid #999", width: 180, marginBottom: 2 }} /><p>Authorised signatory · {seller.name}</p></div>
      </div>
      <p style={{ marginTop: 18, fontSize: 10, color: "#8a7787", textAlign: "center" }}>This is a computer-generated invoice.</p>
    </div>
  );
}

function PackingSlip({ order: o, seller }) {
  return (
    <div className="doc p-6">
      <Header seller={seller} title="PACKING SLIP" sub={<>
        <p><b>Order ID:</b> {o.orderNumber}</p>
        <p><b>Order date:</b> {fmtDate(o.createdAt)}</p>
        <p><b>Payment:</b> {o.paymentMethod === "cod" ? `COD — collect ${money(o.total)}` : "Prepaid"}</p>
        {o.shipment?.awb && <p><b>AWB:</b> {o.shipment.awb} ({o.courier})</p>}
      </>} />
      <div className="grid grid-cols-2 gap-4 my-4">
        <div className="box"><p style={{ fontWeight: 700, marginBottom: 4 }}>Deliver to</p>{addrLines(o).map((l, i) => <p key={i} style={i === 0 ? { fontWeight: 600, fontSize: 13 } : undefined}>{l}</p>)}</div>
        <div className="box"><p style={{ fontWeight: 700, marginBottom: 4 }}>Ship from (seller / warehouse)</p><p>{seller.name}</p><p style={{ whiteSpace: "pre-line" }}>{seller.address}</p><p>{seller.phone}</p></div>
      </div>
      <table>
        <thead><tr><th style={{ width: 28 }}>#</th><th style={{ width: 60 }}>Image</th><th>Product</th><th>SKU</th><th>Variant</th><th className="num">Qty</th><th style={{ width: 50 }}>Packed ✓</th></tr></thead>
        <tbody>
          {o.items.map((i, n) => (
            <tr key={i.id}><td>{n + 1}</td><td><img src={img(i.image)} alt="" style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 4 }} /></td><td>{i.name}</td><td>{i.sku || "—"}</td><td>—</td><td className="num" style={{ fontSize: 14, fontWeight: 700 }}>{i.qty}</td><td /></tr>
          ))}
          <tr><td colSpan={5} className="num"><b>Total units</b></td><td className="num" style={{ fontWeight: 700 }}>{o.items.reduce((a, i) => a + i.qty, 0)}</td><td /></tr>
        </tbody>
      </table>
      {(o.giftWrap || o.notes) && (
        <div className="box mt-4" style={{ borderColor: "#c5a059", background: "#fdf9f3" }}>
          {o.giftWrap && <p><b>🎁 GIFT PACKAGING</b> — wrap this order and do NOT include prices or the invoice inside.</p>}
          {o.giftMessage && <p style={{ marginTop: 4 }}><b>Gift message card:</b> “{o.giftMessage}”</p>}
          {o.notes && <p style={{ marginTop: 4 }}><b>Customer instructions:</b> {o.notes}</p>}
        </div>
      )}
      <p style={{ marginTop: 24, color: "#6b5a68" }}>Thank you for shopping with {seller.storeName || seller.name}! Questions? {seller.phone}{seller.email ? ` · ${seller.email}` : ""}</p>
    </div>
  );
}

export default function PrintDoc() {
  const { kind, id } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useTitle(kind === "invoice" ? "Invoice" : "Packing slip");
  useEffect(() => {
    if (kind === "invoice") api(`/admin/orders/${id}/invoice`, { method: "POST" }).then(setData).catch(e => setErr(e.message));
    else Promise.all([api(`/admin/orders/${id}`), api("/admin/settings")]).then(([order, s]) => setData({
      order, seller: { name: s.legal_business_name || s.store_name, storeName: s.store_name, address: s.store_address, state: s.store_state, gstin: s.gstin, email: s.store_email, phone: s.store_phone },
    })).catch(e => setErr(e.message));
  }, [kind, id]);
  if (err) return <div className="p-10 text-center text-rose-600">{err}</div>;
  if (!data) return <PageLoader />;
  const missing = kind === "invoice" && (!data.seller.address || !data.seller.name);
  return (
    <div className="min-h-screen bg-[#efe7ee] py-6 print:py-0 print:bg-white">
      <style>{CSS}</style>
      <div className="no-print max-w-[190mm] mx-auto mb-4 flex flex-wrap gap-2 items-center justify-between px-2">
        <p className="text-sm text-muted">{kind === "invoice" ? "Invoice" : "Packing slip"} · {data.order.orderNumber}</p>
        <div className="flex gap-2"><button onClick={() => window.print()} className="btn btn-dark btn-sm"><Printer size={15} /> Print / Save as PDF</button><button onClick={() => window.close()} className="btn btn-sm bg-white ring-1 ring-line">Close</button></div>
      </div>
      {missing && <p className="no-print max-w-[190mm] mx-auto mb-3 text-sm text-amber-800 bg-amber-50 rounded-lg p-3 flex gap-2"><AlertTriangle size={16} /> Add your legal business name and address in Admin → Settings → Invoices.</p>}
      <div className="shadow-lg print:shadow-none mx-auto max-w-[190mm] bg-white">
        {kind === "invoice" ? <Invoice {...data} /> : <PackingSlip {...data} />}
      </div>
    </div>
  );
}

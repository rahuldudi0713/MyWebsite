import fs from "fs";

export const clean = (v, max = 300) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "")) && String(v).length <= 120;
export const normEmail = (v) => clean(v, 120).toLowerCase();
export const normPhone = (v) => {
  const d = String(v || "").replace(/\D/g, "");
  const ten = d.length > 10 ? d.slice(-10) : d;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
};
export const isPincode = (v) => /^[1-9]\d{5}$/.test(String(v || "").trim());
export const int = (v, d = 0) => (v === "" || v == null || !Number.isFinite(Number(v)) ? d : Math.round(Number(v)));
export const flag = (v) => (v === true || v === "true" || v === 1 || v === "1" ? 1 : 0);
export const isHttpsUrl = (v) => /^https:\/\/[^\s<>"']+$/i.test(String(v || ""));
// Internal link ("/category/x") or https URL — never javascript:/data: etc.
export const safeLink = (v) => {
  const s = clean(v, 500);
  if (!s) return "";
  if (/^\/(?!\/)[^\s<>"']*$/.test(s) || isHttpsUrl(s)) return s;
  return "";
};
// Image/video reference: our own upload, a site asset, or https
export const safeMedia = (v) => {
  const s = clean(v, 500);
  if (!s) return "";
  if (/^\/(uploads|images|SocialVideo)\/[\w\-./]+$/.test(s) && !s.includes("..")) return s;
  if (isHttpsUrl(s)) return s;
  return "";
};

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
  "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

/** Validates a delivery address object; returns { address } or { error } */
export function readAddress(a = {}) {
  const address = {
    name: clean(a.name, 80), phone: normPhone(a.phone), house: clean(a.house, 120), street: clean(a.street, 160),
    landmark: clean(a.landmark, 120), city: clean(a.city, 80), state: clean(a.state, 80), pincode: clean(a.pincode, 6),
  };
  if (!address.name) return { error: "Please enter the full name" };
  if (!address.phone) return { error: "Please enter a valid 10-digit mobile number" };
  if (!address.house) return { error: "Please enter the house / flat number" };
  if (!address.street) return { error: "Please enter the street / locality" };
  if (!address.city) return { error: "Please enter the city" };
  if (!INDIAN_STATES.includes(address.state)) return { error: "Please select the state" };
  if (!isPincode(address.pincode)) return { error: "Please enter a valid 6-digit PIN code" };
  return { address };
}

// ─── Upload content checks (never trust the browser's file type) ─────
const SIGS = {
  jpg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  webp: (b) => b.slice(0, 4).toString("ascii") === "RIFF" && b.slice(8, 12).toString("ascii") === "WEBP",
  gif: (b) => b.slice(0, 6).toString("ascii") === "GIF87a" || b.slice(0, 6).toString("ascii") === "GIF89a",
  avif: (b) => b.slice(4, 8).toString("ascii") === "ftyp" && /^avi[fs]/.test(b.slice(8, 12).toString("ascii")),
  mp4: (b) => b.slice(4, 8).toString("ascii") === "ftyp" && !/^avi[fs]/.test(b.slice(8, 12).toString("ascii")),
  webm: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
};

/** Returns the detected type ("jpg", "png", …) if the file content matches one of `allowed`, else null. */
export function sniffFile(filePath, allowed) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const b = Buffer.alloc(16);
    fs.readSync(fd, b, 0, 16, 0);
    return allowed.find(t => SIGS[t]?.(b)) || null;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

/** Removes uploaded files whose content isn't an allowed type. Returns the good files. */
export function keepValidUploads(files = [], allowed) {
  const ok = [];
  for (const f of files) {
    if (sniffFile(f.path, allowed)) ok.push(f);
    else fs.promises.unlink(f.path).catch(() => {});
  }
  return ok;
}

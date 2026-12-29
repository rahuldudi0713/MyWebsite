// Base URL of the backend. Leave VITE_API_URL empty when the backend serves this site (recommended).
export const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data; }
}

// The login token only identifies a server-side session (which is revoked on logout).
const TOKEN_KEY = "bb_token";
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  window.dispatchEvent(new Event("bb-auth-changed"));
};

export async function api(path, { method = "GET", body, auth = true, raw = false, signal } = {}) {
  const headers = {};
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  if (body && !isForm) headers["Content-Type"] = "application/json";
  const token = auth ? getToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, headers, signal, body: body ? (isForm ? body : JSON.stringify(body)) : undefined });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw new ApiError("Can't reach the server. Please check your internet connection.", 0);
  }
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    // Session ended (logout elsewhere / expired): forget it so no stale account data is shown
    setToken(null);
  }
  if (!res.ok) throw new ApiError(data.error || "Something went wrong", res.status, data);
  return data;
}

// Resolve image URLs (uploaded images are served by the backend under /uploads)
export const img = (url) => {
  if (!url) return "";
  if (/^(https?:)?\/\//.test(url) || url.startsWith("data:")) return url;
  if (url.startsWith("/uploads/")) return API_BASE + url;
  return url;
};

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// Only allow in-site redirects after login (blocks "?next=https://evil.site" and "//evil.site")
export const safeNext = (n) => (typeof n === "string" && /^\/(?!\/)[\w\-/?=&.%]*$/.test(n) ? n : null);

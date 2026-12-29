import { createContext, useContext, useMemo, useState, useCallback, useEffect, useRef } from "react";
import { api } from "../lib/api";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";

/**
 * Cart & wishlist are PER ACCOUNT.
 *  - Logged in: stored on the server, tied to the authenticated account (never read from shared browser storage).
 *  - Guest: kept in this browser under a guest-only key. On login it's merged into that account and the guest copy is cleared.
 *  - On logout / account switch the in-memory state is replaced immediately, so one customer never sees another's items.
 */
const CartContext = createContext(null);
const GUEST_CART = "bb_guest_cart_v3";
const GUEST_WISH = "bb_guest_wishlist_v3";
const LEGACY = ["bb_cart_v2", "bb_wishlist_v2", "bb_checkout_draft"]; // old shared keys that caused the cross-account leak

const read = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (k, v) => { try { v.length ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch { /* ignore */ } };
const snap = (p) => ({ id: p.id, slug: p.slug, name: p.name, price: p.price, mrp: p.mrp, image: p.image, stock: p.stock, category: p.category });
const maxFor = (p) => Math.min(p.stock ?? 20, 20);

export function CartProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const [cart, setCart] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [ready, setReady] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const owner = useRef(null);      // id of the account the state currently belongs to ("guest" or user id)
  const gen = useRef(0);
  const merge = useRef({ uid: null, promise: null });
  const userId = user?.id || null;

  useEffect(() => { try { LEGACY.forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ } }, []);

  // Switch state whenever the logged-in account changes
  useEffect(() => {
    if (authLoading) return;
    const g = ++gen.current;
    setDrawerOpen(false);
    if (!userId) {
      owner.current = "guest";
      merge.current = { uid: null, promise: null };
      setCart(read(GUEST_CART)); setWishlist(read(GUEST_WISH)); setReady(true);
      return;
    }
    // Clear immediately so the previous account's items never flash on screen
    owner.current = userId; setCart([]); setWishlist([]); setReady(false);
    // One merge per login, shared by every re-run of this effect, so a re-render can't race it
    if (merge.current.uid !== userId) {
      merge.current = { uid: userId, promise: (async () => {
        // Take the guest items out of browser storage BEFORE sending, so a reload mid-merge can't add them twice.
        // If a merge fails they are dropped — never kept around where they could merge into a different account later.
        const gc = read(GUEST_CART), gw = read(GUEST_WISH);
        write(GUEST_CART, []); write(GUEST_WISH, []);
        if (gc.length) await api("/account/cart/merge", { method: "POST", body: { items: gc.map(i => ({ id: i.id, qty: i.qty })) } }).catch(() => {});
        if (gw.length) await api("/account/wishlist/merge", { method: "POST", body: { ids: gw.map(i => i.id) } }).catch(() => {});
      })() };
    }
    (async () => {
      try {
        await merge.current.promise;
        const [c, w] = await Promise.all([api("/account/cart"), api("/account/wishlist")]);
        if (g !== gen.current) return;
        setCart(c); setWishlist(w.map(snap));
      } catch { /* session problem → AuthContext will reset */ }
      if (g === gen.current) setReady(true);
    })();
  }, [userId, authLoading]);

  // Server calls apply only if the same account is still active when they return
  const server = useCallback(async (fn, onData) => {
    const g = gen.current;
    try { const d = await fn(); if (g === gen.current) onData(d); }
    catch (e) {
      if (g !== gen.current) return;
      toast?.(e.message, "error");
      try { const [c, w] = await Promise.all([api("/account/cart"), api("/account/wishlist")]); if (g === gen.current) { setCart(c); setWishlist(w.map(snap)); } } catch { /* ignore */ }
    }
  }, [toast]);

  const setGuestCart = useCallback((fn) => setCart(prev => { const n = fn(prev); write(GUEST_CART, n); return n; }), []);
  const setGuestWish = useCallback((fn) => setWishlist(prev => { const n = fn(prev); write(GUEST_WISH, n); return n; }), []);

  const addToCart = useCallback((product, qty = 1, { openDrawer = true } = {}) => {
    const apply = (prev) => {
      const ex = prev.find(i => i.id === product.id);
      if (ex) return prev.map(i => i.id === product.id ? { ...i, ...snap(product), qty: Math.min(i.qty + qty, maxFor(product)) } : i);
      return [...prev, { ...snap(product), qty: Math.min(qty, maxFor(product)) }];
    };
    if (userId) { setCart(apply); server(() => api(`/account/cart/items/${product.id}`, { method: "PUT", body: { qty, mode: "add" } }), setCart); }
    else setGuestCart(apply);
    if (openDrawer) setDrawerOpen(true);
  }, [userId, server, setGuestCart]);

  const updateQty = useCallback((id, qty) => {
    const apply = (prev) => qty < 1 ? prev.filter(i => i.id !== id) : prev.map(i => i.id === id ? { ...i, qty: Math.min(qty, maxFor(i)) } : i);
    if (userId) { setCart(apply); server(() => api(`/account/cart/items/${id}`, { method: "PUT", body: { qty: Math.max(0, qty) } }), setCart); }
    else setGuestCart(apply);
  }, [userId, server, setGuestCart]);

  const removeFromCart = useCallback((id) => {
    if (userId) { setCart(p => p.filter(i => i.id !== id)); server(() => api(`/account/cart/items/${id}`, { method: "DELETE" }), setCart); }
    else setGuestCart(p => p.filter(i => i.id !== id));
  }, [userId, server, setGuestCart]);

  const clearCart = useCallback(() => {
    if (userId) { setCart([]); server(() => api("/account/cart", { method: "DELETE" }), () => {}); }
    else setGuestCart(() => []);
  }, [userId, server, setGuestCart]);

  const reloadCart = useCallback(() => { if (userId) server(() => api("/account/cart"), setCart); }, [userId, server]);

  const isWishlisted = useCallback((id) => wishlist.some(i => i.id === id), [wishlist]);
  const toggleWishlist = useCallback((product) => {
    const on = wishlist.some(i => i.id === product.id);
    const apply = (prev) => on ? prev.filter(i => i.id !== product.id) : [snap(product), ...prev];
    if (userId) { setWishlist(apply); server(() => api(`/account/wishlist/${product.id}`, { method: on ? "DELETE" : "POST" }), (w) => setWishlist(w.map(snap))); }
    else setGuestWish(apply);
    if (!on) toast?.("Saved to your wishlist 💖");
  }, [wishlist, userId, server, setGuestWish, toast]);

  const value = useMemo(() => ({
    cart, addToCart, removeFromCart, updateQty, clearCart, reloadCart, ready,
    wishlist, toggleWishlist, isWishlisted,
    cartCount: cart.reduce((a, i) => a + i.qty, 0),
    cartSubtotal: cart.reduce((a, i) => a + i.price * i.qty, 0),
    drawerOpen, setDrawerOpen,
  }), [cart, wishlist, drawerOpen, ready, addToCart, removeFromCart, updateQty, clearCart, reloadCart, toggleWishlist, isWishlisted]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);

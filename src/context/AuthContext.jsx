import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, getToken, setToken } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const gen = useRef(0);
  const userRef = useRef(null);
  useEffect(() => { userRef.current = user; }, [user]);

  // Loads the account that belongs to the CURRENT token. Older responses are ignored (account switching).
  const loadMe = useCallback(() => {
    const g = ++gen.current;
    if (!getToken()) { setUser(null); setLoading(false); return Promise.resolve(null); }
    if (!userRef.current) setLoading(true);
    return api("/auth/me")
      .then(u => { if (g === gen.current) setUser(u); return u; })
      .catch(() => { if (g === gen.current) setUser(null); return null; })
      .finally(() => { if (g === gen.current) setLoading(false); });
  }, []);

  useEffect(() => {
    loadMe();
    const onChange = () => loadMe();
    // Another tab logged in/out → follow it, so two accounts never mix in one browser
    const onStorage = (e) => { if (e.key === "bb_token") loadMe(); };
    window.addEventListener("bb-auth-changed", onChange);
    window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener("bb-auth-changed", onChange); window.removeEventListener("storage", onStorage); };
  }, [loadMe]);

  const finish = (r) => { userRef.current = r.user; setUser(r.user); setToken(r.token); return r.user; };

  const methods = useCallback(() => api("/auth/methods", { auth: false }), []);
  const sendOtp = (identifier, channel) => api("/auth/otp/send", { method: "POST", body: { identifier, channel }, auth: false });
  const verifyOtp = async (identifier, code, channel) => {
    const r = await api("/auth/otp/verify", { method: "POST", body: { identifier, code, channel }, auth: false });
    if (r.token) return { user: finish(r) };
    return r; // { needsSignup, signupToken }
  };
  const completeSignup = async (payload) => finish(await api("/auth/signup", { method: "POST", body: payload, auth: false }));
  const loginPassword = async (identifier, password) => finish(await api("/auth/login", { method: "POST", body: { identifier, password }, auth: false }));
  // Kept for the admin login screen
  const login = loginPassword;

  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* already gone */ }
    userRef.current = null;
    setUser(null);
    setToken(null);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, methods, sendOtp, verifyOtp, completeSignup, loginPassword, login, logout, refresh: loadMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

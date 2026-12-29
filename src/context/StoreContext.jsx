import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";

const StoreContext = createContext(null);

const FALLBACK = {
  store_name: "Berry Blush", announcement: "", store_email: "", store_phone: "", whatsapp_number: "",
  free_shipping_threshold: "299", shipping_fee: "49", cod_fee: "50", return_window_days: "7", dispatch_days: "1–2", delivery_days: "4–7",
  gift_wrap_enabled: "true", gift_wrap_fee: "30", berryclub_tagline: "", berryclub_welcome_coupon: "",
};

// Campaign colours → CSS variables used by Tailwind (bg-berry, text-plum …). No campaign → brand defaults.
const THEME_VARS = { primary: "--color-berry", primaryDark: "--color-berry-dark", accent: "--color-gold", soft: "--color-blush", dark: "--color-plum" };
function applyTheme(theme) {
  const root = document.documentElement;
  for (const v of Object.values(THEME_VARS)) root.style.removeProperty(v);
  if (!theme) return;
  for (const [k, v] of Object.entries(THEME_VARS)) if (/^#[0-9a-f]{6}$/i.test(theme[k] || "")) root.style.setProperty(v, theme[k]);
}

export function StoreProvider({ children }) {
  const [settings, setSettings] = useState(FALLBACK);
  const [categories, setCategories] = useState([]);
  const [razorpayKeyId, setRazorpayKeyId] = useState("");
  const [payments, setPayments] = useState({ online: false, upiQr: false });
  const [rewards, setRewards] = useState(null);
  const [welcomeCoupon, setWelcomeCoupon] = useState(null);
  const [states, setStates] = useState([]);
  const [liveCampaign, setLiveCampaign] = useState(null);
  const [preview, setPreview] = useState(null); // admin preview of an unpublished campaign
  const [ready, setReady] = useState(false);

  const refresh = () =>
    Promise.all([api("/config", { auth: false }), api("/categories", { auth: false })]).then(([cfg, cats]) => {
      setSettings({ ...FALLBACK, ...cfg.settings });
      setRazorpayKeyId(cfg.razorpayKeyId);
      setPayments(cfg.payments || { online: false, upiQr: false });
      setRewards(cfg.rewards || null);
      setWelcomeCoupon(cfg.welcomeCoupon || null);
      setStates(cfg.states || []);
      setLiveCampaign(cfg.campaign || null);
      setCategories(cats);
    }).catch(() => {}).finally(() => setReady(true));

  useEffect(() => { refresh(); }, []);
  // Re-check the campaign every 10 minutes so scheduled campaigns start/stop without a reload
  useEffect(() => { const t = setInterval(() => api("/config", { auth: false }).then(c => setLiveCampaign(c.campaign || null)).catch(() => {}), 10 * 60 * 1000); return () => clearInterval(t); }, []);

  const campaign = preview || liveCampaign;
  useEffect(() => { applyTheme(campaign?.theme); }, [campaign]);

  const value = useMemo(() => ({ settings, categories, razorpayKeyId, payments, rewards, welcomeCoupon, states, ready, refresh, campaign, isPreview: !!preview, setPreview }),
    [settings, categories, razorpayKeyId, payments, rewards, welcomeCoupon, states, ready, campaign, preview]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export const useStore = () => useContext(StoreContext);

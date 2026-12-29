import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, useLocation, Outlet, useSearchParams } from "react-router-dom";
import { StoreProvider, useStore } from "./context/StoreContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { api } from "./lib/api";
import { CartProvider } from "./context/CartContext";
import { ToastProvider } from "./context/ToastContext";
import Header, { AnnouncementBar } from "./components/layout/Header";
import Footer, { WhatsAppButton } from "./components/layout/Footer";
import CartDrawer from "./components/layout/CartDrawer";
import { PageLoader } from "./components/ui";
import Home from "./pages/Home";
import Shop from "./pages/Shop";
import ProductDetail from "./pages/ProductDetail";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import OrderSuccess from "./pages/OrderSuccess";
import TrackOrder from "./pages/TrackOrder";
import Account from "./pages/Account";
import Wishlist from "./pages/Wishlist";
import { About, Contact, FAQ, Policy, NotFound } from "./pages/Info";

const AdminApp = lazy(() => import("./admin/AdminApp"));

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) { const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" }), 400); return () => clearTimeout(t); }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

// Admins can preview an unpublished campaign: /?preview_campaign=ID (opened from Admin → Campaigns)
function CampaignPreview() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { setPreview } = useStore();
  const id = params.get("preview_campaign");
  useEffect(() => {
    if (!id || user?.role !== "admin") return;
    api(`/admin/campaigns/${encodeURIComponent(id)}`).then(setPreview).catch(() => {});
  }, [id, user, setPreview]);
  return null;
}

function PageTransition({ children }) {
  const { pathname } = useLocation();
  return <div key={pathname} className="page-enter">{children}</div>;
}

function StoreLayout() {
  return (
    <>
      <AnnouncementBar />
      <Header />
      <main className="min-h-[60vh]"><PageTransition><Outlet /></PageTransition></main>
      <Footer />
      <CartDrawer />
      <WhatsAppButton />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <StoreProvider>
        <AuthProvider>
          <CartProvider>
            <ScrollToTop />
            <CampaignPreview />
            <Routes>
              <Route path="/admin/*" element={<Suspense fallback={<PageLoader />}><AdminApp /></Suspense>} />
              <Route element={<StoreLayout />}>
                <Route path="/" element={<Home />} />
                <Route path="/shop" element={<Shop />} />
                <Route path="/category/:slug" element={<Shop />} />
                <Route path="/gifts" element={<Shop />} />
                <Route path="/product/:slug" element={<ProductDetail />} />
                <Route path="/cart" element={<Cart />} />
                <Route path="/checkout" element={<Checkout />} />
                <Route path="/order/:orderNumber" element={<OrderSuccess />} />
                <Route path="/track-order" element={<TrackOrder />} />
                <Route path="/account" element={<Account />} />
                <Route path="/profile" element={<Account />} />
                <Route path="/wishlist" element={<Wishlist />} />
                <Route path="/about" element={<About />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/faq" element={<FAQ />} />
                <Route path="/shipping-policy" element={<Policy type="shipping" />} />
                <Route path="/returns" element={<Policy type="returns" />} />
                <Route path="/refund-policy" element={<Policy type="returns" />} />
                <Route path="/privacy-policy" element={<Policy type="privacy" />} />
                <Route path="/terms" element={<Policy type="terms" />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </CartProvider>
        </AuthProvider>
      </StoreProvider>
    </ToastProvider>
  );
}

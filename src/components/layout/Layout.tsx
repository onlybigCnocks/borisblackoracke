import { ReactNode, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { isDemoMode } from "@/lib/demo-session";
import Header from "./Header";
import Footer from "./Footer";
import CryptoCheckoutModal from "@/components/CryptoCheckoutModal";

const Layout = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  const [demo, setDemo] = useState(isDemoMode);
  useEffect(() => {
    const sync = () => setDemo(isDemoMode());
    window.addEventListener("boris-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("boris-auth-change", sync); window.removeEventListener("storage", sync); };
  }, []);
  return <div className="site-readable min-h-screen bg-background">
    <div className="film-grain" />
    <Header />
    <div className="pt-16">{children}</div>
    <Footer />
    {!demo && location.pathname !== "/demo" && <CryptoCheckoutModal />}
  </div>;
};
export default Layout;

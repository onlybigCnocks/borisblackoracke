import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import Layout from "./components/layout/Layout";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import DemoBlackbox from "./pages/DemoBlackbox";
import { isDemoMode } from "./lib/demo-session";

const Pricing = lazy(() => import("./pages/Pricing"));
const About = lazy(() => import("./pages/About"));
const Market = lazy(() => import("./pages/Market"));
const Report = lazy(() => import("./pages/Report"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const Loading = () => (
  <div className="flex min-h-screen items-center justify-center">
    <span className="font-mono text-sm text-muted-foreground">Loading...</span>
  </div>
);

function DemoRouteGuard({children}: {children: React.ReactNode}) {
  const location = useLocation();
  const [demo, setDemo] = useState(isDemoMode);
  useEffect(() => {
    const sync = () => setDemo(isDemoMode());
    window.addEventListener("boris-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("boris-auth-change", sync); window.removeEventListener("storage", sync); };
  }, []);
  if (demo && !["/demo", "/auth", "/about"].includes(location.pathname)) return <Navigate to="/demo" replace />;
  return children;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Layout>
          <Suspense fallback={<Loading />}>
            <DemoRouteGuard><Routes>
              <Route path="/" element={<Index />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/about" element={<About />} />
              <Route path="/market" element={<Market />} />
              <Route path="/report/:id" element={<Report />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/demo" element={<DemoBlackbox />} />
              <Route path="*" element={<NotFound />} />
            </Routes></DemoRouteGuard>
          </Suspense>
        </Layout>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;

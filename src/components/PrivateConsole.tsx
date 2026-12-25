import { useEffect, useRef, useState } from "react";
import { apiGetMe, authHeaders, getSavedToken } from "@/lib/auth";
const API = import.meta.env.VITE_API_URL || "https://api.black-oracle.com";
export default function PrivateConsole() {
  const [allowed, setAllowed] = useState(false);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const id = ++generation.current;
      setAllowed(false); setOpened(false); setError("");
      const token = getSavedToken();
      if (!token) return;
      try {
        const { user } = await apiGetMe();
        if (active && id === generation.current && token === getSavedToken()) setAllowed(!user.is_demo && user.capabilities?.private_console === true);
      } catch { /* No private UI on failed identity refresh. */ }
    };
    void refresh();
    window.addEventListener("boris-auth-change", refresh);
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => { active = false; ++generation.current; window.clearInterval(timer); window.removeEventListener("boris-auth-change", refresh); window.removeEventListener("focus", refresh); };
  }, []);
  async function open() {
    const id = generation.current;
    const token = getSavedToken();
    setBusy(true); setError("");
    try {
      const response = await fetch(`${API}/api/private-admin/session`, { method: "POST", headers: authHeaders(), credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Private session unavailable");
      if (id === generation.current && token === getSavedToken()) setOpened(true);
    } catch { if (id === generation.current) setError("Private console unavailable"); }
    finally { setBusy(false); }
  }
  if (!allowed) return null;
  return <section className="my-4 space-y-3">
    <button type="button" className="btn-action rounded-xl px-4 py-2" disabled={busy} onClick={() => opened ? setOpened(false) : void open()}>{opened ? "Close private console" : "Private console"}</button>
    {error && <p role="alert">{error}</p>}
    {opened && <iframe title="Private console" src={`${API}/api/private-admin/`} referrerPolicy="no-referrer" className="h-[85vh] w-full rounded-xl border border-border" />}
  </section>;
}

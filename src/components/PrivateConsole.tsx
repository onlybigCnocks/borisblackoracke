import { useEffect, useRef, useState } from "react";
import { apiGetMe, authHeaders, getSavedToken } from "@/lib/auth";
const API = import.meta.env.VITE_API_URL || "https://api.black-oracle.com";
export default function PrivateConsole() {
  const [allowed, setAllowed] = useState(false);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const identity = useRef(getSavedToken());
  const authorized = useRef(false);
  const mounted = useRef(false);
  const opening = useRef(false);
  const openAttempt = useRef(0);
  const authorityEpoch = useRef(0);
  useEffect(() => {
    mounted.current = true;
    const revoke = () => {
      ++authorityEpoch.current;
      authorized.current = false;
      setAllowed(false); setOpened(false);
    };
    const refresh = async () => {
      const id = ++generation.current;
      const token = getSavedToken();
      if (token !== identity.current) {
        identity.current = token;
        revoke();
      }
      if (!token) { revoke(); return; }
      try {
        const { user } = await apiGetMe();
        if (!mounted.current || id !== generation.current || token !== getSavedToken()) return;
        const permitted = !user.is_demo && user.capabilities?.private_console === true;
        authorized.current = permitted;
        setAllowed(permitted);
        if (!permitted) revoke();
        // Successful revalidation of the same identity must retain the iframe
        // node, including its in-progress private navigation and tool state.
      } catch {
        if (mounted.current && id === generation.current) revoke();
      }
    };
    void refresh();
    window.addEventListener("boris-auth-change", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      mounted.current = false; ++generation.current; ++authorityEpoch.current; ++openAttempt.current;
      window.clearInterval(timer);
      window.removeEventListener("boris-auth-change", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  async function open() {
    if (opening.current || !authorized.current) return;
    opening.current = true;
    const attempt = ++openAttempt.current;
    const epoch = authorityEpoch.current;
    const token = getSavedToken();
    setBusy(true); setError("");
    try {
      const response = await fetch(`${API}/api/private-admin/session`, { method: "POST", headers: authHeaders(), credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Private session unavailable");
      if (mounted.current && attempt === openAttempt.current && epoch === authorityEpoch.current && authorized.current && token === getSavedToken()) setOpened(true);
    } catch {
      if (mounted.current && attempt === openAttempt.current && token === getSavedToken()) setError("Private console unavailable");
    } finally {
      opening.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  if (!allowed) return null;
  return <section className="my-4 space-y-3">
    <button type="button" className="btn-action rounded-xl px-4 py-2" disabled={busy} onClick={() => opened ? setOpened(false) : void open()}>{opened ? "Close private console" : "Private console"}</button>
    {error && <p role="alert">{error}</p>}
    {opened && <iframe title="Private console" src={`${API}/api/private-admin/`} referrerPolicy="no-referrer" className="h-[85vh] w-full rounded-xl border border-border" />}
  </section>;
}

import { useEffect, useRef, useState } from "react";
import { apiGetMe, authHeaders, getSavedToken } from "@/lib/auth";
const API = import.meta.env.VITE_API_URL || "https://api.black-oracle.com";
const denied = (error: unknown) => [401, 403, 404].includes((error as { status?: number })?.status || 0);
export default function PrivateConsole() {
  const [allowed, setAllowed] = useState(false);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [suspended, setSuspended] = useState(false);
  const identity = useRef(getSavedToken());
  const authorized = useRef(false);
  const mounted = useRef(false);
  const opening = useRef(false);
  const authorityEpoch = useRef(0);
  const openedRef = useRef(false);
  const renewedAt = useRef(0);
  const refreshRef = useRef<() => void>(() => {});
  const revoke = () => {
    ++authorityEpoch.current; authorized.current = false; openedRef.current = false;
    setAllowed(false); setOpened(false); setSuspended(false);
  };
  async function enter(signal: AbortSignal) {
    const response = await fetch(`${API}/api/private-admin/session`, {
      method: "POST", headers: authHeaders(), credentials: "include", cache: "no-store", signal,
    });
    if (!response.ok) throw Object.assign(new Error("Private session unavailable"), { status: response.status });
  }
  useEffect(() => {
    mounted.current = true;
    let generation = 0;
    let current: AbortController | undefined;
    let retry: number | undefined;
    const refresh = async () => {
      const token = getSavedToken();
      if (token !== identity.current) { identity.current = token; revoke(); }
      if (!token) { ++generation; current?.abort(); revoke(); return; }
      current?.abort(); window.clearTimeout(retry);
      const controller = new AbortController(); current = controller;
      const id = ++generation;
      const timer = window.setTimeout(() => controller.abort(), 10000);
      const valid = () => mounted.current && id === generation && token === getSavedToken();
      try {
        const { user } = await apiGetMe({ strict: true, signal: controller.signal });
        if (!valid()) return;
        if (user.is_demo || user.capabilities?.private_console !== true) { revoke(); return; }
        if (openedRef.current && Date.now() - renewedAt.current >= 300000) {
          await enter(controller.signal);
          if (!valid()) return;
          renewedAt.current = Date.now();
        }
        authorized.current = true; setAllowed(true); setSuspended(false); setError("");
      } catch (err) {
        if (!valid()) return;
        if (denied(err)) { revoke(); setError("Private access expired or revoked"); }
        else {
          authorized.current = false;
          setSuspended(true); setError("Связь с приватной консолью потеряна. Перепроверяем доступ…");
          retry = window.setTimeout(() => void refresh(), 5000);
        }
      } finally { window.clearTimeout(timer); }
    };
    refreshRef.current = () => void refresh();
    void refresh();
    window.addEventListener("boris-auth-change", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("online", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      mounted.current = false; ++generation; ++authorityEpoch.current; current?.abort();
      window.clearTimeout(retry); window.clearInterval(timer);
      window.removeEventListener("boris-auth-change", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);
  async function open() {
    if (opening.current || !authorized.current) return;
    opening.current = true;
    const epoch = authorityEpoch.current;
    const token = getSavedToken();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    setBusy(true); setError("");
    try {
      await enter(controller.signal);
      if (mounted.current && epoch === authorityEpoch.current && authorized.current && token === getSavedToken()) {
        renewedAt.current = Date.now(); openedRef.current = true; setOpened(true);
      }
    } catch (err) {
      if (mounted.current && epoch === authorityEpoch.current && token === getSavedToken()) {
        if (denied(err)) revoke();
        setError("Private console unavailable — повторите вход");
      }
    } finally {
      window.clearTimeout(timer); opening.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  if (!allowed && !error) return null;
  return <section className="my-4 space-y-3">
    {allowed && <button type="button" className="btn-action rounded-xl px-4 py-2" disabled={busy || (suspended && !opened)} onClick={() => {
      if (opened) { openedRef.current = false; setOpened(false); } else void open();
    }}>{opened ? "Close private console" : "Private console"}</button>}
    {error && <p role="alert">{error} <button type="button" onClick={() => refreshRef.current()}>Повторить проверку</button></p>}
    {opened && <iframe hidden={suspended} title="Private console" src={`${API}/api/private-admin/`} referrerPolicy="no-referrer" className="h-[85vh] w-full rounded-xl border border-border" />}
  </section>;
}

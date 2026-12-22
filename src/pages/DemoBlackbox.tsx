import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import DemoScanner from "@/components/DemoScanner";
import DemoToolsPanel from "@/components/DemoToolsPanel";
import { apiGetMe } from "@/lib/auth";
import { createDemoSession, demoCan, demoRequest, readDemoSession, DemoRequestError, endDemoMode, startDemoMode, type DemoSession } from "@/lib/demo-session";

function deadline(value: number | string | null | undefined, now: number) {
 if (!value) return "—";
 const timestamp = typeof value === "number" ? (value < 1e12 ? value * 1000 : value) : Date.parse(value);
 if (!Number.isFinite(timestamp)) return "—";
 const seconds = Math.max(0, Math.ceil((timestamp-now)/1000));
 return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
}
export default function DemoBlackbox() {
 const {i18n}=useTranslation(); const ru=i18n.language === "ru"; const navigate=useNavigate();
 const [session,setSession]=useState<DemoSession|null>(null); const [ready,setReady]=useState(false);
 const [error,setError]=useState(""); const [busy,setBusy]=useState(true); const [now,setNow]=useState(Date.now());
 const activityAt=useRef(-Infinity); const current=useRef(session); current.current=session;
 const generation=useRef(0);
 useEffect(()=>{
  const controller=new AbortController(); const version=++generation.current; startDemoMode();
  let polling=false; let admissionPending=true;
  const apply=async(next:DemoSession)=>{
   if(controller.signal.aborted || generation.current!==version) return;
   setSession(next);
   if(next.state!=="active") setReady(false);
   if(next.state==="active") {
    await apiGetMe();
    if(!controller.signal.aborted && generation.current===version) setReady(true);
   }
  };
  const refresh=async()=>{
   if(polling || admissionPending || !current.current || current.current.state==='expired') return; polling=true;
   try { await apply(await readDemoSession({signal:controller.signal})); if(!controller.signal.aborted) setError(""); }
   catch(e) { if(!controller.signal.aborted) {setReady(false);setError(e instanceof Error?e.message:"Demo unavailable");} }
   finally {polling=false;}
  };
  createDemoSession(controller.signal).then(apply).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Demo unavailable");}).finally(()=>{admissionPending=false;if(!controller.signal.aborted)setBusy(false);});
  const interval=setInterval(refresh,10000); const clock=setInterval(()=>setNow(Date.now()),1000);
  const interact=(event:Event)=>{
   if(!event.isTrusted || document.visibilityState!=="visible" || current.current?.state!=="active" || Date.now()-activityAt.current<30000) return;
   activityAt.current=Date.now();
   demoRequest("/api/demo/activity",{method:"POST"}).then(()=>refresh()).catch(e=>{if(!controller.signal.aborted){setReady(false);setError(e instanceof Error?e.message:"Demo unavailable");}});
  };
  window.addEventListener("pointerdown",interact); window.addEventListener("keydown",interact); window.addEventListener("wheel",interact,{passive:true});
  return()=>{controller.abort();clearInterval(interval);clearInterval(clock);window.removeEventListener("pointerdown",interact);window.removeEventListener("keydown",interact);window.removeEventListener("wheel",interact);};
 },[]);
 const exit=async()=>{
  setBusy(true); setReady(false); ++generation.current;
  try {
   await demoRequest("/api/demo/session",{method:"DELETE"});
   // Independent readback: a deleted session must not remain active or queued.
   let remaining:DemoSession|null=null;
   try {remaining=await readDemoSession();} catch (e) { if (!(e instanceof DemoRequestError) || ![401,404,410].includes(e.status)) throw e; }
   if(remaining && remaining.state!=="expired") throw new Error("Demo session did not exit; retry");
   endDemoMode(); navigate("/auth");
  }catch(e){setError(e instanceof Error?e.message:"Could not exit demo");setBusy(false);}
 };
 const locallyExpired=session?.state === "active" && [session.expires_at,session.idle_expires_at].some(value=>value && deadline(value,now)==="0:00");
 const scanAllowed=ready && !locallyExpired && demoCan(session,"scan");
 return <main className="container mx-auto max-w-6xl px-4 py-10">
  <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-2xl font-bold">BLACKBOX Demo</h1><p className="mt-2 text-sm text-muted-foreground">{ru?"5 посетителей одновременно · FIFO · до 30 минут · выход после 10 минут бездействия":"5 concurrent visitors · FIFO queue · 30-minute maximum · 10-minute idle expiry"}</p></div><button type="button" disabled={busy} onClick={exit} className="rounded-lg border border-border px-4 py-2 disabled:opacity-50">{ru?"Выйти из демо":"Exit demo"}</button></div>
  {error && <div role="alert" className="mb-4 rounded-lg border border-destructive p-4">{error}<button className="ml-4 underline" onClick={()=>window.location.reload()}>{ru?"Повторить":"Retry"}</button></div>}
  {!session && !error && <p role="status">{ru?"Проверка браузера и получение сессии…":"Checking browser and requesting a visitor session…"}</p>}
  {session && <section aria-label={ru?"Сессия демо":"Demo session"} className="mb-6 rounded-xl border border-border bg-card p-5">
   <p role="status" className="font-mono">{session.state==="queued"?(ru?`Место в очереди: ${session.position??"—"}`:`Queue position: ${session.position??"—"}`):session.state==="active"?(ru?"Сессия активна":"Session active"):(ru?"Сессия завершена":"Session expired")}</p>
   {session.state==="active" && <div className="mt-3 flex flex-wrap gap-6 text-sm"><span>{ru?"Осталось":"Time remaining"}: {deadline(session.expires_at,now)}</span><span>{ru?"До выхода без активности":"Idle expiry"}: {deadline(session.idle_expires_at,now)}</span></div>}
   {session.state==="queued" && <p className="mt-3 text-sm text-muted-foreground">{ru?"Доступ откроется автоматически, когда освободится место. Обновления очереди не продлевают сессию.":"Access opens automatically when a slot is available. Queue polling does not extend the session."}</p>}
   <dl className="mt-4 grid gap-3 sm:grid-cols-2"><div><dt className="text-sm text-muted-foreground">{ru?"Лимиты":"Limits"}</dt>{Object.entries(session.limits||{}).map(([key,value])=><dd key={key} className="break-all font-mono text-xs">{key}: {value??"—"}</dd>)}</div><div><dt className="text-sm text-muted-foreground">{ru?"Использовано":"Usage"}</dt>{Object.entries(session.usage||{}).map(([key,value])=><dd key={key} className="break-all font-mono text-xs">{key}: {value??"—"}</dd>)}</div></dl>
  </section>}
  {scanAllowed && <DemoScanner maxParallel={Number(session?.limits?.max_parallel) || 1} />}
  {ready && !locallyExpired && session?.state === "active" && <DemoToolsPanel session={session} />}
  {session?.state==="active" && !scanAllowed && !error && <p role="status">{ru?"Сканирование недоступно для этой сессии.":"Scanning is not available for this session."}</p>}
  <p className="mt-6 text-sm text-muted-foreground">{ru?"Изолированная демонстрация анализа. Управление радарами, проверка ключей, экспорт и изменения аккаунта недоступны.":"Isolated analysis demo. Radar control, live verification, export and account changes are unavailable."}</p>
 </main>;
}
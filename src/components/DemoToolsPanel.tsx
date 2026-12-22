import {useEffect,useRef,useState} from "react";
import {useTranslation} from "react-i18next";
import {DEMO_TOOLS,DEMO_CHAINS,runDemoTool,projectDemoResult} from "@/lib/demo-tools";
import {type DemoSession, demoCan, DemoRequestError} from "@/lib/demo-session";

export default function DemoToolsPanel({session}:{session:DemoSession}) {
 const {i18n}=useTranslation();const ru=i18n.language==="ru";
 const [id,setId]=useState<string>("holders");const [target,setTarget]=useState("");const [chain,setChain]=useState("ethereum");const [days,setDays]=useState(14);
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [report,setReport]=useState<ReturnType<typeof projectDemoResult>|null>(null);
 const request=useRef<AbortController|null>(null);
 const active=DEMO_TOOLS.find(t=>t.id===id)!;
 // `tools` is a broad backend grant, constrained here to this fixed single-tool list.
 // Per-endpoint grants also work. Missing/false grants never enable a request.
 const allowed=session.state==="active" && (demoCan(session,"tools") || demoCan(session,id));
 useEffect(()=>()=>request.current?.abort(),[]);
 useEffect(()=>{request.current?.abort();setReport(null);setError("");setBusy(false);},[id,allowed]);
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();if(!allowed || request.current && !request.current.signal.aborted && busy) return;
  const controller=new AbortController();request.current=controller;setBusy(true);setError("");setReport(null);
  try{const result=await runDemoTool(id,target,chain,days,controller.signal);if(!controller.signal.aborted)setReport(projectDemoResult(result));}
  catch(e){if(!controller.signal.aborted)setError(e instanceof DemoRequestError ? `Tool request denied or unavailable (HTTP ${e.status})` : e instanceof Error && /^(Enter |Unsupported chain|Days must|Tool unavailable|Visitor session)/.test(e.message) ? e.message : "Tool unavailable; no report returned");}
  finally{if(!controller.signal.aborted)setBusy(false);}
 };
 return <section aria-label="Demo single tools" className="my-8 rounded-xl border border-border bg-card p-5">
  <h2 className="mb-2 text-xl font-semibold">{ru?"Инструменты · одна цель":"Tools · single target"}</h2>
  <p className="mb-5 text-sm text-muted-foreground">{ru?"Только отдельные запросы. Без массовых запусков, управления, кода и экспорта. Лимиты применяются сервером.":"Single requests only. No batches, controls, code execution or exports. Session quotas are enforced by the server."}</p>
  <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
   <label className="text-sm">{ru?"Инструмент":"Tool"}<select className="mt-1 w-full rounded border border-border bg-background p-2" value={id} onChange={e=>{setId(e.target.value);setTarget("");}}>{DEMO_TOOLS.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
   <label className="text-sm">{ru?"Цель":"Target"}<input className="mt-1 w-full rounded border border-border bg-background p-2" value={target} onChange={e=>setTarget(e.target.value)} placeholder={active.input} maxLength={160} required /></label>
   {("evm" in active || id==="hack-matcher") && <label className="text-sm">{ru?"Сеть":"Chain"}<select className="mt-1 w-full rounded border border-border bg-background p-2" value={chain} onChange={e=>setChain(e.target.value)}>{DEMO_CHAINS.map(c=><option key={c}>{c}</option>)}</select></label>}
   {["funds-flow","bridges/deep-flow"].includes(id) && <label className="text-sm">{ru?"Дней (1–14)":"Days (1–14)"}<input className="mt-1 w-full rounded border border-border bg-background p-2" type="number" min={1} max={14} value={days} onChange={e=>setDays(Number(e.target.value))} /></label>}
   <button type="submit" disabled={!allowed || busy} className="btn-action rounded-lg p-3 disabled:opacity-50">{busy?(ru?"Выполняется…":"Running…"):(ru?"Запустить один запрос":"Run single request")}</button>
  </form>
  {!allowed && <p role="status" className="mt-4 text-sm text-muted-foreground">{ru?"Этот инструмент не разрешён в текущей сессии.":"This tool is not enabled for this session."}</p>}
  {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
  {report!==null && <section aria-label="Tool report" className="mt-5 border-t border-border pt-4"><h3 className="font-semibold">{active.label}</h3>{report.length ? <dl className="mt-3 grid gap-3 sm:grid-cols-2">{report.map(item=><div key={item.label}><dt className="break-words text-xs text-muted-foreground">{item.label.replace(/_/g," ")}</dt><dd className="font-mono text-sm">{String(item.value)}</dd></div>)}</dl>:<p className="mt-3 text-sm text-muted-foreground">{ru?"Сервер не вернул отображаемых показателей для этой демо-сессии. Детальные данные могут быть ограничены.":"The server returned no displayable metrics for this demo session. Detail fields may be restricted."}</p>}</section>}
 </section>;
}

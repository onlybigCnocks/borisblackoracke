import { AddToWatchlistButton } from "@/components/AddToWatchlistButton";
import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle, Send, ShieldAlert, Lock, Sparkles, Terminal, Download, Layers, Users, Code, Activity } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { getSavedToken, getSavedUser, getScanExportUrl } from "@/lib/auth";
import { isDemoMode } from "@/lib/demo-session";
import { publicEngineDetail, publicProgressEvent, publicProgressStep } from "@/lib/public-progress";

const API_BASE = import.meta.env.VITE_API_URL || "https://api.black-oracle.com";

const POLL_INTERVAL = 5000;
const TIMEOUT_MS = 20 * 60 * 1000;

const LS_TASK_ID = "boris_demo_taskId";
const LS_INPUT = "boris_demo_input";
const LS_START_TIME = "boris_demo_startTime";
const LS_ACTIVE_SCANS = "boris_active_scans_v2";

interface ActiveScanSlot {
  taskId: string;
  target: string;
  startTime: number;
  step: string;
  progress: number;
  tail: string[];
}

const QUICK_TARGETS = [
  {
    label: "USDC Proxy",
    badge: "ERC-20",
    target: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  },
  {
    label: "Aave V3 Pool",
    badge: "Lending",
    target: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",
  },
  {
    label: "Curve 3Pool",
    badge: "AMM",
    target: "0xbEbc44782C7dB0a1A60Cb6fe97d0b483032FF1C7",
  },
  {
    label: "Lido stETH",
    badge: "LSD",
    target: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84",
  },
  {
    label: "aave/aave-v3-core",
    badge: "GitHub",
    target: "https://github.com/aave/aave-v3-core",
  },
];

// --- Full API interface ---

interface DemoScanResult {
  status: "done";
  target: string;
  project: string;
  scan_date: string;
  scan_mode: "repo" | "onchain";
  archetype: string;
  archetype_icon: string;
  archetype_label?: { en: string; ru: string };
  verdict: "SIGNIFICANT_SURFACE" | "MODERATE_SURFACE" | "MINIMAL_SURFACE" | "CLEAN";
  verdict_label: { en: string; ru: string };
  intro?: { en: string; ru: string };
  scope: {
    patterns_total: number;
    patterns_critical: number;
    patterns_high: number;
    audits?: { count: number; auditors: string[]; age_days: number };
    deploy_count?: number;
    social?: { platforms_count: number; total_followers: number; impersonators: number };
    liquidity?: string;
    top10_holders_pct?: number;
    flow_analyzed?: boolean;
  };
  facts: { en: string[]; ru: string[] };
  layers: Record<string, boolean>;
  more_count: number;
  top_findings_preview?: Array<{ type: string; severity: string; file: string }>;
  exploit_surface?: {
    paths_count: number;
    preconditions_total: number;
    preconditions_matched: number;
    match_ratio: string;
    severity_breakdown: Record<string, number>;
    label: { ru: string; en: string };
  } | null;
  market?: {
    total_liquidity?: string | null;
    total_pools?: number;
    chains?: string[];
    cex_count?: number;
    wash_score?: number;
    observations?: { ru: string[]; en: string[] };
  } | null;
  governance?: {
    snapshot?: boolean;
    emergency?: boolean;
    freeze?: boolean;
    claimed_model?: string;
    observed_control?: string;
    admin_functions_count?: number;
    concentration?: string;
  } | null;
  analyzed_files?: { shown: string[]; total: number; more: number };
  analysis_status?: Array<{
    key: string;
    label: { ru: string; en: string };
    status: "done" | "none";
    detail?: { ru: string; en: string };
  }>;
  deep_dossier?: {
    viewer_tier?: string;
    download_allowed?: boolean;
    archetype?: string;
    archetype_confidence?: number;
    detected_chain?: string;
    is_verified?: boolean;
    claimed_model?: string;
    abi_surface?: Array<{
      contract_name: string;
      address: string;
      chain: string;
      total_functions: number;
      state_changing: number;
      view_pure: number;
      payable: number;
      events: number;
      privileged_count?: number;
      privileged_functions: string[];
      locked?: boolean;
    }>;
    exploit_chains?: Array<{
      title: string;
      vector: string;
      likelihood: string;
      impact: string;
      steps: string[];
      requires: string[];
      amplifiers: string[];
      score: number;
      confidence: number;
      patch: string;
      locked?: boolean;
    }>;
    holders?: {
      locked?: boolean;
      total_holders: number;
      top10_pct: number;
      real_top10_pct: number;
      pools_pct: number;
      top_holders: Array<{
        rank: number;
        address: string;
        label: string;
        percentage: number;
        holder_type: string;
        is_contract: boolean;
      }>;
    };
    structural_profile?: {
      governance: { index: number; level: string };
      code_patterns: { index: number; level: string };
      liquidity_risk: { index: number; level: string };
      holder_concentration: { index: number; level: string };
    };
    findings_full?: Array<{
      type: string;
      severity: string;
      description: string;
      file: string;
      line: number;
      code_snippet: string;
    }>;
  };
}

type ScanState = "idle" | "scanning" | "done" | "error";

// --- Input Validation ---

const PATTERNS = {
  ethAddress: /^0x[0-9a-fA-F]{40}$/,
  moveAddress: /^0x[0-9a-fA-F]{64}(::[a-zA-Z0-9_]+){0,2}$/,
  tronAddress: /^T[1-9A-HJ-NP-Za-km-z]{33}$/,
  stellarAddress: /^[GC][A-Z2-7]{55}$/,
  solanaAddress: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  githubUrl: /^(https?:\/\/)?(www\.)?github\.com\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,48}\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,78}\/?$/,
  githubShort: /^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,48}\/[a-zA-Z0-9][a-zA-Z0-9_.-]{1,78}$/,
};

function looksLikeMashOrGarbage(s: string): boolean {
  if (!s || /\s/.test(s) || /[А-Яа-яЁё]/.test(s)) return true;
  const low = s.toLowerCase();
  if (/(asdf|qwerty|zxcv|1234567|abcdefg)/.test(low)) return true;
  if (/(.)\1{7,}/.test(low)) return true;
  return false;
}

function isGarbageEvmAddress(addr: string): boolean {
  const body = addr.slice(2).toLowerCase();
  if (body === "0".repeat(40) || body === "f".repeat(40) || body === "e".repeat(40)) return true;
  if (body.slice(0, 4) === "0000" || body.slice(8, 32) === "0".repeat(24)) return true;
  if (new Set(body.split("")).size <= 3) return true;
  return false;
}

function isValidTarget(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || looksLikeMashOrGarbage(trimmed)) return false;
  if (PATTERNS.ethAddress.test(trimmed)) {
    return !isGarbageEvmAddress(trimmed);
  }
  if (PATTERNS.moveAddress.test(trimmed) || PATTERNS.tronAddress.test(trimmed) || PATTERNS.stellarAddress.test(trimmed)) {
    return true;
  }
  if (PATTERNS.githubUrl.test(trimmed) || PATTERNS.githubShort.test(trimmed)) {
    return !trimmed.includes("..") && !trimmed.includes("--");
  }
  if (PATTERNS.solanaAddress.test(trimmed)) {
    return /[A-Z]/.test(trimmed) && /[a-z]/.test(trimmed) && /[0-9]/.test(trimmed);
  }
  return false;
}

function clearPersistence() {
  if (isDemoMode()) return;
  localStorage.removeItem(LS_TASK_ID);
  localStorage.removeItem(LS_INPUT);
  localStorage.removeItem(LS_START_TIME);
}

function formatFollowers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-CA"); // YYYY-MM-DD
  } catch {
    return iso;
  }
}

const VERDICT_STYLE: Record<string, string> = {
  SIGNIFICANT_SURFACE: "border-amber-500/60 bg-amber-500/15 text-amber-400",
  MODERATE_SURFACE: "border-yellow-500/60 bg-yellow-500/15 text-yellow-400",
  MINIMAL_SURFACE: "border-green-500/60 bg-green-500/15 text-green-400",
  CLEAN: "border-green-500/60 bg-green-500/15 text-green-400",
};

const SEVERITY_BADGE: Record<string, string> = {
  CRITICAL: "border-red-500/50 bg-red-500/15 text-red-400",
  HIGH: "border-orange-500/50 bg-orange-500/15 text-orange-400",
  MEDIUM: "border-yellow-500/50 bg-yellow-500/15 text-yellow-400",
  LOW: "border-blue-500/50 bg-blue-500/15 text-blue-400",
};

// --- Component ---

const DemoScanner = ({ maxParallel }: { maxParallel?: number } = {}) => {
  const { i18n } = useTranslation();
  const isRu = i18n.language === "ru";
  // Never restore, overwrite or poll a paid user's persisted scanner slots in visitor mode.
  const demoVisitor = isDemoMode();

  const [userTier, setUserTier] = useState<string>(() => (getSavedUser()?.tier || "GUEST").toUpperCase());
  const maxWorkers = demoVisitor ? Math.max(1, Math.min(2, maxParallel || 1)) : userTier === "BLACKBOX" || userTier === "RAW" ? 2 : 1;

  const [input, setInput] = useState("");
  const [state, setState] = useState<ScanState>("idle");
  const [result, setResult] = useState<DemoScanResult | null>(null);
  const [completedScans, setCompletedScans] = useState<Array<{ taskId: string; target: string; result: DemoScanResult }>>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [validationError, setValidationError] = useState("");
  const [taskId, setTaskId] = useState<string | null>(null);
  const [activeScans, setActiveScans] = useState<ActiveScanSlot[]>([]);

  useEffect(() => {
    const syncTier = () => {
      setUserTier((getSavedUser()?.tier || "GUEST").toUpperCase());
    };
    window.addEventListener("boris-auth-change", syncTier);
    window.addEventListener("storage", syncTier);
    return () => {
      window.removeEventListener("boris-auth-change", syncTier);
      window.removeEventListener("storage", syncTier);
    };
  }, []);


  const saveActiveScans = useCallback((slots: ActiveScanSlot[]) => {
    if (isDemoMode()) return;
    if (slots.length === 0) {
      localStorage.removeItem(LS_ACTIVE_SCANS);
      clearPersistence();
    } else {
      localStorage.setItem(LS_ACTIVE_SCANS, JSON.stringify(slots));
    }
  }, []);

  // Restore persisted scan(s) or prefilled target on mount
  useEffect(() => {
    const prefill = localStorage.getItem("boris_prefill_target");
    if (isDemoMode()) return;
    if (prefill) {
      localStorage.removeItem("boris_prefill_target");
      setInput(prefill);
    }
    const onPrefillEvent = (e: Event) => {
      const custom = e as CustomEvent;
      if (custom.detail?.target) {
        setInput(custom.detail.target);
        setValidationError("");
      }
    };
    window.addEventListener("boris-prefill-target", onPrefillEvent);

    try {
      const rawSlots = localStorage.getItem(LS_ACTIVE_SCANS);
      if (rawSlots) {
        const parsed = (JSON.parse(rawSlots) as ActiveScanSlot[]).filter(
          (s) => s && s.taskId && Date.now() - (s.startTime || 0) <= TIMEOUT_MS
        );
        if (parsed.length > 0) {
          setActiveScans(parsed);
          setState("scanning");
          return () => window.removeEventListener("boris-prefill-target", onPrefillEvent);
        }
      }
    } catch {
      // fallback to legacy single-slot persistence below
    }

    const savedTaskId = localStorage.getItem(LS_TASK_ID);
    const savedInput = localStorage.getItem(LS_INPUT);
    const savedStartTime = localStorage.getItem(LS_START_TIME);
    if (savedTaskId && savedInput) {
      const startTime = savedStartTime ? parseInt(savedStartTime, 10) : Date.now();
      if (Date.now() - startTime > TIMEOUT_MS) { clearPersistence(); return; }
      const initialSlot: ActiveScanSlot = {
        taskId: savedTaskId,
        target: savedInput,
        startTime,
        step: isRu ? "⏳ Ожидание в очереди..." : "⏳ Waiting in queue...",
        progress: 0,
        tail: [],
      };
      setActiveScans([initialSlot]);
      setState("scanning");
    }
    return () => {
      window.removeEventListener("boris-prefill-target", onPrefillEvent);
    };
  }, [isRu]);

  const startScan = useCallback(async (overrideTarget?: string) => {
    const raw = typeof overrideTarget === "string" ? overrideTarget : input;
    const trimmed = raw.trim();
    if (!trimmed) return;

    if (activeScans.length >= maxWorkers) {
      setValidationError(
        isRu
          ? maxWorkers === 2
            ? "Заняты оба параллельных воркера (2/2). Дождитесь завершения одного из сканов."
            : `На тарифе ${userTier} доступен 1 воркер одновременно. 2 параллельных воркера открываются с тарифа RAW / BLACKBOX.`
          : maxWorkers === 2
          ? "Both parallel workers (2/2) are busy. Wait for one scan to finish."
          : `${userTier} tier allows 1 active scan at a time. Upgrade to RAW / BLACKBOX for 2 parallel workers.`
      );
      return;
    }

    if (activeScans.some((s) => s.target.toLowerCase() === trimmed.toLowerCase())) {
      setValidationError(
        isRu ? "Эта цель уже сканируется в активном воркере." : "This target is already being scanned in an active worker."
      );
      return;
    }

    if (!isValidTarget(trimmed)) {
      setValidationError(isRu
        ? "Введите адрес контракта (0x...) или ссылку на GitHub репозиторий"
        : "Enter a contract address (0x...) or a GitHub repository link");
      return;
    }
    setValidationError("");
    setErrorMsg("");

    try {
      const authToken = getSavedToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) {
        headers["Authorization"] = `Bearer ${authToken}`;
      }
      const res = await fetch(`${API_BASE}/api/demo-scan`, {
        method: "POST",
        credentials: isDemoMode() ? "include" : "same-origin",
        headers,
        body: JSON.stringify({ target: trimmed }),
      });
      if (res.status === 429) {
        setErrorMsg(
            isDemoMode() ? (isRu ? "Квота этой демо-сессии исчерпана. Проверьте лимиты выше." : "This visitor session quota has been reached. See session limits above.") : (isRu
              ? "Лимит сканов или параллельных воркеров исчерпан. Повысьте тариф для расширения квоты."
              : "Scan quota or parallel worker limit reached. Upgrade tier for more capacity.")
        );
        if (activeScans.length === 0) setState("error");
        return;
      }
      if (!res.ok) {
        if (res.status === 400) {
          setValidationError(isRu ? "Проверьте адрес контракта или ссылку на репозиторий." : "Check the contract address or repository link.");
          return;
        }
        setErrorMsg(isRu ? "Не удалось запустить сканирование. Повторите попытку или обратитесь в поддержку." : "Could not start the scan. Try again or contact support.");
        if (activeScans.length === 0) setState("error");
        return;
      }
      const data = await res.json();
      const newTaskId = data.task_id;
      const newSlot: ActiveScanSlot = {
        taskId: newTaskId,
        target: trimmed,
        startTime: Date.now(),
        step: isRu ? "⏳ Ожидание в очереди..." : "⏳ Waiting in queue...",
        progress: 0,
        tail: [],
      };
      setActiveScans((prev) => {
        const updated = [...prev, newSlot];
        saveActiveScans(updated);
        return updated;
      });
      setState("scanning");
      // Clear input if a second parallel slot is still available so user can immediately type the 2nd target
      if (maxWorkers > 1) {
        setInput("");
      }
      window.dispatchEvent(new Event("boris-scan-started"));
    } catch {
      setErrorMsg(isRu ? "⚠️ Сервер анализа недоступен. Telegram: @BlackOracleBORIS_bot" : "⚠️ Analysis server unavailable. Telegram: @BlackOracleBORIS_bot");
      if (activeScans.length === 0) setState("error");
    }
  }, [input, isRu, activeScans, maxWorkers, userTier, saveActiveScans]);

  // Listen to boris-quick-scan from Dashboard
  useEffect(() => {
    const onQuickScan = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.target) {
        startScan(detail.target);
      }
    };
    window.addEventListener("boris-quick-scan", onQuickScan);
    return () => window.removeEventListener("boris-quick-scan", onQuickScan);
  }, [startScan]);

  // Poll all active parallel scan slots concurrently
  useEffect(() => {
    if (activeScans.length === 0) return;
    const interval = setInterval(async () => {
      const authToken = getSavedToken();
      const pollHeaders: Record<string, string> = {};
      if (authToken) pollHeaders["Authorization"] = `Bearer ${authToken}`;

      let changed = false;
      const remaining: ActiveScanSlot[] = [];

      for (const slot of activeScans) {
        if (Date.now() - slot.startTime > TIMEOUT_MS) {
          changed = true;
          setErrorMsg(
            isRu
              ? `Сканирование ${slot.target} занимает больше времени, чем ожидалось. Проверьте результат в Telegram: @BlackOracleBORIS_bot`
              : `Scan for ${slot.target} is taking longer than expected. Check Telegram: @BlackOracleBORIS_bot`
          );
          continue;
        }
        try {
          const res = await fetch(`${API_BASE}/api/demo-scan/status/${slot.taskId}`, { headers: pollHeaders, credentials: isDemoMode() ? "include" : "same-origin" });
          if (!res.ok) {
            remaining.push(slot);
            continue;
          }
          const data = await res.json();
          if (data.status === "done") {
            changed = true;
            const doneRes = data as DemoScanResult;
            setResult(doneRes);
            setTaskId(slot.taskId);
            setCompletedScans((prev) => {
              const filtered = prev.filter((x) => x.taskId !== slot.taskId);
              return [{ taskId: slot.taskId, target: slot.target, result: doneRes }, ...filtered].slice(0, 4);
            });
            window.dispatchEvent(new Event("boris-scan-done"));
          } else if (data.status === "error") {
            changed = true;
            setErrorMsg(data.message === "Scan was cancelled."
              ? (isRu ? "Сканирование отменено." : "Scan was cancelled.")
              : (isRu ? "Сканирование завершилось ошибкой. Повторите попытку или обратитесь в поддержку." : "Scan failed. Try again or contact support."));
          } else if (data.status === "scanning") {
            const nextStep = typeof data.step === "string" ? data.step : slot.step;
            const nextProg = typeof data.progress === "number" ? data.progress : slot.progress;
            const nextTail = Array.isArray(data.tail) ? data.tail.filter((line): line is string => typeof line === "string") : slot.tail;
            if (nextStep !== slot.step || nextProg !== slot.progress || nextTail.length !== slot.tail.length || nextTail.some((line, i) => line !== slot.tail[i])) {
              changed = true;
            }
            remaining.push({
              ...slot,
              step: nextStep,
              progress: nextProg,
              tail: nextTail,
            });
          } else {
            remaining.push(slot);
          }
        } catch {
          remaining.push(slot);
        }
      }

      if (changed || remaining.length !== activeScans.length) {
        setActiveScans(remaining);
        saveActiveScans(remaining);
        if (remaining.length === 0) {
          setState((prev) => (prev === "scanning" ? "done" : prev));
        }
      }
    }, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [activeScans, isRu, saveActiveScans]);

  // Listen to custom event from Cabinet History ("Open Report")
  useEffect(() => {
    const onLoadArchived = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.result) {
        setInput(detail.result.target || "");
        setTaskId(detail.taskId || null);
        setResult(detail.result as DemoScanResult);
        if (activeScans.length === 0) {
          setState("done");
        }
      }
    };
    window.addEventListener("boris-load-archived-scan", onLoadArchived);
    return () => window.removeEventListener("boris-load-archived-scan", onLoadArchived);
  }, [activeScans.length]);

  // Clear validation error when input changes
  useEffect(() => {
    if (validationError) setValidationError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  const isInputLocked = activeScans.length >= maxWorkers;

  return (
    <section id="demo-scanner" className="container mx-auto px-4 py-20">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary">
          <Terminal size={14} />
          <span>{isRu ? "Интерактивный песочный скан" : "Interactive Live Sandbox"}</span>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs">
          <span
            className={`rounded-full border px-3 py-1 font-semibold ${
              maxWorkers === 2
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-border bg-card text-muted-foreground"
            }`}
          >
            {isRu
              ? `⚡ Воркеры (${userTier}): ${activeScans.length}/${maxWorkers} параллельно`
              : `⚡ Workers (${userTier}): ${activeScans.length}/${maxWorkers} parallel`}
          </span>
        </div>
      </div>
      <h2 className="mb-2 text-3xl font-bold text-foreground md:text-4xl">
        {isRu ? "Проверь проект" : "Scan a Project"}
      </h2>
      <p className="mb-6 font-mono text-sm text-muted-foreground">
        {isRu ? "Вставь ссылку на GitHub репозиторий или адрес смарт-контракта (EVM / Solana / Tron)" : "Paste a GitHub repo URL or smart contract address (EVM / Solana / Tron)"}
      </p>

      {/* Input — stays UNLOCKED for RAW & BLACKBOX when 1 scan is running so a 2nd scan can be launched in parallel! */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="text"
          aria-label={isRu ? "Цель сканирования" : "Scan target"}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !isInputLocked && startScan()}
          placeholder={
            activeScans.length === 1 && maxWorkers === 2
              ? isRu
                ? "Воркер #1 занят — введите 2-ю цель для параллельного запуска (RAW / BLACKBOX)..."
                : "Worker #1 busy — enter a 2nd target to launch in parallel (RAW / BLACKBOX)..."
              : isRu
              ? "github.com/protocol/repo или 0x1234...abcd"
              : "github.com/protocol/repo or 0x1234...abcd"
          }
          disabled={isInputLocked}
          className="min-w-0 flex-1 rounded-xl border border-border bg-card py-4 px-5 font-mono text-base sm:text-sm text-foreground outline-none transition-all focus:border-primary focus:shadow-[0_0_20px_hsl(var(--primary)/0.3)] disabled:opacity-50"
        />
        <button
          onClick={() => startScan()}
          disabled={isInputLocked || !input.trim()}
          className="btn-action min-h-12 rounded-xl bg-primary px-6 py-4 font-semibold text-primary-foreground transition-all hover:bg-primary-dim btn-glow disabled:opacity-50 whitespace-normal sm:shrink-0"
        >
          {isInputLocked
            ? isRu
              ? maxWorkers === 2
                ? "Воркеры заняты (2/2)..."
                : "Анализ (1/1)..."
              : maxWorkers === 2
              ? "Workers busy (2/2)..."
              : "Analyzing (1/1)..."
            : activeScans.length === 1 && maxWorkers === 2
            ? isRu
              ? "⚡ Запустить 2-й воркер (1/2)"
              : "⚡ Launch 2nd Worker (1/2)"
            : isRu
            ? "Запустить анализ"
            : "Run Analysis"}
        </button>
      </div>

      {validationError && <p className="mt-2 font-mono text-xs text-red-400">{validationError}</p>}

      {/* Quick Presets */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground mr-1">
          <Sparkles size={12} className="text-primary" />
          {isRu ? "Быстрый тест:" : "Quick presets:"}
        </span>
        {QUICK_TARGETS.map((p) => {
          const active = input.trim().toLowerCase() === p.target.toLowerCase();
          const alreadyRunning = activeScans.some((s) => s.target.toLowerCase() === p.target.toLowerCase());
          return (
            <button
              key={p.label}
              type="button"
              disabled={isInputLocked || alreadyRunning}
              onClick={() => setInput(p.target)}
              className={`group inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs transition-all disabled:opacity-40 ${
                active
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-card/70 text-muted-foreground hover:border-primary/60 hover:text-foreground"
              }`}
            >
              <span>{p.label}</span>
              <span className="rounded bg-background/80 px-1.5 py-0.2 text-[10px] text-muted-foreground group-hover:text-primary">
                {p.badge}
              </span>
            </button>
          );
        })}
      </div>

      <p className="mt-2.5 font-mono text-xs text-muted-foreground">
        {maxWorkers === 2
          ? isRu
            ? `⚡ Тариф ${userTier}: активно до 2 параллельных воркеров одновременно (строка ввода остаётся открытой во время первого скана).`
            : `⚡ ${userTier} Tier: up to 2 parallel workers simultaneously (input stays unlocked while Worker #1 is scanning).`
          : isRu
          ? `Тариф ${userTier}: 1 активный воркер одновременно (2 параллельных воркера доступны на тарифах RAW и BLACKBOX). ~1–5 мин на скан.`
          : `${userTier} Tier: 1 active worker at a time (2 parallel workers unlocked on RAW & BLACKBOX tiers). ~1–5 min per scan.`}
      </p>

      {/* Active Parallel Workers Progress Grid */}
      {activeScans.length > 0 && (
        <div className={`mt-8 grid gap-4 ${activeScans.length > 1 ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}>
          {activeScans.map((slot, idx) => (
            <div
              key={slot.taskId}
              className="min-w-0 rounded-xl border border-primary/30 bg-card p-4 sm:p-6 shadow-[0_0_30px_hsl(var(--primary)/0.08)]"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="relative flex h-3 w-3">
                    <span className="pulse-dot absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-primary" />
                  </span>
                  <span className="font-mono text-sm font-semibold text-foreground">
                    {isRu
                      ? `Воркер #${idx + 1}: БОРИС сканирует цель...`
                      : `Worker #${idx + 1}: BORIS is scanning target...`}
                  </span>
                </div>
                <span className="rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground truncate max-w-[240px]">
                  {slot.target}
                </span>
              </div>
              <div className="mb-3 flex items-center gap-3 font-mono text-sm">
                <Activity size={14} className="text-primary shrink-0" />
                <span className="text-muted-foreground">{publicProgressStep(slot.step, isRu ? "ru" : "en")}</span>
              </div>
              {slot.progress > 0 && (
                <div className="mb-3">
                  <Progress value={slot.progress * 100} className="h-2" />
                  <p className="mt-1 font-mono text-xs text-muted-foreground text-right">
                    {Math.round(slot.progress * 100)}%
                  </p>
                </div>
              )}
              {slot.tail.length > 0 && (
                <div className="mt-3 rounded-lg border border-border bg-background/90 p-3.5 max-h-36 overflow-y-auto font-mono text-[11px] text-muted-foreground space-y-1">
                  {slot.tail.map((line) => publicProgressEvent(line, isRu ? "ru" : "en")).filter(Boolean).map((line, i) => (
                    <p key={i} className="leading-relaxed">
                      <span className="text-primary/70 mr-2">›</span>
                      {line}
                    </p>
                  ))}
                </div>
              )}
              <p className="mt-4 font-mono text-xs text-muted-foreground">
                {isRu
                  ? "Этапы анализа зависят от цели и доступных данных. Дождитесь отчёта о выполненных проверках."
                  : "Analysis stages depend on the target and available data. Wait for the report of completed checks."}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div role="alert" className="mt-8 rounded-xl border-l-[3px] p-5" style={{ borderColor: '#F59E0B', background: 'rgba(245, 158, 11, 0.08)' }}>
          <p className="font-mono text-sm" style={{ color: '#F59E0B' }}>{errorMsg}</p>
          <a href="https://t.me/BlackOracleBORIS_bot" target="_blank" rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-2 font-mono text-sm text-primary hover:underline">
            <Send size={14} /> @BlackOracleBORIS_bot
          </a>
        </div>
      )}

      {/* Switcher when multiple parallel scans finished in this session */}
      {completedScans.length > 1 && (
        <div className="mt-8 flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground mr-1">
            {isRu ? "Готовые отчёты воркеров:" : "Completed worker reports:"}
          </span>
          {completedScans.map((item, idx) => {
            const isSelected = taskId === item.taskId;
            return (
              <button
                key={item.taskId}
                type="button"
                onClick={() => {
                  setTaskId(item.taskId);
                  setResult(item.result);
                }}
                className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition-all ${
                  isSelected
                    ? "border-primary bg-primary/15 text-primary font-semibold"
                    : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground"
                }`}
              >
                #{idx + 1}: {item.result.project || item.target}
              </button>
            );
          })}
        </div>
      )}

      {/* Result — Compact Teaser + Deep Dossier */}
      {result && <>{!demoVisitor && <AddToWatchlistButton target={result.target} chain={result.deep_dossier?.detected_chain} label={result.project} />}<ResultTeaser result={result} isRu={isRu} taskId={taskId} /></>}
    </section>
  );
};

// --- Result Teaser Component ---

export function ResultTeaser({ result, isRu, taskId }: { result: DemoScanResult; isRu: boolean; taskId?: string | null }) {
  const lang = isRu ? "ru" : "en";
  const verdictStyle = VERDICT_STYLE[result.verdict] || VERDICT_STYLE.CLEAN;
  const layers = result.layers || {};
  const activeLayers = Object.values(layers).filter(Boolean).length;
  const totalLayers = Object.keys(layers).length;
  const facts = result.facts?.[lang] || result.facts?.en || (Array.isArray(result.facts) ? result.facts : []);
  const analyzedFiles = result.analyzed_files;
  const analysisStatus = result.analysis_status;
  const topFindings = result.top_findings_preview || [];
  const exploitSurface = result.exploit_surface;
  const governance = result.governance;

  return (
    <div className="mt-8 rounded-xl border border-border bg-card overflow-hidden shadow-xl">
      {/* Row 1 — Header */}
      <div className="border-b border-border bg-background/40 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xl shrink-0">{result.archetype_icon}</span>
            <span className="font-mono text-base font-bold text-foreground truncate">{result.project}</span>
            <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-primary shrink-0">
              {result.archetype_label?.[lang] || result.archetype_label?.en || result.archetype}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground shrink-0">{formatDate(result.scan_date)}</span>
          </div>
          <span className={`rounded-md border px-3 py-1 font-mono text-xs font-semibold shrink-0 ${verdictStyle}`}>
            {result.verdict_label?.[lang] || result.verdict_label?.en || result.verdict}
          </span>
        </div>
        {result.intro && (
          <p className="mt-2.5 font-mono text-xs text-muted-foreground leading-relaxed">
            {result.intro?.[lang] || result.intro?.en || ""}
          </p>
        )}
      </div>

      <div className="p-5 space-y-6">
        {/* BORIS Neural Cortex AI Interpreter Banner inside Scan Report */}
        <div className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 font-mono text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-primary shrink-0" />
            <div>
              <span className="font-bold text-primary">
                🧠 {isRu ? "BORIS Neural Cortex — ИИ-Интерпретатор JSON-досье (с тарифа RAW+)" : "BORIS Neural Cortex — AI Dossier Interpreter (RAW+ Tiers)"}
              </span>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {isRu
                  ? `Детерминированный отчёт готов (${activeLayers}/${totalLayers} слоёв, паттернов: ${result.scope?.patterns_total ?? 0}). На тарифах GUEST и RADAR выдаётся детерминированная телеметрия; с тарифа RAW+ подключается ИИ-интерпретатор по базе 20,826 аудитов и 2,539 эксплойтов.`
                  : `Deterministic report ready (${activeLayers}/${totalLayers} layers, ${result.scope?.patterns_total ?? 0} patterns). GUEST & RADAR tiers receive deterministic telemetry; RAW+ tiers unlock AI Cortex synthesis grounded in 20,826 audits & 2,539 exploits.`}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-amber-500/50 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-black uppercase tracking-wider text-amber-400 shrink-0">
            ⚡ POWERED BY AI · SOON (v1.5)
          </span>
        </div>

        {/* Row 2 — Scope stats (horizontal scroll) */}
        <div className="flex gap-2.5 overflow-x-auto pb-1" style={{ flexWrap: "nowrap" }}>
          {(result.scope?.patterns_total ?? 0) > 0 && (
            <ScopeStat value={String(result.scope.patterns_total)} label={isRu ? "Паттернов" : "Patterns"}>
              <span className="font-mono text-[10px]">
                <span className="text-red-400 font-semibold">{result.scope?.patterns_critical ?? 0}C</span>
                {" / "}
                <span className="text-orange-400 font-semibold">{result.scope?.patterns_high ?? 0}H</span>
              </span>
            </ScopeStat>
          )}
          <ScopeStat value={`${activeLayers}/${totalLayers}`} label={isRu ? "Слоёв" : "Layers"} />

          {exploitSurface && exploitSurface.paths_count > 0 && (
            <ScopeStat value={String(exploitSurface.paths_count)} label={isRu ? "Цепочки атак" : "Exploit Chains"}>
              <span className="font-mono text-[9px] text-amber-400">modeled</span>
            </ScopeStat>
          )}

          {result.scope?.social && result.scope.social.total_followers > 0 && (
            <ScopeStat value={formatFollowers(result.scope.social.total_followers)} label="Followers">
              {result.scope.social.impersonators > 0 && (
                <span className="font-mono text-[9px] text-red-400">{result.scope.social.impersonators} impersonators</span>
              )}
            </ScopeStat>
          )}

          {result.scope?.audits && result.scope.audits.count > 0 && (
            <div className="shrink-0 min-w-[100px] rounded-lg border border-border bg-background p-2.5 text-center">
              <p className="font-mono text-lg font-bold text-foreground leading-none">{result.scope.audits.count}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Audits</p>
              <div className="mt-1 flex flex-wrap justify-center gap-0.5">
                {result.scope.audits.auditors?.slice(0, 3).map((a) => (
                  <span key={a} className="rounded-full border border-border px-1.5 font-mono text-[8px] text-muted-foreground">{a}</span>
                ))}
                {(result.scope.audits.auditors?.length ?? 0) > 3 && (
                  <span className="font-mono text-[8px] text-muted-foreground">+{result.scope.audits.auditors!.length - 3}</span>
                )}
              </div>
              {(result.scope.audits.age_days ?? 0) > 365 && (
                <span className="font-mono text-[9px] text-amber-400">{result.scope.audits.age_days}d ago</span>
              )}
            </div>
          )}

          {result.scope?.liquidity && (
            <ScopeStat value={result.scope.liquidity} label={isRu ? "Ликвидность" : "Liquidity"} />
          )}

          {result.scope?.top10_holders_pct != null && result.scope.top10_holders_pct > 0 && (
            <ScopeStat value={`${result.scope.top10_holders_pct}%`} label="Top-10 Holders">
              {result.scope.top10_holders_pct > 80 && (
                <span className="font-mono text-[9px] text-amber-400">concentrated</span>
              )}
            </ScopeStat>
          )}

          {result.scope?.deploy_count != null && result.scope.deploy_count > 0 && (
            <ScopeStat value={String(result.scope.deploy_count)} label="Deploys" />
          )}
        </div>

        {/* Top Findings Preview (Surface Teaser without line numbers/PoC) */}
        {topFindings.length > 0 && (
          <div className="rounded-xl border border-primary/25 bg-background/60 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-foreground font-mono font-semibold">
                <ShieldAlert size={14} className="text-primary" />
                {isRu ? "Обнаруженные сигнатуры (Превью)" : "Detected Signatures (Preview)"}
              </h3>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                <Lock size={11} className="text-primary" />
                {isRu ? "Строки кода и PoC скрыты" : "Lines & PoC locked"}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {topFindings.map((f, i) => {
                const badgeStyle = SEVERITY_BADGE[f.severity?.toUpperCase()] || SEVERITY_BADGE.LOW;
                return (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-foreground truncate">{f.type}</p>
                      <p className="font-mono text-[10px] text-muted-foreground truncate">
                        {f.file ? `${f.file} · line ███` : "contract · line ███"}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${badgeStyle}`}>
                      {f.severity}
                    </span>
                  </div>
                );
              })}
            </div>
            {(result.more_count ?? 0) > 0 && (
              <p className="mt-2.5 font-mono text-xs text-primary/90">
                + {result.more_count} {isRu ? "дополнительных паттернов и граф вызовов доступны в полном отчёте" : "additional patterns & call-graph available in full report"}
              </p>
            )}
          </div>
        )}

        {/* Exploit Surface + Governance flags teaser */}
        {(exploitSurface || governance) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {exploitSurface && exploitSurface.paths_count > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-wider text-amber-400">
                  {isRu ? "Моделирование векторов атаки" : "Attack Vector Modeling"}
                </p>
                <p className="mt-1 font-mono text-xs font-semibold text-foreground">
                  ⚡ {exploitSurface.label?.[lang] || exploitSurface.label?.en}
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  {isRu ? "Детализация цепочки транзакций доступна в BLACKBOX-отчёте." : "Transaction chain breakdown available in BLACKBOX report."}
                </p>
              </div>
            )}
            {governance && (governance.emergency || governance.freeze || (governance.admin_functions_count ?? 0) > 0) && (
              <div className="rounded-lg border border-border bg-background/60 p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {isRu ? "Контур привилегий и управления" : "Governance & Privilege Surface"}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[11px]">
                  {governance.emergency && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                      Emergency Drain / Pause
                    </span>
                  )}
                  {governance.freeze && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                      Blacklist / Freeze
                    </span>
                  )}
                  {(governance.admin_functions_count ?? 0) > 0 && (
                    <span className="rounded border border-border bg-card px-2 py-0.5 text-foreground">
                      {governance.admin_functions_count} {isRu ? "admin-функций" : "admin functions"}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Analyzed Files & Completed Engines side by side */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {analyzedFiles && analyzedFiles.shown?.length > 0 && (
            <div>
              <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2 font-mono">
                {isRu ? "Затронутые модули" : "Inspected Modules"}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {analyzedFiles.shown.map((file, i) => (
                  <p key={i} className="font-mono text-[11px] text-muted-foreground truncate">
                    📄 {file}
                  </p>
                ))}
              </div>
              {analyzedFiles.more > 0 && (
                <p className="mt-1.5 font-mono text-xs italic text-muted-foreground">
                  {isRu ? `...и ещё ${analyzedFiles.more} файлов` : `...and ${analyzedFiles.more} more files`}
                </p>
              )}
            </div>
          )}

          {analysisStatus && analysisStatus.length > 0 && (
            <div>
              <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2 font-mono">
                {isRu ? "Отработавшие контуры" : "Executed Pipelines"}
              </h3>
              <ul className="space-y-1">
                {analysisStatus.map((item) => (
                  <li key={item.key} className="flex items-start gap-1.5 font-mono text-xs">
                    <span className="shrink-0">{item.status === "done" ? "✅" : "⬜"}</span>
                    <span>
                      <span className="text-foreground">{item.key === "static_engines" ? (isRu ? "Анализ кода" : "Code analysis") : item.label?.[lang] || item.label?.en || item.key}</span>
                      {item.detail?.[lang] && (
                        <span className="ml-1.5 text-muted-foreground">({item.key === "static_engines" ? publicEngineDetail(item.detail[lang], lang) : item.detail[lang]})</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Observed facts */}
        <div>
          <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2 font-mono">
            {isRu ? "Наблюдаемые факты" : "Observed Facts"}
          </h3>
          {facts.length > 0 ? (
            <ul className="space-y-1">
              {facts.slice(0, 4).map((fact, i) => (
                <li key={i} className="font-mono text-sm text-foreground/85">
                  <span className="text-primary mr-1.5">▸</span>{fact}
                </li>
              ))}
            </ul>
          ) : (
            <p className="font-mono text-sm text-muted-foreground italic">
              {isRu ? "Явных аномалий на базовом уровне не выявлено" : "No surface-level anomalies detected"}
            </p>
          )}
          {facts.length > 4 && (
            <p className="mt-1.5 font-mono text-xs italic text-muted-foreground">
              {isRu ? `...и ещё ${facts.length - 4}` : `...and ${facts.length - 4} more`}
            </p>
          )}
        </div>

        {/* ==================== 8-SECTION DEEP ENGINEERING DOSSIER ==================== */}
        {result.deep_dossier && (
          <div className="space-y-5 border-t border-border pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary font-bold">
                <Layers size={15} />
                <span>
                  {isRu
                    ? "Инженерная декомпозиция поверхности (8 слоёв)"
                    : "Engineering Surface Decomposition (8 Layers)"}
                </span>
              </div>
              {!isDemoMode() && taskId && result.deep_dossier.download_allowed ? (
                <a
                  href={getScanExportUrl(taskId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 font-mono text-xs font-semibold text-primary transition-all hover:bg-primary/20"
                >
                  <Download size={13} />
                  <span>{isRu ? "Скачать JSON-досье" : "Export JSON Dossier"}</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent("boris-open-checkout", { detail: { tier: "radar" } }))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-xs text-muted-foreground transition-all hover:border-primary hover:text-primary"
                >
                  <Lock size={12} className="text-primary" />
                  <span>{isRu ? "JSON-экспорт [с тарифа RADAR]" : "JSON Export [RADAR+ Tier]"}</span>
                </button>
              )}
            </div>

            {/* 1. Structural Profile (4 Risk Indices) */}
            {result.deep_dossier.structural_profile && (
              <div className="rounded-xl border border-border bg-background/60 p-4">
                <h4 className="mb-3 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  <Activity size={13} className="text-primary" />
                  {isRu ? "8️⃣ Структурный профиль индексов риска" : "8️⃣ Structural Risk Index Profile"}
                </h4>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    {
                      label: "Governance",
                      data: result.deep_dossier.structural_profile.governance,
                    },
                    {
                      label: "Code Patterns",
                      data: result.deep_dossier.structural_profile.code_patterns,
                    },
                    {
                      label: "Liquidity Risk",
                      data: result.deep_dossier.structural_profile.liquidity_risk,
                    },
                    {
                      label: "Holder Conc.",
                      data: result.deep_dossier.structural_profile.holder_concentration,
                    },
                  ].map((item) => {
                    const isHigh = item.data.index >= 60;
                    const isMod = item.data.index >= 25 && item.data.index < 60;
                    const barColor = isHigh ? "bg-red-500" : isMod ? "bg-amber-500" : "bg-green-500";
                    const textColor = isHigh ? "text-red-400" : isMod ? "text-amber-400" : "text-green-400";
                    return (
                      <div key={item.label} className="rounded-lg border border-border bg-card p-3">
                        <div className="flex items-center justify-between font-mono text-xs">
                          <span className="text-muted-foreground">{item.label}</span>
                          <span className={`font-bold uppercase ${textColor}`}>{item.data.level}</span>
                        </div>
                        <p className="mt-1 font-mono text-xl font-bold text-foreground">
                          {item.data.index}
                          <span className="text-xs font-normal text-muted-foreground">/100</span>
                        </p>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-background">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${Math.max(4, Math.min(100, item.data.index))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. ABI Surface Map & Privileged Functions */}
            {result.deep_dossier.abi_surface && result.deep_dossier.abi_surface.length > 0 && (
              <div className="rounded-xl border border-border bg-background/60 p-4">
                <h4 className="mb-3 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  <Code size={13} className="text-primary" />
                  {isRu ? "🔧 Карта ABI-поверхности и привилегированных вызовов" : "🔧 ABI Surface Map & Privileged Calls"}
                </h4>
                <div className="space-y-3">
                  {result.deep_dossier.abi_surface.map((abi, idx) => (
                    <div key={idx} className="rounded-lg border border-border bg-card p-3.5 font-mono text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-foreground">
                          {abi.contract_name} <span className="text-primary">[{abi.chain.toUpperCase()}]</span>
                        </span>
                        <AddToWatchlistButton target={abi.address || ""} kind="contract" chain={abi.chain} label={abi.contract_name} />
                        <span className="text-[11px] text-muted-foreground">
                          Functions: <strong className="text-foreground">{abi.total_functions}</strong> · State-changing:{" "}
                          <strong className="text-foreground">{abi.state_changing}</strong> · View:{" "}
                          <strong className="text-foreground">{abi.view_pure}</strong> · Events:{" "}
                          <strong className="text-foreground">{abi.events}</strong>
                        </span>
                      </div>
                      {abi.privileged_functions && abi.privileged_functions.length > 0 && (
                        <div className="mt-2.5">
                          <span className="text-[10px] uppercase tracking-wider text-red-400">
                            {isRu ? "🔴 Привилегированные функции (Admin / Mint / Burn / Drain):" : "🔴 Privileged Functions:"}
                          </span>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {abi.privileged_functions.map((fn, j) => (
                              <span
                                key={j}
                                className="rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300"
                              >
                                {fn}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 3. Condition Chains (Attack Vector Breakdown) */}
            {result.deep_dossier.exploit_chains && result.deep_dossier.exploit_chains.length > 0 && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-4">
                <h4 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-amber-400 font-semibold">
                  {isRu ? "3️⃣ Цепочки условий и сценарии риска" : "3️⃣ Condition Chains & Risk Scenarios"}
                </h4>
                <div className="space-y-3">
                  {result.deep_dossier.exploit_chains.map((ch, idx) => (
                    <div key={idx} className="rounded-lg border border-border bg-card p-3.5 font-mono text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-foreground">
                          Chain #{idx + 1}: {ch.title}
                        </span>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-amber-300">
                            Vector: {ch.vector}
                          </span>
                          <span className="text-muted-foreground">
                            Score: <strong className="text-foreground">{ch.score}</strong> · Confidence:{" "}
                            <strong className="text-primary">{ch.confidence}%</strong>
                          </span>
                        </div>
                      </div>
                      {ch.steps && ch.steps.length > 0 && (
                        <ul className="mt-2.5 space-y-1 text-[11px] text-muted-foreground">
                          {ch.steps.map((st, sIdx) => (
                            <li key={sIdx}>
                              <span className="text-amber-400 mr-1.5">Condition {sIdx + 1}:</span>
                              {st}
                            </li>
                          ))}
                        </ul>
                      )}
                      {ch.impact && (
                        <p className="mt-2 text-[11px] text-foreground/90">
                          <span className="text-primary font-semibold">Impact: </span>
                          {ch.impact}
                        </p>
                      )}
                      {ch.requires && ch.requires.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="text-muted-foreground font-semibold">Requires:</span>
                          {ch.requires.map((rq, rIdx) => (
                            <span key={rIdx} className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-amber-200">
                              {rq}
                            </span>
                          ))}
                        </div>
                      )}
                      {ch.patch && (
                        <p className="mt-2 rounded border border-emerald-500/25 bg-emerald-500/5 px-2.5 py-1.5 text-[11px] text-emerald-300/90">
                          <span className="font-semibold text-emerald-400">Remediation: </span>
                          {ch.patch}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 3b. Full Code Findings & Snippets (RAW / BLACKBOX) */}
            {result.deep_dossier.findings_full && result.deep_dossier.findings_full.length > 0 && (
              <div className="rounded-xl border border-border bg-background/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                    {isRu
                      ? `4️⃣ Трассировка паттернов и исходного кода (${result.deep_dossier.findings_full.length})`
                      : `4️⃣ Pattern & Source Code Trace (${result.deep_dossier.findings_full.length})`}
                  </h4>
                  <span className="font-mono text-[10px] text-primary">
                    {result.deep_dossier.viewer_tier || "GUEST"} TIER
                  </span>
                </div>
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {result.deep_dossier.findings_full.map((fn, fIdx) => (
                    <div key={fIdx} className="rounded-lg border border-border bg-card p-3 font-mono text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              fn.severity === "CRITICAL"
                                ? "bg-red-500/20 text-red-400 border border-red-500/40"
                                : fn.severity === "HIGH"
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                : "bg-blue-500/15 text-blue-300 border border-blue-500/30"
                            }`}
                          >
                            {fn.severity}
                          </span>
                          <span className="font-bold text-foreground">{fn.type}</span>
                        </div>
                        <span className="text-[11px] text-primary">
                          {fn.file}
                          {fn.line > 0 ? `:${fn.line}` : ""}
                        </span>
                      </div>
                      {fn.description && (
                        <p className="mt-1.5 text-[11px] text-muted-foreground leading-relaxed">{fn.description}</p>
                      )}
                      {fn.code_snippet && (
                        <pre className="mt-2 overflow-x-auto rounded border border-border bg-background/80 p-2 text-[11px] text-emerald-300/90">
                          {fn.code_snippet}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. Top-10 Holders & Liquidity Pool Distribution */}
            {result.deep_dossier.holders &&
              result.deep_dossier.holders.top_holders &&
              result.deep_dossier.holders.top_holders.length > 0 && (
                <div className="rounded-xl border border-border bg-background/60 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      <Users size={13} className="text-primary" />
                      {isRu ? "7️⃣ Распределение холдеров и пулов" : "7️⃣ Holder & Pool Distribution"}
                    </h4>
                    <div className="flex items-center gap-3 font-mono text-xs">
                      <span>
                        Top-10: <strong className="text-foreground">{result.deep_dossier.holders.top10_pct}%</strong>
                      </span>
                      <span>
                        {isRu ? "Реальн. (без пулов):" : "Real (ex-pools):"}{" "}
                        <strong className="text-amber-400">{result.deep_dossier.holders.real_top10_pct}%</strong>
                      </span>
                      <span>
                        🏊 Pools: <strong className="text-cyan-400">{result.deep_dossier.holders.pools_pct}%</strong>
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {result.deep_dossier.holders.top_holders.slice(0, 10).map((h) => {
                      const icon = h.holder_type === "pool" ? "🏊" : h.percentage >= 5 ? "🐋" : "👤";
                      const shortAddr =
                        h.address.length > 16 ? `${h.address.slice(0, 10)}…${h.address.slice(-6)}` : h.address;
                      return (
                        <div
                          key={h.rank}
                          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 font-mono text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 text-muted-foreground">#{h.rank}</span>
                            <span>{icon}</span>
                            <span className="text-foreground truncate">{shortAddr}</span>
                            <span className="rounded border border-border bg-background px-2 py-0.5 text-[10px] text-muted-foreground truncate max-w-[220px]">
                              {h.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="hidden sm:block w-24 h-1.5 rounded-full bg-background overflow-hidden">
                              <div
                                className="h-full bg-primary"
                                style={{ width: `${Math.min(100, h.percentage)}%` }}
                              />
                            </div>
                            <span className="w-14 text-right font-bold text-foreground">{h.percentage}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
          </div>
        )}

        {/* CTA */}
        {isDemoMode() ? <p className="text-sm text-muted-foreground">{isRu ? "Демонстрационный отчёт · экспорт и Telegram недоступны" : "Demo report · export and Telegram unavailable"}</p> : result.deep_dossier?.viewer_tier === "BLACKBOX" || result.deep_dossier?.viewer_tier === "RAW" ? (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-5 text-center">
            <p className="font-mono text-xs text-emerald-300 mb-1 font-semibold">
              {isRu
                ? `⚡ Полный инженерный доступ (${result.deep_dossier.viewer_tier}) активен — все цепочки условий, ABI-привилегии, file:line и кодовые сниппеты разблокированы.`
                : `⚡ Full Engineering Access (${result.deep_dossier.viewer_tier}) Active — all condition chains, ABI privileges, file:line traces & snippets unlocked.`}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
              {!isDemoMode() && taskId && (
                <a
                  href={getScanExportUrl(taskId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-2.5 font-semibold text-primary-foreground transition-all hover:bg-primary-dim text-xs font-mono"
                >
                  <Download size={14} />
                  {isRu ? "Скачать полное JSON-досье" : "Download Full JSON Dossier"}
                </a>
              )}
              <a
                href="https://t.me/BlackOracleBORIS_bot"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-6 py-2.5 font-semibold text-foreground transition-all hover:border-primary text-xs font-mono"
              >
                <Send size={14} />
                {isRu ? "Открыть в Telegram-боте BORIS" : "Open in BORIS Telegram Bot"}
              </a>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-primary/40 bg-radial-red p-5 text-center">
            <p className="font-mono text-xs text-foreground mb-1 font-semibold">
              {isRu
                ? "Полная расшифровка уязвимостей, точные строки кода, граф транзакций и проверка контракта в 1 клик:"
                : "Full vulnerability breakdown, exact code lines, transaction graph & deep audit in 1 click:"}
            </p>
            <p className="font-mono text-[11px] text-muted-foreground mb-4">
              {isRu
                ? "Заберите полный отчёт (RADAR / RAW / BLACKBOX) в официальном Telegram-терминале BORIS"
                : "Unlock the complete report (RADAR / RAW / BLACKBOX) in the official BORIS Telegram terminal"}
            </p>
            <a
              href="https://t.me/BlackOracleBORIS_bot"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-8 py-3 font-semibold text-primary-foreground transition-all hover:bg-primary-dim btn-glow text-sm"
            >
              <Send size={16} />
              {isRu ? "Открыть полный отчёт в Telegram" : "Unlock Full Report in Telegram"}
            </a>
          </div>
        )}

        {/* Single clean disclaimer at bottom */}
        <div className="rounded-lg border border-yellow-500/20 bg-yellow-500/5 px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
          <p className="font-mono text-[11px] text-yellow-400/80">
            {(result as any).disclaimer?.main?.[lang] || (isRu
              ? "⚠️ Наличие поверхности риска не означает активную эксплуатацию. Часть паттернов может быть архитектурным решением."
              : "⚠️ Risk surface presence does not imply active exploitation. Some patterns may be intentional design choices.")}
          </p>
          <span className="font-mono text-[10px] text-muted-foreground">BORIS v2.4</span>
        </div>
      </div>
    </div>
  );
}

function ScopeStat({ value, label, children }: { value: string; label: string; children?: React.ReactNode }) {
  return (
    <div className="shrink-0 min-w-[90px] rounded-lg border border-border bg-background p-2.5 text-center">
      <p className="font-mono text-lg font-bold text-foreground leading-none">{value}</p>
      <p className="text-[10px] text-muted-foreground mt-1">{label}</p>
      {children}
    </div>
  );
}

export default DemoScanner;

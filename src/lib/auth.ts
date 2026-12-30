import { isDemoMode, endDemoMode, LS_DEMO_USER } from "./demo-session";
const API_BASE = import.meta.env.VITE_API_URL || "https://api.black-oracle.com";

export const LS_AUTH_TOKEN = "boris_auth_token";
export const LS_AUTH_USER = "boris_auth_user";

export interface BorisUser {
  capabilities?: { private_console?: boolean };
  is_demo?: boolean;
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
  tier: "GUEST" | "RADAR" | "RAW" | "BLACKBOX" | string;
  tier_expires_at?: number | null;
  ref_balance_usd?: number;
  api_key: string;
  scans_total: number;
  scans_today?: number;
  daily_limit?: number;
  ref_code?: string;
  tg_id?: string;
  tg_username?: string;
  tg_meta?: {
    member_since?: string;
    bonus_scans_today?: number;
    scans_used_today_tg?: number;
    radar_alerts_enabled?: boolean;
    radar_min_score?: number;
    radar_sources?: string[];
    defillama_alerts_enabled?: boolean;
    defillama_min_tvl?: number;
    explorer_alerts_enabled?: boolean;
    explorer_min_score?: number;
    explorer_chains?: string[];
  };
  auth_provider: "email" | "google";
  created_at: number;
}

export interface BorisToolHistoryItem {
  id: number;
  tool: string;
  target: string;
  chain: string;
  summary: string;
  created_at: number;
}

export interface BorisScanRecord {
  task_id: string;
  target: string;
  project?: string;
  verdict?: string;
  patterns_total: number;
  patterns_critical: number;
  patterns_high: number;
  created_at: number;
}

export interface BorisWatchlistItem {
  id: number;
  target: string;
  label: string;
  alert_on_drift: number;
  last_verdict: string;
  created_at: number;
}

export interface BorisRadarAudit {
  address: string;
  chain: string;
  name: string;
  scan_date: string;
  risk_level: string;
  risk_score: number;
  findings_critical: number;
  findings_high: number;
  findings_medium: number;
  findings_low: number;
  findings_total: number;
}

export function getSavedToken(): string | null {
  if (isDemoMode()) return null;
  return localStorage.getItem(LS_AUTH_TOKEN);
}

export function authHeaders(): Record<string, string> {
  const tk = getSavedToken();
  return tk ? { Authorization: `Bearer ${tk}` } : {};
}

export function getSavedUser(): BorisUser | null {
  try {
    const raw = localStorage.getItem(isDemoMode() ? LS_DEMO_USER : LS_AUTH_USER);
    return raw ? (JSON.parse(raw) as BorisUser) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, user: BorisUser) {
  endDemoMode();
  localStorage.setItem(LS_AUTH_TOKEN, token);
  localStorage.setItem(LS_AUTH_USER, JSON.stringify(user));
  window.dispatchEvent(new Event("boris-auth-change"));
}

export function clearAuthSession() {
  localStorage.removeItem(LS_AUTH_TOKEN);
  localStorage.removeItem(LS_AUTH_USER);
  window.dispatchEvent(new Event("boris-auth-change"));
}

export async function apiRegister(email: string, password: string, name?: string, ref?: string) {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, name, ref: ref || undefined }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "Registration failed");
  }
  saveAuthSession(data.token, data.user);
  return data as { token: string; user: BorisUser };
}

export async function apiLogin(email: string, password: string) {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "Invalid credentials");
  }
  saveAuthSession(data.token, data.user);
  return data as { token: string; user: BorisUser };
}

export async function apiGoogleAuth(payload: { credential?: string; access_token?: string }) {
  const res = await fetch(`${API_BASE}/api/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "Google authentication failed");
  }
  saveAuthSession(data.token, data.user);
  return data as { token: string; user: BorisUser };
}

export async function apiGetMe(options: { strict?: boolean; signal?: AbortSignal } = {}): Promise<{
  user: BorisUser;
  scans: BorisScanRecord[];
  watchlist?: BorisWatchlistItem[];
}> {
  // Entitlement checks must never turn transport failures into a cached denial.
  if (options.strict) {
    const token = getSavedToken();
    if (!token) throw Object.assign(new Error("Not authenticated"), { status: 401 });
    const res = await fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: options.signal,
    });
    if (!res.ok) throw Object.assign(new Error(`Profile HTTP ${res.status}`), { status: res.status });
    const data = await res.json();
    if (!data?.user || typeof data.user.id !== "string" || !data.user.capabilities || typeof data.user.capabilities !== "object") {
      throw new Error("Invalid entitlement response");
    }
    return data;
  }
  if (isDemoMode()) {
    const res = await fetch(`${API_BASE}/api/auth/me`, { credentials: "include", headers: {}, cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.user?.is_demo || !data.user.id?.startsWith("demo-session:")) {
      localStorage.removeItem(LS_DEMO_USER);
      throw new Error("Demo session expired or unavailable");
    }
    localStorage.setItem(LS_DEMO_USER, JSON.stringify(data.user));
    window.dispatchEvent(new Event("boris-auth-change"));
    return data;
  }
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  try {
    const res = await fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401 && token !== "boris_guest_demo_offline_token") {
      clearAuthSession();
      throw new Error("Session expired");
    }
    if (res.ok) {
      const data = await res.json();
      if (data.user) {
        localStorage.setItem(LS_AUTH_USER, JSON.stringify(data.user));
      }
      return data;
    }
  } catch {
    // Fallback below if api.black-oracle.com hits ERR_QUIC_PROTOCOL_ERROR in restricted networks
  }
  const savedUser = getSavedUser() || {
    id: "guest-demo-operator",
    email: "demo@black-oracle.com",
    name: "Guest Demo Operator",
    tier: "GUEST",
    api_key: "boris_demo_fae6c34eb1581245e9b0ed103ac48031",
    scans_total: 6,
    scans_today: 0,
    daily_limit: 3,
    auth_provider: "email" as const,
    created_at: 1773330000,
  };
  return {
    user: { ...savedUser, capabilities: { private_console: false } },
    scans: [
      { task_id: "7f296c15-7d62-45b7-b2f3-4e5b82a30e76", target: "dexe-network/DeXe-Protocol", project: "dexe-network/dexe-protocol", verdict: "SIGNIFICANT_SURFACE", patterns_total: 252, patterns_critical: 5, patterns_high: 32, created_at: 1774362999 },
      { task_id: "d3135c50-28ea-4cda-b5cd-9718d8981240", target: "0xdAC17F958D2ee523a2206206994597C13D831ec7", project: "Tether USD (USDT) · TetherToken", verdict: "MODERATE_SURFACE", patterns_total: 206, patterns_critical: 0, patterns_high: 37, created_at: 1773322803 },
      { task_id: "5dbf6741-75db-4287-b725-207dd4dcb730", target: "0xdAC17F958D2ee523a2206206994597C13D831ec7", project: "Tether USD (USDT) · TetherToken", verdict: "MODERATE_SURFACE", patterns_total: 206, patterns_critical: 0, patterns_high: 37, created_at: 1773322359 },
      { task_id: "e4edaf34-72d4-4bf2-8094-18957d3efa41", target: "aave/aave-v3-core", project: "aave/aave-v3-core", verdict: "SIGNIFICANT_SURFACE", patterns_total: 16, patterns_critical: 5, patterns_high: 5, created_at: 1771837420 },
      { task_id: "145b174b-3211-4015-8a38-7976347fb9aa", target: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", project: "Lido Staked Ether (stETH)", verdict: "SIGNIFICANT_SURFACE", patterns_total: 9, patterns_critical: 1, patterns_high: 2, created_at: 1771726707 },
    ],
    watchlist: [],
  };
}

export async function apiRotateKey(): Promise<string> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/rotate-key`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to rotate key");
  const data = await res.json();
  const current = getSavedUser();
  if (current && data.api_key) {
    saveAuthSession(token, { ...current, api_key: data.api_key });
  }
  return data.api_key;
}

export async function apiGetArchivedScan(taskId: string) {
  const res = await fetch(`${API_BASE}/api/auth/scan/${taskId}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error("Scan report not found");
  return res.json();
}

export function getScanExportUrl(taskId: string): string {
  if (isDemoMode()) throw new Error("Export is unavailable in demo sessions");
  const tk = getSavedToken();
  const qs = tk ? `?token=${encodeURIComponent(tk)}` : "";
  return `${API_BASE}/api/auth/scan/${taskId}/export${qs}`;
}

export async function apiAddWatchlist(target: string, label?: string): Promise<BorisWatchlistItem[]> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/watchlist`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ target, label }),
  });
  if (!res.ok) throw new Error("Failed to add to watchlist");
  const data = await res.json();
  return data.watchlist || [];
}

export async function apiRemoveWatchlist(id: number): Promise<void> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/watchlist/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.ok !== true) throw new Error(typeof data?.detail === "string" ? data.detail : "Failed to remove watchlist item");
}

export async function apiGetRadarFeed(params?: {
  tab?: string;
  chain?: string;
  vertical?: string;
  risk_filter?: string;
  language?: string;
  sort?: string;
  q?: string;
  min_score?: number;
  page?: number;
  per_page?: number;
  limit?: number;
}): Promise<any> {
  const qs = new URLSearchParams();
  if (params?.tab) qs.set("tab", params.tab);
  if (params?.chain) qs.set("chain", params.chain);
  if (params?.vertical && params.vertical !== "ALL") qs.set("vertical", params.vertical);
  if (params?.risk_filter && params.risk_filter !== "ALL") qs.set("risk_filter", params.risk_filter);
  if (params?.language && params.language !== "all") qs.set("language", params.language);
  if (params?.sort && params.sort !== "newest") qs.set("sort", params.sort);
  if (params?.q) qs.set("q", params.q);
  if (params?.min_score) qs.set("min_score", String(params.min_score));
  if (params?.page) qs.set("page", String(params.page));
  if (params?.per_page) qs.set("per_page", String(params.per_page));
  if (params?.limit) qs.set("limit", String(params.limit));
  const queryStr = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${API_BASE}/api/auth/radar-feed${queryStr}`, {
    headers: authHeaders(),
  });
  if (!res.ok) return { status: "error", items: [], stats: {} };
  return res.json();
}

export async function apiRunGithubOmniHarvest(
  vertical: string = "ALL",
  customQuery: string = "",
  language: string = ""
): Promise<any> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/tools/github-omni-harvest`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({
      vertical,
      queries_per_vertical: vertical === "ALL" ? 2 : 3,
      custom_query: customQuery || "",
      language: language && language !== "all" ? language : "",
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to run GitHub Omni-Harvester");
  return data;
}

export async function apiUpdateRadarSettings(payload: {
  radar_alerts_enabled?: boolean;
  radar_min_score?: number;
  defillama_alerts_enabled?: boolean;
  explorer_alerts_enabled?: boolean;
  explorer_min_score?: number;
}): Promise<any> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/radar-settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to update radar settings");
  return data;
}

export async function apiEnrichDefillama(slug: string): Promise<any> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/radar-defillama-enrich`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ slug }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to enrich DeFiLlama protocol");
  return data;
}

export async function apiGetHackWriteup(slug: string, title?: string): Promise<any> {
  const qs = new URLSearchParams();
  if (slug) qs.set("slug", slug);
  if (title) qs.set("title", title);
  const res = await fetch(`${API_BASE}/api/tools/hack-writeup?${qs.toString()}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Writeup not found");
  return data;
}

export interface BorisReferral {
  code: string;
  link: string;
  commission_rate: number;
  total_invited: number;
  paid_invited: number;
  pending_payout_usd: number;
  available_balance_usd?: number;
  total_earned_usd?: number;
  total_withdrawn_usd?: number;
  min_withdrawal_usd?: number;
  payouts?: Array<{
    id: string;
    amount_usd: number;
    network: string;
    asset: string;
    destination: string;
    status: string;
    created_at: number;
  }>;
  invited: Array<{ email: string; tier: string; status: string; created_at: number }>;
  tier: string;
}

export async function apiGetReferral(): Promise<BorisReferral | null> {
  const token = getSavedToken();
  if (!token) return null;
  const res = await fetch(`${API_BASE}/api/auth/referral`, {
    headers: { Authorization: "Bearer " + token },
  });
  if (!res.ok) return null;
  return res.json();
}

export async function apiBindReferral(code: string) {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/referral/bind`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to bind referral code");
  return data;
}

export async function apiSyncTelegram(identifier: string) {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/telegram/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ identifier }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Telegram sync failed");
  if (data.user) {
    localStorage.setItem(LS_AUTH_USER, JSON.stringify(data.user));
    window.dispatchEvent(new Event("boris-auth-change"));
  }
  return data;
}

export async function apiInitTelegramDeeplink(): Promise<{
  code: string;
  tg_app_url: string;
  tg_web_url: string;
}> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/telegram/deeplink`, {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to generate Telegram deep link");
  return data;
}

export async function apiGetToolHistory(tool?: string): Promise<BorisToolHistoryItem[]> {
  const token = getSavedToken();
  if (!token) return [];
  const q = tool ? `?tool=${encodeURIComponent(tool)}` : "";
  const res = await fetch(`${API_BASE}/api/tools/history${q}`, {
    headers: { Authorization: "Bearer " + token },
  });
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return data.items || [];
}

export async function apiGetToolHistoryItem(id: number): Promise<any> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/tools/history/${id}`, {
    headers: { Authorization: "Bearer " + token },
  });
  if (!res.ok) throw new Error("History item not found");
  return res.json();
}

export async function apiUpdateProfile(payload: {
  name?: string;
  email?: string;
  avatar_url?: string;
  new_password?: string;
}): Promise<{ token: string; user: BorisUser }> {
  const token = getSavedToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to update profile");
  if (data.token && data.user) {
    saveAuthSession(data.token, data.user);
  }
  return data;
}

// ═══════════════════════════════════════════════════════════════
// CRYPTO PAYMENTS & SUBSCRIPTIONS API
// ═══════════════════════════════════════════════════════════════

export interface BorisPaymentNetwork {
  id: string;
  name: string;
  short: string;
  family: "evm" | "tron" | "solana";
  chain_id: number;
  chain_hex: string;
  fee_hint: string;
  recommended: boolean;
  tokens: string[];
}

export interface BorisPaymentQuote {
  plan_id: string;
  base_tier: string;
  billing: "monthly" | "yearly";
  duration_days: number;
  bonus_days: number;
  total_days: number;
  base_price_usd: number;
  proration_credit_usd: number;
  promo_code: string;
  discount_usd: number;
  final_amount_usd: number;
  ref_balance_usd: number;
  can_pay_with_ref_balance: boolean;
}

export interface BorisPaymentInvoice {
  id: string;
  seq_index: number;
  plan_id: string;
  base_tier: string;
  duration_days: number;
  bonus_days: number;
  base_price_usd: number;
  proration_credit_usd: number;
  promo_code: string;
  discount_usd: number;
  amount_usd: number;
  method: "onchain" | "cryptobot" | "ref_balance";
  network: string;
  asset: string;
  deposit_address: string;
  pay_url: string;
  cb_invoice_id?: number;
  tx_hash?: string;
  paid_amount?: number;
  status: "pending" | "paid" | "expired" | "cancelled";
  remaining_seconds: number;
  created_at: number;
  expires_at: number;
  paid_at?: number | null;
  qr_svg?: string;
  raw_units_str?: string;
  evm_transfer_data?: string;
  network_meta?: {
    name: string;
    short: string;
    family: string;
    chain_id: number;
    chain_hex: string;
    fee_hint: string;
    explorer_addr: string;
    explorer_tx_prefix: string;
    token_contract: string;
    token_decimals: number;
  };
}

export function openCryptoCheckout(opts?: { tier?: "radar" | "raw" | "blackbox"; yearly?: boolean; planId?: string }) {
  const detail = opts || { tier: "raw", yearly: false };
  window.dispatchEvent(new CustomEvent("boris-open-checkout", { detail }));
}

export async function apiGetPaymentPlans(): Promise<{
  plans: Record<string, any>;
  networks: BorisPaymentNetwork[];
  cryptobot_enabled: boolean;
  subscription?: {
    tier: string;
    expires_at: number | null;
    days_remaining: number;
    ref_balance_usd: number;
    ref_earned_usd: number;
  } | null;
}> {
  const res = await fetch(`${API_BASE}/api/payments/plans`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to load payment plans");
  return data;
}

export async function apiQuotePayment(plan_id: string, promo_code?: string): Promise<BorisPaymentQuote> {
  const res = await fetch(`${API_BASE}/api/payments/quote`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ plan_id, promo_code: promo_code || "" }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to calculate quote");
  return data;
}

export async function apiCreatePaymentInvoice(payload: {
  plan_id: string;
  method: "onchain" | "cryptobot" | "ref_balance";
  network?: string;
  asset?: string;
  promo_code?: string;
}): Promise<{ invoice: BorisPaymentInvoice; quote: BorisPaymentQuote }> {
  const res = await fetch(`${API_BASE}/api/payments/create-invoice`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to create invoice");
  return data;
}

export async function apiSwitchInvoiceNetwork(
  invoiceId: string,
  network: string,
  asset: string
): Promise<{ invoice: BorisPaymentInvoice }> {
  const res = await fetch(`${API_BASE}/api/payments/invoice/${invoiceId}/switch-network`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ network, asset }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to switch network");
  return data;
}

export async function apiCheckPaymentInvoice(
  invoiceId: string,
  tx_hash?: string
): Promise<{
  paid: boolean;
  detected_amount: number;
  invoice: BorisPaymentInvoice;
  user_tier: string;
  tier_expires_at?: number | null;
}> {
  const res = await fetch(`${API_BASE}/api/payments/invoice/${invoiceId}/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ tx_hash: tx_hash || "" }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to verify payment");
  return data;
}

export async function apiGetPaymentHistory(): Promise<{
  subscription: { tier: string; expires_at: number | null; days_remaining: number };
  referral_wallet: { balance_usd: number; earned_usd: number; withdrawn_usd: number; min_withdrawal_usd: number };
  invoices: BorisPaymentInvoice[];
  payouts: any[];
  commissions: any[];
}> {
  const res = await fetch(`${API_BASE}/api/payments/history`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to load billing history");
  return data;
}

export async function apiWithdrawReferral(payload: {
  amount_usd?: number;
  network: string;
  asset: string;
  destination: string;
}): Promise<{ ok: boolean; payout_id: string; amount_usd: number; status: string }> {
  const res = await fetch(`${API_BASE}/api/payments/referral/withdraw`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Withdrawal request failed");
  return data;
}

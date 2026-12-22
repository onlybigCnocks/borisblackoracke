const API_BASE = import.meta.env.VITE_API_URL || "https://api.black-oracle.com";
export const LS_DEMO_MODE = "boris_blackbox_demo_mode";
export const LS_DEMO_USER = "boris_blackbox_demo_user";
export interface DemoSession {
 state: "active" | "queued" | "expired";
 position?: number | null;
 expires_at?: number | string | null;
 idle_expires_at?: number | string | null;
 capabilities: Record<string, boolean> | string[];
 limits: Record<string, number | string | null>;
 usage: Record<string, number | string | null>;
}
export function isDemoMode() { return localStorage.getItem(LS_DEMO_MODE) === "1"; }
export function startDemoMode() {
 localStorage.setItem(LS_DEMO_MODE, "1");
 window.dispatchEvent(new Event("boris-auth-change"));
}
export function endDemoMode() {
 localStorage.removeItem(LS_DEMO_MODE); localStorage.removeItem(LS_DEMO_USER);
 window.dispatchEvent(new Event("boris-auth-change"));
}
export class DemoRequestError extends Error {
 constructor(message: string, public status: number) { super(message); }
}
export async function demoRequest<T = DemoSession>(path: string, init: RequestInit = {}): Promise<T> {
 const headers = new Headers(init.headers); headers.delete("Authorization"); headers.delete("X-Boris-Api-Key");
 if (init.body) headers.set("Content-Type", "application/json");
 const res = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: "include", cache: "no-store" });
 const data = await res.json().catch(() => null);
 if (!res.ok || data?.ok === false) throw new DemoRequestError(typeof data?.detail === "string" ? data.detail : `Demo request failed (${res.status})`, res.status);
 return data as T;
}
export async function readDemoSession(init: RequestInit = {}) {
 const session = await demoRequest<DemoSession>("/api/demo/session", init);
 if (!session || !["active", "queued", "expired"].includes(session.state)) throw new Error("Invalid demo session response");
 return session;
}
export function hasLeadingZeroBits(bytes: Uint8Array, difficulty: number) {
 for (let bit = 0; bit < difficulty; bit++) if ((bytes[bit >> 3] & (1 << (7 - (bit & 7)))) !== 0) return false;
 return true;
}
export async function solveDemoChallenge(challenge: {id: string; prefix: string; difficulty: number}, signal?: AbortSignal) {
 if (!challenge.id || typeof challenge.prefix !== "string" || !Number.isInteger(challenge.difficulty) || challenge.difficulty < 1 || challenge.difficulty > 22) throw new Error("Unsupported demo challenge");
 const encoder = new TextEncoder();
 for (let nonce = 0; ; nonce++) {
  signal?.throwIfAborted();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(`${challenge.prefix}:${nonce}`)));
  if (hasLeadingZeroBits(hash, challenge.difficulty)) return String(nonce);
  if (nonce % 256 === 0) await new Promise(resolve => setTimeout(resolve, 0));
 }
}
export async function createDemoSession(signal?: AbortSignal) {
 // An existing HttpOnly visitor cookie is reused without issuing another challenge.
 try { const current = await readDemoSession({signal}); if (current.state !== "expired") return current; } catch (error) { if (signal?.aborted) throw error; }
 const challenge = await demoRequest<{id:string;prefix:string;difficulty:number}>("/api/demo/challenge", {signal});
 const nonce = await solveDemoChallenge(challenge, signal);
 const session = await demoRequest<DemoSession>("/api/demo/session", {method:"POST", body:JSON.stringify({challenge_id:challenge.id,nonce}), signal});
 if (!session || !["active", "queued", "expired"].includes(session.state)) throw new Error("Invalid demo session response");
 return session;
}
export function demoCan(session: DemoSession | null, capability: string) {
 if (!session || session.state !== "active") return false;
 return Array.isArray(session.capabilities) ? session.capabilities.includes(capability) : session.capabilities?.[capability] === true;
}

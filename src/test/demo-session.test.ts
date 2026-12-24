import { afterEach, expect, it, vi } from "vitest";
import { authHeaders, apiGetMe } from "@/lib/auth";
import { demoRequest, hasLeadingZeroBits, startDemoMode, demoCan, solveDemoChallenge, readDemoSession, endDemoMode } from "@/lib/demo-session";
import { webcrypto } from "node:crypto";
import { TextEncoder as NodeTextEncoder } from "node:util";
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });
it("demo mode suppresses stale bearer credentials and never fabricates auth on failure", async () => {
 localStorage.setItem("boris_auth_token", "stale-paid-token"); startDemoMode();
 expect(authHeaders()).toEqual({});
 const fetcher=vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>new Response(JSON.stringify({detail:"Expired"}),{status:401})); vi.stubGlobal("fetch",fetcher);
 await expect(apiGetMe()).rejects.toThrow();
 expect(new Headers(fetcher.mock.calls[0][1]?.headers).entries().next().done).toBe(true);
 expect(fetcher.mock.calls[0][1]).toMatchObject({credentials:"include"});
});
it("demo requests always include cookies and exclude Authorization",async()=>{
 const fetcher=vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>new Response(JSON.stringify({state:"queued",position:2})));vi.stubGlobal("fetch",fetcher);
 await demoRequest("/api/demo/session",{headers:{Authorization:"Bearer stale"}});
 expect(fetcher.mock.calls[0][1].credentials).toBe("include");expect(new Headers(fetcher.mock.calls[0][1].headers).has("Authorization")).toBe(false);
});
it("solves the exact prefix colon decimal nonce SHA-256 contract",async()=>{
 vi.stubGlobal("crypto",webcrypto); vi.stubGlobal("TextEncoder",NodeTextEncoder);
 const {findDemoNonce}=await import("@/lib/demo-pow");
 const nonce=String(findDemoNonce("blackbox-fixture",8,0,100000));
 const digest=new Uint8Array(await webcrypto.subtle.digest("SHA-256",new NodeTextEncoder().encode(`blackbox-fixture:${nonce}`)));
 expect(hasLeadingZeroBits(digest,8)).toBe(true); expect(nonce).toMatch(/^\d+$/);
});
it("denies unknown capabilities and preserves paid storage while suppressing demo headers",()=>{
 expect(demoCan({state:"active",capabilities:{export:true},limits:{},usage:{}},"scan")).toBe(false);
 localStorage.setItem("boris_auth_token","paid-token");startDemoMode();expect(localStorage.getItem("boris_auth_token")).toBe("paid-token");expect(authHeaders()).toEqual({});endDemoMode();expect(authHeaders()).toEqual({Authorization:"Bearer paid-token"});
});
it("rejects malformed status responses instead of granting or inventing a session",async()=>{
 vi.stubGlobal("fetch",vi.fn(async()=>new Response("{}"))); await expect(readDemoSession()).rejects.toThrow("Invalid demo session response");
});
it("checks proof difficulty in bits rather than hexadecimal characters",()=>{
 expect(hasLeadingZeroBits(new Uint8Array([0,0,0x3f]),18)).toBe(true);
 expect(hasLeadingZeroBits(new Uint8Array([0,0,0x40]),18)).toBe(false);
});

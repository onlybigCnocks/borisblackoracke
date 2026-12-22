import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import DemoBlackbox from "@/pages/DemoBlackbox";
vi.mock("@/components/DemoScanner",()=>({default:()=> <div>Allowed scanner</div>}));
vi.mock("react-i18next",()=>({useTranslation:()=>({i18n:{language:"en"}})}));
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();});
it("queued visitors see FIFO position, no scanner and no activity heartbeat from polling",async()=>{
 const fetcher=vi.fn(async (_url:RequestInfo|URL)=>new Response(JSON.stringify({state:"queued",position:3,capabilities:{scan:true},limits:{max_active_sessions:5},usage:{scans:0}})));vi.stubGlobal("fetch",fetcher);
 render(<MemoryRouter><DemoBlackbox /></MemoryRouter>);
 expect(await screen.findByText(/Queue position: 3/)).toBeInTheDocument();
 expect(screen.queryByText("Allowed scanner")).not.toBeInTheDocument();
 expect(fetcher.mock.calls.every(call=>!String(call[0]).includes("/activity"))).toBe(true);
});
it("active session only mounts scanner after a real demo principal and explicit capability",async()=>{
 const fetcher=vi.fn(async(url:RequestInfo|URL)=>new Response(JSON.stringify(String(url).endsWith("/api/auth/me")?{user:{id:"demo-session:test",is_demo:true,tier:"BLACKBOX"},scans:[]}:{state:"active",capabilities:{scan:true},limits:{scans:3},usage:{scans:1}})));vi.stubGlobal("fetch",fetcher);
 render(<MemoryRouter><DemoBlackbox /></MemoryRouter>);
 expect(await screen.findByText("Allowed scanner")).toBeInTheDocument();
 expect(screen.queryByText(/API key/)).not.toBeInTheDocument();
 fireEvent.pointerDown(screen.getByRole("main")); await waitFor(()=>expect(fetcher.mock.calls.some(call=>String(call[0]).endsWith("/api/demo/activity"))).toBe(false));
});

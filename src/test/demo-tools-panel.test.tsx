import {afterEach,expect,it,vi} from "vitest";
import {cleanup,render,screen,fireEvent} from "@testing-library/react";
import DemoToolsPanel from "@/components/DemoToolsPanel";
import {startDemoMode,type DemoSession} from "@/lib/demo-session";
vi.mock("react-i18next",()=>({useTranslation:()=>({i18n:{language:"en"}})}));
const session:DemoSession={state:"active",capabilities:{tools:true},limits:{},usage:{}};
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();});
it("mounts only single tools and never makes auto/control/history requests",()=>{
 startDemoMode();const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);render(<DemoToolsPanel session={session}/>);
 expect(screen.getAllByRole("option").filter(o=>o.parentElement===screen.getByLabelText("Tool"))).toHaveLength(13);
 expect(screen.queryByRole("option",{name:/Sandbox|Trending|Harvest/})).not.toBeInTheDocument();expect(fetcher).not.toHaveBeenCalled();
});
it("submits a real single market payload and renders only provided projected metrics",async()=>{
 startDemoMode();const fetcher=vi.fn(async (_url:RequestInfo|URL,_init?:RequestInit)=>new Response(JSON.stringify({snapshot:{price_usd:123.4},api_key:"NEVER_RENDER",summary:"NEVER_RENDER"})));vi.stubGlobal("fetch",fetcher);
 render(<DemoToolsPanel session={session}/>);fireEvent.change(screen.getByLabelText("Tool"),{target:{value:"market"}});fireEvent.change(screen.getByLabelText("Target"),{target:{value:"eth"}});fireEvent.click(screen.getByRole("button",{name:"Run single request"}));
 expect(await screen.findByText("123.4")).toBeInTheDocument();expect(screen.queryByText(/NEVER_RENDER/)).not.toBeInTheDocument();
 expect(fetcher).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0][0]).toMatch(/\/api\/tools\/market$/);expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({symbol:"ETH"});
});
it.each(["queued","expired"] as const)("%s sessions cannot submit",state=>{startDemoMode();const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);render(<DemoToolsPanel session={{...session,state}}/>);expect(screen.getByRole("button",{name:"Run single request"})).toBeDisabled();expect(fetcher).not.toHaveBeenCalled();});
it("missing capability denies and revoked capability removes old reports",async()=>{
 startDemoMode();vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify({score:4}))));const view=render(<DemoToolsPanel session={session}/>);
 fireEvent.change(screen.getByLabelText("Target"),{target:{value:"0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"}});fireEvent.click(screen.getByRole("button",{name:"Run single request"}));await screen.findByText("4");
 view.rerender(<DemoToolsPanel session={{...session,capabilities:{}}}/>);expect(screen.queryByText("4")).not.toBeInTheDocument();expect(screen.getByRole("button",{name:"Run single request"})).toBeDisabled();
});
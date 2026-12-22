import {afterEach, expect, it, vi} from "vitest";
import {DEMO_TOOLS, buildDemoToolRequest, runDemoTool, projectDemoResult} from "@/lib/demo-tools";
import {startDemoMode} from "@/lib/demo-session";
afterEach(()=>{localStorage.clear();vi.unstubAllGlobals();});
const address="0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
it.each([
 ["holders",{address,chain:"ethereum"}], ["funds-flow",{address,chain:"ethereum",days:14,mode:"auto"}],
 ["market",{symbol:"ETH"}], ["social",{target:"ethereum"}], ["soroban",{target:"USDC"}],
 ["drift-compare",{repo_url:"aave/aave-v3-core"}], ["hack-matcher",{address:"euler",chain:"ethereum"}],
 ["proxy-check",{address,chain:"ethereum"}], ["surface-map",{domain:"aave.com"}], ["flash-spot",{address,chain:"ethereum"}],
 ["address-profile",{address,chain:"ethereum"}], ["zk-audit",{address,chain:"ethereum"}], ["bridges/deep-flow",{address,chain:"ethereum",days:14}]
])("%s preserves the real endpoint payload",(id,body)=>{
 const value=Object.values(body)[0] as string;
 expect(buildDemoToolRequest(id as string,value,"ethereum",14)).toEqual({path:`/api/tools/${id}`,body});
});
it("rejects forbidden tools and multi-target address batches",()=>{
 for(const id of ["sandbox","market/trending","bridges/harvest","radars/control"]) expect(()=>buildDemoToolRequest(id,address,"ethereum",14)).toThrow();
 expect(()=>buildDemoToolRequest("address-profile",`${address},${address}`,"ethereum",14)).toThrow();
 expect(DEMO_TOOLS).toHaveLength(13);
});
it("uses only cookies, preserves paid storage, and rejects application failures",async()=>{
 localStorage.setItem("boris_auth_token","paid");startDemoMode();
 const fetcher=vi.fn(async (_url:RequestInfo|URL,_init?:RequestInit)=>new Response(JSON.stringify({ok:false})));vi.stubGlobal("fetch",fetcher);
 await expect(runDemoTool("holders",address,"ethereum",14)).rejects.toThrow();
 expect(fetcher.mock.calls[0][1]?.credentials).toBe("include");expect(new Headers(fetcher.mock.calls[0][1]?.headers).has("Authorization")).toBe(false);
 expect(localStorage.getItem("boris_auth_token")).toBe("paid");
});
it("projects only known safe metrics and never renders raw/detail/secret fields",()=>{
 const result=projectDemoResult({score:7,api_key:"secret",secret:"sensitive",findings:[{code_snippet:"sensitive"}],summary:"private_key=hidden",snapshot:{price_usd:0,unknown:"hidden"}});
 expect(result).toEqual([{label:"score",value:7},{label:"snapshot.price_usd",value:0}]);
 expect(projectDemoResult({})).toEqual([]);
});
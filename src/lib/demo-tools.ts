import {demoRequest, isDemoMode} from "./demo-session";
// Request contracts mirror ToolsPanel.run; deep-flow mirrors bridge_deep_flow_endpoint.
export const DEMO_TOOLS = [
 {id:"holders",label:"Holders & Whales",input:"EVM address",evm:true},
 {id:"funds-flow",label:"Funds Flow",input:"EVM address",evm:true},
 {id:"market",label:"Market (single symbol)",input:"Symbol, e.g. ETH"},
 {id:"social",label:"Social & OSINT",input:"Handle, project or URL"},
 {id:"soroban",label:"Soroban / Stellar",input:"Asset or Stellar contract"},
 {id:"drift-compare",label:"Audit Drift",input:"GitHub URL or org/repo"},
 {id:"hack-matcher",label:"Hack Matcher",input:"EVM address or search term"},
 {id:"proxy-check",label:"Proxy Inspector",input:"EVM address",evm:true},
 {id:"surface-map",label:"Surface Map",input:"Domain, e.g. aave.com"},
 {id:"flash-spot",label:"Flash / Spot Oracle",input:"EVM address",evm:true},
 {id:"address-profile",label:"Address Profile",input:"One EVM address",evm:true},
 {id:"zk-audit",label:"ZK Audit",input:"One verifier EVM address",evm:true},
 {id:"bridges/deep-flow",label:"Bridge Deep Flow",input:"One bridge EVM address",evm:true},
] as const;
export const DEMO_CHAINS=["ethereum","bsc","polygon","arbitrum","optimism","base"] as const;
export function buildDemoToolRequest(id:string,raw:string,chain:string,days:number) {
 const tool=DEMO_TOOLS.find(t=>t.id===id);
 if(!tool) throw new Error("Tool unavailable in demo");
 const value=raw.trim();
 if(!value || value.length>160 || /[\r\n]/.test(value)) throw new Error("Enter a single target (maximum 160 characters)");
 if(!DEMO_CHAINS.includes(chain as typeof DEMO_CHAINS[number])) throw new Error("Unsupported chain");
 if(!Number.isInteger(days) || days<1 || days>14) throw new Error("Days must be between 1 and 14");
 if("evm" in tool && !/^0x[a-fA-F0-9]{40}$/.test(value)) throw new Error("Enter exactly one 42-character EVM address");
 let body:Record<string,string|number>;
 switch(id) {
  case "market": if(!/^\$?[a-z0-9]{2,12}$/i.test(value)) throw new Error("Enter one 2–12 character ticker"); body={symbol:value.replace(/^\$/,"").toUpperCase()}; break;
  case "social": case "soroban": body={target:value}; break;
  case "drift-compare": if(!/^(https?:\/\/(www\.)?github\.com\/)?[\w.-]+\/[\w.-]+\/?$/.test(value)) throw new Error("Enter a GitHub URL or org/repo"); body={repo_url:value}; break;
  case "surface-map": if(!/^(https?:\/\/)?([a-z\d-]+\.)+[a-z]{2,24}(\/.*)?$/i.test(value)) throw new Error("Enter a domain"); body={domain:value}; break;
  case "funds-flow": body={address:value,chain,days,mode:"auto"}; break;
  case "bridges/deep-flow": body={address:value,chain,days}; break;
  default: body={address:value,chain};
 }
 return {path:`/api/tools/${id}`,body};
}
export async function runDemoTool(id:string,target:string,chain:string,days:number,signal?:AbortSignal):Promise<unknown> {
 if(!isDemoMode()) throw new Error("Visitor session required");
 const {path,body}=buildDemoToolRequest(id,target,chain,days);
 const result=await demoRequest<unknown>(path,{method:"POST",body:JSON.stringify(body),signal});
 if(!result || typeof result!=="object" || Array.isArray(result)) throw new Error("Invalid tool response");
 const status=result as Record<string,unknown>;
 if(status.success===false || status.error) throw new Error("Tool operation failed; no report available");
 return result;
}
// Only explicit aggregate fields are rendered. No JSON tree, code, secret, raw text,
// arbitrary nested payload, outbound URL, copy/export control or missing-data fallback.
const METRICS=new Set(["score","confidence","risk_score","manipulation_risk","fundamental_weakness","crowd_overcrowding","organic_probability","signals_total","total_holders","holders_count","top10_pct","top10_holders_pct","real_top10_pct","pools_pct","concentration","days","transactions_count","total_transactions","inflow_usd","outflow_usd","net_flow_usd","total_volume_usd","total_in_usd","total_out_usd","price_usd","market_cap","volume_24h","price_change_24h","price_change_7d","price_change_30d","total_liquidity_usd","liquidity_usd","tvl_usd","risk_count","findings_count","critical_count","high_count","medium_count","low_count","contracts_count","total_contracts","total_matches","total_results","matches_count","addresses_count","followers_count","commits_count","audits_count","files_changed","lines_added","lines_removed","is_proxy","is_verified","is_contract","has_admin","upgradeable","verified"]);
const GROUPS=new Set(["snapshot","summary","stats","metrics","risk","holders","flow","funds_flow","proxy","analysis","result","profile","audit","market","social","soroban","bridge","coverage"]);
const ENUMS:Record<string,Set<string>>={level:new Set(["CRITICAL","HIGH","MEDIUM","LOW","UNKNOWN"]),status:new Set(["done","completed","partial","unavailable","unknown","queued","running","failed"]),severity:new Set(["CRITICAL","HIGH","MEDIUM","LOW","INFO","UNKNOWN"]),chain:new Set(DEMO_CHAINS)};
export function projectDemoResult(result:unknown):Array<{label:string;value:number|boolean|string}> {
 const output:Array<{label:string;value:number|boolean|string}>=[];
 function visit(value:unknown,prefix:string,depth:number) {
  if(!value || typeof value!=="object" || Array.isArray(value) || depth>3) return;
  for(const [key,item] of Object.entries(value)) {
   const label=prefix?`${prefix}.${key}`:key;
   if(METRICS.has(key) && ((typeof item==="number" && Number.isFinite(item)) || typeof item==="boolean")) output.push({label,value:item});
   else if(ENUMS[key]?.has(String(item))) output.push({label,value:String(item)});
   else if(GROUPS.has(key)) visit(item,label,depth+1);
  }
 }
 visit(result,"",0);return output;
}

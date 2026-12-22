import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DemoScanner, {ResultTeaser} from "@/components/DemoScanner";
import {startDemoMode} from "@/lib/demo-session";
vi.mock("react-i18next",()=>({useTranslation:()=>({i18n:{language:"en"}})}));
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();});
it("BLACKBOX result hides every export action even if payload incorrectly allows downloads",()=>{
 startDemoMode();
 const result:any={status:"done",target:"fixture",project:"fixture",verdict:"CLEAN",verdict_label:{en:"Clean",ru:""},scope:{patterns_total:0},facts:{en:[],ru:[]},layers:{},deep_dossier:{viewer_tier:"BLACKBOX",download_allowed:true}};
 render(<ResultTeaser result={result} isRu={false} taskId="fixture"/>);
 expect(screen.queryByRole("link",{name:/Download/})).not.toBeInTheDocument();
});
it("visitor scanner cannot restore or remove a paid scanner's persisted slots",()=>{
 localStorage.setItem("boris_active_scans_v2",JSON.stringify([{taskId:"paid-scan",target:"paid-target",startTime:Date.now()}]));
 localStorage.setItem("boris_demo_taskId","paid-scan");startDemoMode();
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);render(<DemoScanner/>);
 expect(screen.queryByText("paid-target")).not.toBeInTheDocument();expect(localStorage.getItem("boris_demo_taskId")).toBe("paid-scan");expect(fetcher).not.toHaveBeenCalled();
});

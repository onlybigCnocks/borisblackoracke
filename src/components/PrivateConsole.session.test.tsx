import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PrivateConsole from "./PrivateConsole";
const identity = vi.hoisted(() => ({ capability: true, token: "test-session", pending: null as null | Promise<any> }));
vi.mock("@/lib/auth", () => ({ getSavedToken: () => identity.token, authHeaders: () => ({Authorization:`Bearer ${identity.token}`}), apiGetMe: () => identity.pending || Promise.resolve({user:{capabilities:{private_console:identity.capability}}}) }));
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();identity.capability=true;identity.token='test-session';identity.pending=null;});
async function open(){vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status:200})));await act(async()=>{render(<PrivateConsole/>)});await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Private console'})));return screen.getByTitle('Private console');}
it('retains the same frame across minute refresh and focus with unchanged permission',async()=>{
 vi.useFakeTimers();const frame=await open();
 await act(async()=>vi.advanceTimersByTimeAsync(60000));expect(screen.getByTitle('Private console')).toBe(frame);
 await act(async()=>window.dispatchEvent(new Event('focus')));expect(screen.getByTitle('Private console')).toBe(frame);
});
it('does not tear down the frame while a same-session refresh is pending',async()=>{
 const frame=await open();let finish!:(v:any)=>void;identity.pending=new Promise(r=>finish=r);
 await act(async()=>window.dispatchEvent(new Event('focus')));expect(screen.getByTitle('Private console')).toBe(frame);
 await act(async()=>finish({user:{capabilities:{private_console:true}}}));expect(screen.getByTitle('Private console')).toBe(frame);
});
it('revokes immediately when token changes and never restores the old frame',async()=>{
 await open();identity.token='changed';identity.capability=false;
 await act(async()=>window.dispatchEvent(new Event('boris-auth-change')));expect(screen.queryByTitle('Private console')).not.toBeInTheDocument();
});
it('rejects an in-flight admission when permission is revoked',async()=>{
 let finish!:(v:any)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise(r=>finish=r)));
 await act(async()=>render(<PrivateConsole/>));fireEvent.click(screen.getByRole('button',{name:'Private console'}));
 identity.capability=false;await act(async()=>window.dispatchEvent(new Event('boris-auth-change')));
 await act(async()=>finish(new Response('{}',{status:200})));expect(screen.queryByTitle('Private console')).not.toBeInTheDocument();
});
it('suspends on transport failure and restores the same frame after retry',async()=>{
 vi.useFakeTimers();const frame=await open();identity.pending=Promise.reject(new TypeError('Failed to fetch'));
 await act(async()=>window.dispatchEvent(new Event('focus')));expect(screen.getByTitle('Private console')).toBe(frame);expect(frame).not.toBeVisible();
 identity.pending=null;await act(async()=>vi.advanceTimersByTimeAsync(5000));
 expect(screen.getByTitle('Private console')).toBe(frame);expect(frame).toBeVisible();
});
it('renews private cookie without rebuilding the frame',async()=>{
 vi.useFakeTimers();const frame=await open();await act(async()=>vi.advanceTimersByTimeAsync(300000));
 expect(fetch).toHaveBeenCalledTimes(2);expect(screen.getByTitle('Private console')).toBe(frame);
});
it('removes the frame on confirmed authentication rejection',async()=>{
 await open();identity.pending=Promise.reject(Object.assign(new Error('denied'),{status:403}));
 await act(async()=>window.dispatchEvent(new Event('focus')));expect(screen.queryByTitle('Private console')).not.toBeInTheDocument();
});
it('focus during successful open does not discard admission',async()=>{
 let finish!:(v:any)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise(r=>finish=r)));
 await act(async()=>render(<PrivateConsole/>));fireEvent.click(screen.getByRole('button',{name:'Private console'}));
 await act(async()=>window.dispatchEvent(new Event('focus')));
 await act(async()=>finish(new Response('{}',{status:200})));expect(screen.getByTitle('Private console')).toBeInTheDocument();
});

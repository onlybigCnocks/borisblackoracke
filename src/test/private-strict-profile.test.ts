import { afterEach, expect, it, vi } from 'vitest';
import { apiGetMe } from '@/lib/auth';
afterEach(()=>{vi.unstubAllGlobals();localStorage.clear();});
it('strict entitlement fetch rejects server outages rather than fabricating denied capabilities',async()=>{
 localStorage.setItem('boris_auth_token','test-token');vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status:503})));
 await expect(apiGetMe({strict:true})).rejects.toMatchObject({status:503});
});
it('strict profile propagates network failure',async()=>{
 localStorage.setItem('boris_auth_token','test-token');vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError('offline')));
 await expect(apiGetMe({strict:true})).rejects.toThrow('offline');
});
it('strict profile preserves typed denial and does not clear a replacement identity',async()=>{
 localStorage.setItem('boris_auth_token','new-token');vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status:401})));
 await expect(apiGetMe({strict:true})).rejects.toMatchObject({status:401});expect(localStorage.getItem('boris_auth_token')).toBe('new-token');
});
it('strict profile accepts an explicit empty capability set as a real profile',async()=>{
 localStorage.setItem('boris_auth_token','test-token');const body={user:{id:'ordinary',capabilities:{}}};
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify(body),{status:200})));
 await expect(apiGetMe({strict:true})).resolves.toEqual(body);
});
it('strict profile rejects malformed successful payload',async()=>{
 localStorage.setItem('boris_auth_token','test-token');vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{"user":{}}',{status:200})));
 await expect(apiGetMe({strict:true})).rejects.toThrow('Invalid entitlement');
});

import {it,expect,vi,afterEach} from 'vitest';
import {solveDemoChallenge} from '@/lib/demo-session';
class WorkerFixture {
 static last:WorkerFixture;
 onmessage:any;onerror:any;postMessage=vi.fn();terminate=vi.fn();
 constructor(){WorkerFixture.last=this;}
}
afterEach(()=>vi.unstubAllGlobals());
it('runs proof in worker and terminates it after success',async()=>{
 vi.stubGlobal('Worker',WorkerFixture);
 const promise=solveDemoChallenge({id:'id',prefix:'prefix',difficulty:18});
 WorkerFixture.last.onmessage({data:{nonce:'42'}});
 expect(await promise).toBe('42');expect(WorkerFixture.last.terminate).toHaveBeenCalledOnce();
});
it('aborting admission terminates the worker',async()=>{
 vi.stubGlobal('Worker',WorkerFixture);const c=new AbortController();
 const promise=solveDemoChallenge({id:'id',prefix:'prefix',difficulty:18},c.signal);
 c.abort();await expect(promise).rejects.toThrow();expect(WorkerFixture.last.terminate).toHaveBeenCalledOnce();
});
it('worker failures are surfaced instead of creating a fake session',async()=>{
 vi.stubGlobal('Worker',WorkerFixture);
 const promise=solveDemoChallenge({id:'id',prefix:'prefix',difficulty:18});WorkerFixture.last.onerror();
 await expect(promise).rejects.toThrow('worker unavailable');
});

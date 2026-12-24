import {findDemoNonce} from './demo-pow';
self.onmessage=(event:MessageEvent<{prefix:string;difficulty:number}>)=>{
 const {prefix,difficulty}=event.data;
 if(typeof prefix!=='string'||!Number.isInteger(difficulty)||difficulty<1||difficulty>22){self.postMessage({error:'Unsupported demo challenge'});return;}
 const deadline=performance.now()+90000;
 for(let start=0;performance.now()<deadline;start+=4096){
  const nonce=findDemoNonce(prefix,difficulty,start,4096);
  if(nonce!==null){self.postMessage({nonce:String(nonce)});return;}
 }
 self.postMessage({error:'Browser verification timed out; please retry'});
};

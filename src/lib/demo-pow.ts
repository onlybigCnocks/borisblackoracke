import {sha256} from '@noble/hashes/sha256';
export function hasLeadingZeroBits(bytes:Uint8Array,difficulty:number) {
 for(let bit=0;bit<difficulty;bit++) if((bytes[bit>>3] & (1<<(7-(bit&7))))!==0)return false;
 return true;
}
export function findDemoNonce(prefix:string,difficulty:number,start:number,count:number):number|null {
 const encoder=new TextEncoder();
 for(let nonce=start;nonce<start+count;nonce++) {
  if(hasLeadingZeroBits(sha256(encoder.encode(`${prefix}:${nonce}`)),difficulty))return nonce;
 }
 return null;
}

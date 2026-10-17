// SPDX-License-Identifier: MIT
// Receive-only boundary for an actual Worker MessageEvent structured clone.
// Never call this on a borrowed caller object: it freezes the received tree.
// Direct factories/bridge/default boundedData keep their independent copies.
export function ownReceivedWorkerPacket(value){
 const maximum=524288,targets=[];let nodes=0;
 function visit(v,depth){
  if(++nodes>8192||depth>20)throw Error('worker-data-tree-cap');
  if(v===null||typeof v==='boolean')return;
  if(typeof v==='number'){if(!Number.isFinite(v))throw Error('worker-finite-data');return;}
  if(typeof v==='string'){if(v.length>maximum)throw Error('worker-string-cap');return;}
  if(!v||typeof v!=='object')throw Error('worker-plain-data');
  const prototype=Object.getPrototypeOf(v);
  // Actual structured-cloned arrays have the receiver's Array.prototype. Do
  // not turn a forged direct-handler object into a trusted ownership claim.
  if(Array.isArray(v)){
   if(prototype!==Array.prototype)throw Error('worker-noncanonical-clone-array');
   if(v.length>2048)throw Error('worker-array-cap');
   const keys=Reflect.ownKeys(v);if(keys.length!==v.length+1||keys.some(key=>key!=='length'&&(typeof key!=='string'||!/^(0|[1-9][0-9]*)$/.test(key)||Number(key)>=v.length)))throw Error('worker-noncanonical-clone-array-keys');
   for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value'in d))throw Error('worker-array-hole');if(!d.enumerable)throw Error('worker-noncanonical-clone-property');visit(d.value,depth+1);}
  }else{
   if(![Object.prototype,null].includes(prototype))throw Error('worker-plain-data');
   const keys=Reflect.ownKeys(v);if(keys.length>128||keys.some(k=>typeof k!=='string'))throw Error('worker-object-cap');
   for(const key of keys){const d=Object.getOwnPropertyDescriptor(v,key);if(!d||!('value'in d))throw Error('worker-data-accessor');if(!d.enumerable)throw Error('worker-noncanonical-clone-property');visit(d.value,depth+1);}
  }
  targets.push(v);
 }
 visit(value,0);
 // Keep exactly the existing JSON/UTF8 wire-byte check. Freezing happens only
 // after complete validation, so an invalid ordinary clone is not half-frozen.
 const text=JSON.stringify(value);let bytes=0;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);bytes+=c<128?1:c<2048?2:c>=0xd800&&c<=0xdbff&&i+1<text.length&&text.charCodeAt(i+1)>=0xdc00&&text.charCodeAt(i+1)<=0xdfff?(i++,4):3;if(bytes>maximum)throw Error('worker-encoded-cap');}
 for(const target of targets)Object.freeze(target);
 return value;
}

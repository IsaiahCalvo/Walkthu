// SPDX-License-Identifier: MIT
// Exact experimental artifact authority, never physical calibration/acquisition evidence.
export const PROTOCOL='walkthu-provided-public-flow-grid32-runtime/v1';
export const AUTHORITY='provided-TUMVI-room1-calibration-no-phone-authority';
export const TRANSPORT='walkthu-provided-public-flow-grid32-worker/v1';
export const ARTIFACTS=Object.freeze({frontend:Object.freeze({sha256:'656101f6602030bbd026f77c1e59949894ff7173e4bd9d307e937eb0f3357b3c',bytes:3274979}),backend:Object.freeze({sha256:'659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701',bytes:4658684}),lineagePolicy:'rolling-four-mature-sets-v1',numericalParity:'failed',geometricVerification:null});
// Structured clone is owned but still bounded; no accessor/prototype or executable data.
export function boundedData(value,maximum){
 let nodes=0;
 function visit(v,depth){if(++nodes>8192||depth>20)throw Error('worker-data-tree-cap');if(v===null||typeof v==='boolean')return v;if(typeof v==='number'){if(!Number.isFinite(v))throw Error('worker-finite-data');return v;}if(typeof v==='string'){if(v.length>maximum)throw Error('worker-string-cap');return v;}if(!v||typeof v!=='object'||![Object.prototype,null,Array.prototype].includes(Object.getPrototypeOf(v)))throw Error('worker-plain-data');if(Array.isArray(v)){if(v.length>2048)throw Error('worker-array-cap');return Array.from({length:v.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value'in d))throw Error('worker-array-hole');return visit(d.value,depth+1);});}const keys=Reflect.ownKeys(v);if(keys.length>128||keys.some(k=>typeof k!=='string'))throw Error('worker-object-cap');return Object.fromEntries(keys.map(k=>{const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!('value'in d))throw Error('worker-data-accessor');return[k,visit(d.value,depth+1)];}));}
 const owned=visit(value,0),text=JSON.stringify(owned);let bytes=0;for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);bytes+=c<128?1:c<2048?2:c>=0xd800&&c<=0xdbff&&i+1<text.length&&text.charCodeAt(i+1)>=0xdc00&&text.charCodeAt(i+1)<=0xdfff?(i++,4):3;if(bytes>maximum)throw Error('worker-encoded-cap');}return owned;
}

export const DURABLE='walkthu-provided-public-flow-grid32-durable/v1';
export const PROFILE='walkthu-provided-public-flow-grid32-profile/v1';

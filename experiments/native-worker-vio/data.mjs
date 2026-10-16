// Original MIT. Bounded plain-data ownership, not native/hardware qualification.
export const MAX_NS = 9223372036854775807n;
export function object(v) { if (!v || typeof v !== 'object' || Array.isArray(v) || ![Object.prototype, null].includes(Object.getPrototypeOf(v))) throw Error('plain-data-required'); return v; }
export function own(v,k) { const p=Object.getOwnPropertyDescriptor(object(v),k); if(!p || !('value' in p))throw Error('missing-or-accessor:'+k);return p.value; }
export function text(v,cap=128) {if(typeof v!=='string'||v.length<1||v.length>cap||!/^[\x21-\x7e]+$/.test(v))throw Error('identifier-cap');return v;}
export function finite(v,cap=1e6) {if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>cap)throw Error('finite-number-cap');return v;}
export function integer(v,low=0,high=Number.MAX_SAFE_INTEGER) {finite(v,Number.MAX_SAFE_INTEGER);if(!Number.isSafeInteger(v)||v<low||v>high)throw Error('integer-cap');return v;}
export function ns(v) {if(typeof v!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(v)||BigInt(v)>MAX_NS)throw Error('exact-ns-required');return BigInt(v);}
export function array(v,cap) {if(!Array.isArray(v)||v.length>cap)throw Error('array-cap');return Array.from({length:v.length},(_,i)=>{const p=Object.getOwnPropertyDescriptor(v,String(i));if(!p||!('value'in p))throw Error('array-hole-or-accessor');return p.value;});}
export function tuple(v,n) {const a=array(v,n);if(a.length!==n)throw Error('tuple-length');return a.map(x=>finite(x));}
export function freeze(v) {if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
export function reported(v,read) {if(own(v,'state')!=='reported')throw Error('native-field-not-reported');return read(own(v,'value'));}
export function copyData(v,cap=131072) {
 let nodes=0;
 const visit=(x,depth)=>{if(++nodes>8192||depth>16)throw Error('data-tree-cap');if(x===null||typeof x==='boolean'||typeof x==='string'){if(typeof x==='string'&&x.length>cap)throw Error('data-string-cap');return x;}if(typeof x==='number')return finite(x,Number.MAX_SAFE_INTEGER);if(Array.isArray(x))return array(x,2048).map(a=>visit(a,depth+1));object(x);const keys=Reflect.ownKeys(x);if(keys.length>128||keys.some(k=>typeof k!=='string'))throw Error('data-object-cap');return Object.fromEntries(keys.map(k=>[k,visit(own(x,k),depth+1)]));};
 const owned=visit(v,0);if(new TextEncoder().encode(JSON.stringify(owned)).length>cap)throw Error('encoded-data-cap');return freeze(owned);
}

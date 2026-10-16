// SPDX-License-Identifier: MIT
import type {NativeAuxiliaryBatch} from "./native-types";
import type {NativeAuxiliaryOwner, NativeAuxiliaryReceipt, NativeAuxiliaryResult} from "./adapter";
type NativeAuxiliaryRoutingAddress = {ownerId:string;walkthroughId:string;navigationNonce:string;requestId:string;webSessionId:string};

/** Separate optional journal transport. None of these messages grants a VIO pose. */
export const NATIVE_AUXILIARY_SCHEMA = "walkthu-native-auxiliary/v1" as const;
export const NATIVE_AUXILIARY_BYTES = 128 * 1024;
export const NATIVE_AUXILIARY_CREDIT_MS = 1000;
export type NativeAuxiliaryAddress = NativeAuxiliaryRoutingAddress & {schema:typeof NATIVE_AUXILIARY_SCHEMA};
export type NativeAuxiliaryDelivery = Readonly<{
  sourceOwner:NativeAuxiliaryOwner;
  sourceReceipt:NativeAuxiliaryReceipt;
  sourceBatch:NativeAuxiliaryBatch;
  nativeResult:NativeAuxiliaryResult;
}>;
export type NativeAuxiliaryCounters = Readonly<{dropped:number;failed:number;unknown:number}>;
export type NativeAuxiliaryPacket = NativeAuxiliaryAddress & {
  kind:"batch";creditId:string;creditSequence:number;nativeSessionEpoch:string;
  delivery:NativeAuxiliaryDelivery;transport:NativeAuxiliaryCounters;
};
/** Own data only, bounded before serialization; never invoke caller accessors. */
export function auxiliaryCopy(input:unknown):unknown {
  let count=0,chars=0;const active=new Set<object>();
  function copy(value:unknown,depth:number):unknown {
    if(++count>16384||depth>18)throw Error("auxiliary-structure-cap");
    if(value===null||typeof value==="boolean")return value;
    if(typeof value==="number"){if(!Number.isFinite(value))throw Error("auxiliary-nonfinite");return value;}
    if(typeof value==="string"){if((chars+=value.length)>NATIVE_AUXILIARY_BYTES)throw Error("auxiliary-text-cap");return value;}
    if(typeof value!=="object"||active.has(value))throw Error("auxiliary-owned-data-required");
    const array=Array.isArray(value),proto=Object.getPrototypeOf(value);
    if(array?proto!==Array.prototype:proto!==Object.prototype&&proto!==null)throw Error("auxiliary-owned-data-required");
    const fields=Object.getOwnPropertyDescriptors(value as object);
    if(Reflect.ownKeys(fields).some(k=>typeof k!=="string")||Object.entries(fields).some(([k,d])=>!("value"in d)||k==="__proto__"))throw Error("auxiliary-accessor-rejected");
    active.add(value);let result:unknown;
    if(array){const length=fields.length?.value;if(!Number.isInteger(length)||length<0||length>128||Object.keys(fields).length!==length+1)throw Error("auxiliary-dense-array-required");const out:unknown[]=[];for(let i=0;i<length;i++){if(!fields[String(i)])throw Error("auxiliary-array-hole");out.push(copy(fields[String(i)].value,depth+1));}result=out;}
    else{const out:Record<string,unknown>=Object.create(null);for(const key of Object.keys(fields).sort())out[key]=copy(fields[key].value,depth+1);result=out;}
    active.delete(value);return result;
  }
  return copy(input,0);
}
/** Browser and Hermes-compatible byte count; no TextEncoder/polyfill assumption. */
export function auxiliaryUtf8Bytes(text:string):number {
  let bytes=0;
  for(let i=0;i<text.length;i++){const code=text.codePointAt(i)!;bytes+=code<=127?1:code<=2047?2:code<=65535?3:4;if(code>65535)i++;}
  return bytes;
}
export function auxiliaryEncoded(value:unknown):string|null {
  try{const text=JSON.stringify(auxiliaryCopy(value));return text.length<=NATIVE_AUXILIARY_BYTES&&auxiliaryUtf8Bytes(text)<=NATIVE_AUXILIARY_BYTES?text:null;}catch{return null;}
}
export function auxiliaryJson(value:unknown):Record<string,unknown>|null {
  if(typeof value!=="string"||value.length>NATIVE_AUXILIARY_BYTES||auxiliaryUtf8Bytes(value)>NATIVE_AUXILIARY_BYTES)return null;
  try{const row=JSON.parse(value);return row&&typeof row==="object"&&!Array.isArray(row)?row:null;}catch{return null;}
}
export function auxiliaryAddressMatches(row:Record<string,unknown>,address:NativeAuxiliaryRoutingAddress):boolean {
  return row.schema===NATIVE_AUXILIARY_SCHEMA&&row.ownerId===address.ownerId&&row.walkthroughId===address.walkthroughId&&row.navigationNonce===address.navigationNonce&&row.requestId===address.requestId&&row.webSessionId===address.webSessionId;
}

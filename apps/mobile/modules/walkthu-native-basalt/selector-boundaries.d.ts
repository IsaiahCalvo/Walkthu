// SPDX-License-Identifier: MIT
// Exact existing JS export shapes for the strict selector check. No runtime authority is inferred.
declare module "*native-worker-vio/data.mjs" {
 export const MAX_NS:bigint;
 export function object(value:unknown):Record<string,unknown>;
 export function own(value:unknown,key:PropertyKey):unknown;
 export function text(value:unknown,cap?:number):string;
 export function finite(value:unknown,cap?:number):number;
 export function integer(value:unknown,low?:number,high?:number):number;
 export function ns(value:unknown):bigint;
 export function array(value:unknown,cap:number):unknown[];
 export function tuple(value:unknown,length:number):number[];
 export function freeze<T>(value:T):T;
 export function reported<T>(value:unknown,read:(field:unknown)=>T):T;
 export function copyData(value:unknown,cap?:number):unknown;
}
declare module "*basalt-generic-native-worker/software-artifact.mjs" {
 export const PROCESSING_ID:string;
 export const PROCESSING_IMPLEMENTATION_SHA256:string;
 export const SOFTWARE_ARTIFACT:Readonly<{
  id:string;moduleSha256:string;moduleBytes:number;hostSha256:string;qualificationReceiptSha256:string;
  qualificationScope:string;modelAuthority:string;nativeQualified:false;physicalAccuracy:null;hardwareCalibration:null;
 }>;
}

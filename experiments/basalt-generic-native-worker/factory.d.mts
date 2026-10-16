import type {OriginalFlowFactory} from './controller.mjs';
export {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';
/** Construct only in the verified local Worker bootstrap. No caller URLs/registry. */
export function createGenericOriginalFlowNativeFactory(options:{
 readArtifact(id:string,kind:'module'|'host'):Promise<Uint8Array>|Uint8Array;
 frontendHost:{create(payload:unknown,trace?:unknown):Promise<unknown>};
 frontendModule:Uint8Array;trace?(stage:string,metadata?:unknown):void;crypto?:Crypto;
}):OriginalFlowFactory & Readonly<{cancel():boolean}>;

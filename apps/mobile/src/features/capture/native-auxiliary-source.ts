// SPDX-License-Identifier: MIT
import type {NativeAuxiliaryBatch} from "./indoor-capture-controller";
import {createNativeAuxiliaryAdapter,type NativeAuxiliaryOwner,type NativeAuxiliaryReceipt} from "../../../../../experiments/native-auxiliary-adapter/adapter";
import {createNativeAuxiliaryProcessorPort} from "../../../../../experiments/native-auxiliary-adapter/processor-port";
import {auxiliaryCopy,type NativeAuxiliaryDelivery} from "../../../../../experiments/native-auxiliary-adapter/transport";
export type NativeAuxiliarySourceScope=Readonly<{controllerId:string;generation:number;nativeSessionEpoch:string|null;active:boolean}>;

/** Optional journal-only source owned by the actual capture controller admission. */
export function createNativeAuxiliarySource(ownerScope:string,nowMs:()=>number,publish:(delivery:NativeAuxiliaryDelivery)=>void){
  let closed=false,current:{scope:NativeAuxiliarySourceScope;owner:NativeAuxiliaryOwner;port:ReturnType<typeof createNativeAuxiliaryProcessorPort>}|null=null,index=0,pending:NativeAuxiliaryBatch|null=null,receipt:NativeAuxiliaryReceipt|null=null;
  const counters={failed:0,unknown:0};const bump=(k:keyof typeof counters)=>{counters[k]=Math.min(Number.MAX_SAFE_INTEGER,counters[k]+1);};
  return Object.freeze({
    scope(scope:NativeAuxiliarySourceScope){
      if(closed)return;
      if(!scope.active||scope.nativeSessionEpoch===null){if(current?.scope.controllerId===scope.controllerId){current.port.close();current=null;}return;}
      if(current?.scope.controllerId===scope.controllerId&&current.scope.generation===scope.generation&&current.scope.nativeSessionEpoch===scope.nativeSessionEpoch)return;
      current?.port.close();current=null;index=0;
      try{
        if(!Number.isSafeInteger(scope.generation)||scope.generation<0||!scope.controllerId||scope.controllerId.length>256)throw Error("invalid-owned-auxiliary-scope");
        const owner:NativeAuxiliaryOwner={ownerScope,nativeSessionEpoch:scope.nativeSessionEpoch,registrationEpoch:`${scope.nativeSessionEpoch}:sensor-registrations`,clockScope:{sessionId:ownerScope,sourceClockId:"android-elapsed-realtime",sourceEpoch:scope.nativeSessionEpoch,hostClockId:"native-js-performance",hostEpoch:scope.controllerId}};
        const adapter=createNativeAuxiliaryAdapter(owner);
        const port=createNativeAuxiliaryProcessorPort({adapter,currentReceipt:()=>receipt,publish(result){if(result.status!=="accepted"||pending===null||receipt===null){bump(result.status==="failed"?"failed":"unknown");return undefined;}const deepFreeze=<T,>(value:T):T=>{if(value&&typeof value==="object"){for(const v of Object.values(value))deepFreeze(v);Object.freeze(value);}return value;};
          const delivery=deepFreeze({sourceOwner:owner,sourceReceipt:receipt,sourceBatch:auxiliaryCopy(pending) as NativeAuxiliaryBatch,nativeResult:result});
          const returned:unknown=publish(delivery);if(returned!==undefined){try{Promise.prototype.then.call(returned,()=>undefined,()=>undefined);}catch{/* Non-Promise. */}throw Error("synchronous-auxiliary-sink-required");}return undefined;},failure(){bump("failed");}});
        current={scope,owner,port};
      }catch{bump("failed");}
    },
    processAuxiliary(batch:NativeAuxiliaryBatch){
      if(closed||current===null||pending!==null){bump("unknown");return;}
      try{if(index===Number.MAX_SAFE_INTEGER)throw Error("auxiliary-source-sequence-exhausted");pending=batch;receipt={ownerScope,nativeSessionEpoch:current.owner.nativeSessionEpoch,eventIndex:++index,receivedSessionMs:nowMs()};current.port.processAuxiliary(batch);}catch{bump("failed");current.port.close();}finally{pending=null;receipt=null;}
    },
    close(){closed=true;current?.port.close();current=null;pending=null;receipt=null;},
    diagnostics(){return Object.freeze({...counters});},
  });
}

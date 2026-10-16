// SPDX-License-Identifier: MIT
// Authored source-aligned DTOs only; these are not Android measurements.
import {batch,owner,receipt} from "../../../../../../experiments/native-auxiliary-adapter/fixtures";
import {createNativeAuxiliaryAdapter} from "../../../../../../experiments/native-auxiliary-adapter/adapter";
import type {NativeAuxiliaryDelivery} from "./native-auxiliary-protocol";
export function nativeAuxiliaryFixture(requestId:string,index=0,epoch="native-session"):NativeAuxiliaryDelivery {
  const sourceOwner={...owner,ownerScope:requestId,nativeSessionEpoch:epoch,registrationEpoch:`${epoch}:sensor-registrations`,clockScope:{...owner.clockScope,sessionId:requestId,sourceEpoch:epoch,hostClockId:"native-js-performance",hostEpoch:"authored-controller-1"}};
  const sourceReceipt={...receipt(index,100+index),ownerScope:requestId,nativeSessionEpoch:epoch};
  const original=batch(index),sourceBatch={...original,sessionEpoch:epoch,token:`${epoch}:auxiliary:callback-${index+1}`,samples:original.samples.map(s=>({...s,registrationId:`${epoch}:registered-${s.kind}`,registrationEpoch:sourceOwner.registrationEpoch}))};
  const nativeResult=createNativeAuxiliaryAdapter(sourceOwner).accept(sourceBatch,sourceReceipt);
  if(nativeResult.status!=="accepted")throw Error("invalid authored fixture");
  return{sourceOwner,sourceReceipt,sourceBatch,nativeResult};
}

/** Maximum-size authored legal batches for serialization tests, not sensor data. */
export function nativeAuxiliarySizedFixture(kind:"pressure32"|"mixed32"|"magnetic32"):NativeAuxiliaryDelivery {
  const original=nativeAuxiliaryFixture("r",0,"n");
  const sourceOwner={...original.sourceOwner,clockScope:{...original.sourceOwner.clockScope,hostEpoch:"h"}};
  const samples=original.sourceBatch.samples;
  const sourceBatch={...original.sourceBatch,droppedSamples:{state:"reported" as const,value:"0",reason:"native-reported"},samples:Array.from({length:32},(_,i)=>{
    const sample=samples[kind==="pressure32"||kind==="mixed32"&&i%2===1?1:0];
    return {...sample,observationOrdinal:i+1,timestampNs:(BigInt("9007199254740993")+BigInt(i)*BigInt(1000000)).toString(),receiptElapsedRealtimeNs:(BigInt("9007199254840993")+BigInt(i)*BigInt(1000000)).toString()};
  })};
  const nativeResult=createNativeAuxiliaryAdapter(sourceOwner).accept(sourceBatch,original.sourceReceipt);
  if(nativeResult.status!=="accepted")throw Error("invalid authored sized fixture");
  return {sourceOwner,sourceBatch,sourceReceipt:original.sourceReceipt,nativeResult};
}

// SPDX-License-Identifier: MIT
// Authored DTOs aligned to the actual controller validator; not Android measurements.
import type {NativeAuxiliaryBatch} from '../../apps/mobile/src/features/capture/indoor-capture-controller';
import type {NativeAuxiliaryOwner,NativeAuxiliaryReceipt} from './adapter';
export const owner:NativeAuxiliaryOwner={ownerScope:'authored-viewer-request',nativeSessionEpoch:'authored-native',registrationEpoch:'authored-native:sensor-registrations',clockScope:{sessionId:'authored-viewer-session',sourceClockId:'android-elapsed-realtime',sourceEpoch:'authored-native',hostClockId:'authored-viewer-session-ms',hostEpoch:'authored-host-1'}};
export const receipt=(eventIndex=0,receivedSessionMs=100):NativeAuxiliaryReceipt=>({ownerScope:owner.ownerScope,nativeSessionEpoch:owner.nativeSessionEpoch,eventIndex,receivedSessionMs});
const reported=<T>(value:T)=>({state:'reported' as const,value,reason:'native-reported'});
const unknown=()=>({state:'unknown' as const,value:null,reason:'native-observed-cadence-unknown'});
export function batch(index=0):NativeAuxiliaryBatch{
 const timestamp=(BigInt('9007199254740993')+BigInt(index)*BigInt(20000000)).toString(),nativeReceipt=(BigInt(timestamp)+BigInt(100000)).toString();
 const sample=(kind:'magnetic-field'|'pressure',ordinal:number)=>({kind,typeRaw:kind==='pressure'?6 as const:2 as const,registrationId:`${owner.nativeSessionEpoch}:registered-${kind}`,registrationEpoch:owner.registrationEpoch,observationOrdinal:ordinal,timestampNs:timestamp,receiptElapsedRealtimeNs:nativeReceipt,values:kind==='pressure'?[1013.25]:[10,-20,30],unit:kind==='pressure'?'hPa' as const:'uT' as const,accuracyRaw:3,coordinateFrame:kind==='pressure'?'scalar-pressure' as const:'android-sensor-device' as const,requestedPeriodUs:reported(kind==='pressure'?100000:20000),observedCadence:unknown()});
 return{token:`${owner.nativeSessionEpoch}:auxiliary:callback-${index+1}`,sessionEpoch:owner.nativeSessionEpoch,samples:[sample('magnetic-field',index*10+1),sample('pressure',index*10+2)],droppedSamples:reported('9007199254740993'),droppedBatchesForUnacknowledgedAuxiliary:reported('0'),metricPose:null,walkingHeadingRad:null,floorChange:null};
}
export function rawControllerBatch(index=0){const b=batch(index);return{protocol:'walkthu-android-capture-v1',kind:'auxiliary-candidates',...b,sourceClockId:'android-elapsed-realtime',sourceClockUnit:'ns',droppedSamples:b.droppedSamples.value,droppedBatchesForUnacknowledgedAuxiliary:b.droppedBatchesForUnacknowledgedAuxiliary.value,acquisitionQualification:'unknown',samples:b.samples.map(s=>({...s,requestedPeriodUs:s.requestedPeriodUs.value,observedCadence:null,axisTransform:null}))};}

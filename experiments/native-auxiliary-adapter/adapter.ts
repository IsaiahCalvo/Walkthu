// SPDX-License-Identifier: MIT
import type {NativeAuxiliaryBatch, NativeAuxiliarySample, NativeDiagnostic} from '../../apps/mobile/src/features/capture/indoor-capture-controller';
import {mapIndoorClockBracket, type IndoorClockBracket, type IndoorClockBracketResult, type IndoorClockScope} from '../../packages/shared/src/indoor/clock-bracket';
import type {IndoorClock, IndoorTrackingEvent} from '../../packages/shared/src/indoor/types';

export type NativeAuxiliaryOwner = Readonly<{
  ownerScope: string;
  /** Independently admitted live native session, not learned from the batch. */
  nativeSessionEpoch: string;
  registrationEpoch: string;
  /** Host fields refer to the SAME session-ms basis as receivedSessionMs. */
  clockScope: IndoorClockScope;
}>;
export type NativeAuxiliaryReceipt = Readonly<{
  ownerScope: string; nativeSessionEpoch: string; eventIndex: number; receivedSessionMs: number;
}>;
export type NativeAuxiliaryObservation = Readonly<{
  eventId: string; recordingEventIndex: number; channel: 'native-magnetic-field' | 'native-pressure';
  signal: 'magnetic' | 'pressure'; providerId: string; batchToken: string; sessionEpoch: string;
  registrationId: string; registrationEpoch: string; observationOrdinal: number;
  receivedSessionMs: number; receiptClock: Readonly<IndoorClock>; clock: Readonly<IndoorClock>;
  nativeReceiptClock: Readonly<IndoorClock>; rawTimestampNs: string; rawReceiptElapsedRealtimeNs: string;
  sourceUnit: 'uT' | 'hPa'; unit: 'T' | 'Pa'; rawValues: readonly number[];
  measurement: Readonly<{xT: number; yT: number; zT: number} | {pressurePa: number}>;
  coordinateFrame: 'android-sensor-device' | 'scalar-pressure'; axisTransform: null;
  correlationGroups: readonly string[]; crossSensorIndependence: 'unknown';
  accuracyRaw: number; reportedPhysicalError: null;
  requestedPeriodUs: NativeDiagnostic<number>; observedCadence: NativeDiagnostic<null>;
  clockMapping: IndoorClockBracketResult;
  qualification: 'validated-native-api-candidate-not-hardware-attestation';
  nativeBuildId: null; physicalAcquisitionErrorMs: null;
}>;
export type NativePressureCandidate = Readonly<{
  event: Extract<IndoorTrackingEvent, {kind:'pressure'}>; observationEventId: string;
  clockState: IndoorClockBracketResult['state']; clockReason: string;
  physicalFloorId: null; physicalHeight: null; physicalErrorM: null;
  canCorrectPosition: false; canAuthorizeFloor: false;
}>;
export type NativeAuxiliaryResult = Readonly<{
  status: 'accepted' | 'unknown' | 'failed' | 'closed'; reason: string;
  observations: readonly NativeAuxiliaryObservation[];
  trackingEvents: readonly IndoorTrackingEvent[];
  pressureCandidates: readonly NativePressureCandidate[];
  loss: Readonly<{droppedSamples: NativeDiagnostic<string>; droppedBatchesForUnacknowledgedAuxiliary: NativeDiagnostic<string>}> | null;
  nativeAcknowledgementPerformed: false; backendConsumption: null;
  metricPose: null; walkingHeadingRad: null; floorChange: null; positionCorrection: null;
}>;
const LONG_MAX=BigInt('9223372036854775807');
function need(v: unknown, reason: string): asserts v {if(!v)throw Error(reason);}
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
function id(v:unknown,max=256): asserts v is string {need(typeof v==='string'&&v.length>0&&v.length<=max,'bounded-scope-text-required');}
function integer(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER): asserts v is number {need(finite(v)&&Number.isSafeInteger(v)&&v>=min&&v<=max,'bounded-integer-required');}
function ns(v:unknown): asserts v is string {need(typeof v==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(v)&&BigInt(v)<=LONG_MAX,'exact-raw-nanoseconds-required');}
/** Check field names/descriptors before touching values, including unknown/vendor data. */
function rawFields(v:unknown,keys:string):Record<string,PropertyDescriptor> {
  need(v!==null&&typeof v==='object'&&!Array.isArray(v),'validated-plain-DTO-required');
  const proto=Object.getPrototypeOf(v);need(proto===Object.prototype||proto===null,'validated-plain-DTO-required');
  const d=Object.getOwnPropertyDescriptors(v);need(Reflect.ownKeys(d).every(k=>typeof k==='string')&&Object.keys(d).sort().join(' ')===keys.split(' ').sort().join(' '),'exact-validated-DTO-fields');
  for(const x of Object.values(d))need('value'in x,'accessor-field-rejected');return d;
}
function preflightBatch(value:unknown):void {
  const fields=rawFields(value,'token sessionEpoch samples droppedSamples droppedBatchesForUnacknowledgedAuxiliary metricPose walkingHeadingRad floorChange');
  rawFields(fields.droppedSamples.value,'state value reason');rawFields(fields.droppedBatchesForUnacknowledgedAuxiliary.value,'state value reason');
  const samples=fields.samples.value;need(Array.isArray(samples)&&Object.getPrototypeOf(samples)===Array.prototype,'dense-native-samples');
  const d=Object.getOwnPropertyDescriptors(samples as object);integer(d.length?.value,1,32);need(Reflect.ownKeys(d).every(k=>typeof k==='string')&&Object.keys(d).length===d.length.value+1,'dense-native-samples');
  for(let i=0;i<d.length.value;i++){const item=d[String(i)];need(item&&'value'in item,'dense-native-samples');const v=rawFields(item.value,'kind typeRaw registrationId registrationEpoch observationOrdinal timestampNs receiptElapsedRealtimeNs values unit accuracyRaw coordinateFrame requestedPeriodUs observedCadence');rawFields(v.requestedPeriodUs.value,'state value reason');rawFields(v.observedCadence.value,'state value reason');}
}
/** Bounded own data only; accessors are never invoked or exported. */
function copyData(v:unknown): any {
  let nodes=0,units=0;const active=new Set<object>();
  const copy=(value:unknown,depth:number):any=>{
    need(++nodes<=4096&&depth<=12,'bounded-auxiliary-structure');
    if(value===null||typeof value==='boolean')return value;
    if(typeof value==='string'){units+=value.length;need(units<=131072,'auxiliary-string-cap');return value;}
    if(typeof value==='number'){need(Number.isFinite(value),'finite-owned-number');return value;}
    need(value!==null&&typeof value==='object'&&!active.has(value),'owned-acyclic-data-required');
    const array=Array.isArray(value),proto=Object.getPrototypeOf(value);need(array?proto===Array.prototype:proto===Object.prototype||proto===null,'plain-owned-data-required');
    const fields=Object.getOwnPropertyDescriptors(value);need(Reflect.ownKeys(fields).every(k=>typeof k==='string'),'symbol-field-rejected');
    for(const [key,d]of Object.entries(fields))need('value'in d&&key!=='__proto__','accessor-field-rejected');
    active.add(value);let out:any;
    if(array){const length=fields.length?.value;integer(length,0,64);need(Object.keys(fields).length===length+1,'dense-array-required');out=[];for(let i=0;i<length;i++){need(fields[String(i)],'array-hole');out.push(copy(fields[String(i)].value,depth+1));}}
    else{out=Object.create(null);for(const [key,d]of Object.entries(fields))out[key]=copy(d.value,depth+1);}
    active.delete(value);return out;
  };
  return copy(v,0);
}
function shape(v:any,keys:string):void {need(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(' ')===keys.split(' ').sort().join(' '),'exact-validated-DTO-fields');}
function diagnostic(v:any,kind:'period'|'cadence'|'loss'):void {
  shape(v,'state value reason');id(v.reason);need(['reported','unknown','failed'].includes(v.state),'diagnostic-state');
  if(v.state==='reported'){need(kind!=='cadence','cadence-must-remain-unqualified');if(kind==='period')integer(v.value,0,2147483647);else ns(v.value);}
  else need(v.value===null,'unknown-diagnostic-value-must-be-null');
}
function freeze<T>(v:T):T {if(v&&typeof v==='object'){for(const value of Object.values(v))freeze(value);Object.freeze(v);}return v;}

/** Deterministic bounded side channel: no timers, IO, ACK, worker or estimator calls.
 * Missing rate evidence keeps session mapping null. Even conditional API clock mapping
 * does not measure sensor acquisition error or authorize a heading, floor or position.
 */
export function createNativeAuxiliaryAdapter(ownerInput:NativeAuxiliaryOwner){
  const ownerFields=rawFields(ownerInput,'ownerScope nativeSessionEpoch registrationEpoch clockScope');rawFields(ownerFields.clockScope.value,'sessionId sourceClockId sourceEpoch hostClockId hostEpoch');
  const owner=copyData(ownerInput) as NativeAuxiliaryOwner;shape(owner,'ownerScope nativeSessionEpoch registrationEpoch clockScope');id(owner.ownerScope);id(owner.nativeSessionEpoch);id(owner.registrationEpoch,512);
  shape(owner.clockScope,'sessionId sourceClockId sourceEpoch hostClockId hostEpoch');for(const v of Object.values(owner.clockScope))id(v);
  need(owner.registrationEpoch===`${owner.nativeSessionEpoch}:sensor-registrations`&&owner.clockScope.sourceClockId==='android-elapsed-realtime'&&owner.clockScope.sourceEpoch===owner.nativeSessionEpoch,'independently-owned-native-scope-required');
  let closed=false,lastIndex=-1,lastReceipt=-1,lastOrdinal=0;
  let sourceTimes:Partial<Record<NativeAuxiliarySample['kind'],bigint>>={},nativeReceipts:Partial<Record<NativeAuxiliarySample['kind'],bigint>>={};
  let losses:Partial<Record<'droppedSamples'|'droppedBatchesForUnacknowledgedAuxiliary',bigint>>={};
  const result=(status:NativeAuxiliaryResult['status'],reason:string,observations:NativeAuxiliaryObservation[]=[],trackingEvents:IndoorTrackingEvent[]=[],pressureCandidates:NativePressureCandidate[]=[],loss:NativeAuxiliaryResult['loss']=null):NativeAuxiliaryResult=>freeze({status,reason,observations,trackingEvents,pressureCandidates,loss,nativeAcknowledgementPerformed:false,backendConsumption:null,metricPose:null,walkingHeadingRad:null,floorChange:null,positionCorrection:null});
  return Object.freeze({
    close(){closed=true;},
    accept(batchInput:NativeAuxiliaryBatch|unknown,receiptInput:NativeAuxiliaryReceipt,bracketInput:IndoorClockBracket|null=null):NativeAuxiliaryResult{
      if(closed)return result('closed','auxiliary-owner-closed');
      if(batchInput===undefined||batchInput===null)return result('unknown','native-auxiliary-unavailable');
      try{
        preflightBatch(batchInput);rawFields(receiptInput,'ownerScope nativeSessionEpoch eventIndex receivedSessionMs');
        if(bracketInput!==null){const fields=rawFields(bracketInput,'scope sourceNanoseconds hostBeforeMs hostAfterMs rate');rawFields(fields.scope.value,'sessionId sourceClockId sourceEpoch hostClockId hostEpoch');if(fields.rate.value!==null)rawFields(fields.rate.value,'basis maxErrorPpb evidenceId');}
        const batch=copyData(batchInput) as NativeAuxiliaryBatch,receipt=copyData(receiptInput) as NativeAuxiliaryReceipt;
        shape(batch,'token sessionEpoch samples droppedSamples droppedBatchesForUnacknowledgedAuxiliary metricPose walkingHeadingRad floorChange');shape(receipt,'ownerScope nativeSessionEpoch eventIndex receivedSessionMs');
        if(receipt.ownerScope!==owner.ownerScope||receipt.nativeSessionEpoch!==owner.nativeSessionEpoch||batch.sessionEpoch!==owner.nativeSessionEpoch)return result('unknown','stale-or-foreign-auxiliary-owner');
        id(batch.token);const prefix=`${owner.nativeSessionEpoch}:auxiliary:callback-`;const suffix=batch.token.slice(prefix.length);need(batch.token.startsWith(prefix)&&/^[1-9][0-9]{0,18}$/.test(suffix)&&BigInt(suffix)<=LONG_MAX,'actual-auxiliary-token-scope');
        need(batch.metricPose===null&&batch.walkingHeadingRad===null&&batch.floorChange===null,'auxiliary-authority-promotion');
        integer(receipt.eventIndex);need(finite(receipt.receivedSessionMs)&&receipt.receivedSessionMs>=0&&receipt.receivedSessionMs<=86400000,'valid-session-receipt');
        need(receipt.eventIndex>lastIndex&&receipt.receivedSessionMs>=lastReceipt,'nonincreasing-host-receipt-or-event-index');
        need(batch.samples.length>0&&batch.samples.length<=32,'bounded-nonempty-auxiliary-batch');
        diagnostic(batch.droppedSamples,'loss');diagnostic(batch.droppedBatchesForUnacknowledgedAuxiliary,'loss');
        const nextSources={...sourceTimes},nextReceipts={...nativeReceipts},nextLosses={...losses};let ordinal=lastOrdinal;
        for(const key of ['droppedSamples','droppedBatchesForUnacknowledgedAuxiliary']as const){const d=batch[key];if(d.state==='reported'){const n=BigInt(d.value!);need(nextLosses[key]===undefined||n>=nextLosses[key]!,'nonmonotone-native-loss-counter');nextLosses[key]=n;}}
        const observations:NativeAuxiliaryObservation[]=[],events:IndoorTrackingEvent[]=[],pressure:NativePressureCandidate[]=[];
        const bracket=bracketInput===null?null:copyData(bracketInput) as IndoorClockBracket;
        for(const sample of batch.samples){
          shape(sample,'kind typeRaw registrationId registrationEpoch observationOrdinal timestampNs receiptElapsedRealtimeNs values unit accuracyRaw coordinateFrame requestedPeriodUs observedCadence');
          need(sample.kind==='magnetic-field'||sample.kind==='pressure','auxiliary-kind-only');
          need(sample.registrationEpoch===owner.registrationEpoch&&sample.registrationId===`${owner.nativeSessionEpoch}:registered-${sample.kind}`,'actual-native-registration-binding');
          integer(sample.observationOrdinal,1);need(sample.observationOrdinal>ordinal,'nonincreasing-native-observation-ordinal');ordinal=sample.observationOrdinal;
          ns(sample.timestampNs);ns(sample.receiptElapsedRealtimeNs);const time=BigInt(sample.timestampNs),nativeReceipt=BigInt(sample.receiptElapsedRealtimeNs);
          need(time<=nativeReceipt&&(nextSources[sample.kind]===undefined||time>nextSources[sample.kind]!)&&(nextReceipts[sample.kind]===undefined||nativeReceipt>=nextReceipts[sample.kind]!), 'nonincreasing-or-contradictory-native-clock');nextSources[sample.kind]=time;nextReceipts[sample.kind]=nativeReceipt;
          integer(sample.accuracyRaw,-1,3);diagnostic(sample.requestedPeriodUs,'period');diagnostic(sample.observedCadence,'cadence');
          const scalar=sample.kind==='pressure';need(sample.typeRaw===(scalar?6:2)&&sample.unit===(scalar?'hPa':'uT')&&sample.coordinateFrame===(scalar?'scalar-pressure':'android-sensor-device'),'native-unit-type-frame-mismatch');
          need(Array.isArray(sample.values)&&sample.values.length===(scalar?1:3)&&sample.values.every(finite),'finite-native-components');
          const values=sample.values.map((v:number)=>v*(scalar?100:1e-6));need(values.every(Number.isFinite)&&(!scalar||values[0]>0),'unit-conversion-or-pressure-domain-failure');
          const mapping=mapIndoorClockBracket(sample.timestampNs,bracket,owner.clockScope,receipt.receivedSessionMs);
          const clock:IndoorClock={id:owner.clockScope.sourceClockId,epoch:owner.nativeSessionEpoch,value:sample.timestampNs,unit:'ns',semantics:'acquisition',mappedSessionMs:mapping.mapping?.mappedSessionMs??null,mappingErrorMs:mapping.mapping?.mappingErrorMs??null};
          const eventId=JSON.stringify([owner.ownerScope,owner.nativeSessionEpoch,sample.kind,sample.observationOrdinal]),providerId=JSON.stringify(['android-native-auxiliary',owner.ownerScope,sample.registrationEpoch,sample.registrationId]);
          const observation:NativeAuxiliaryObservation={eventId,recordingEventIndex:receipt.eventIndex,channel:scalar?'native-pressure':'native-magnetic-field',signal:scalar?'pressure':'magnetic',providerId,batchToken:batch.token,sessionEpoch:batch.sessionEpoch,registrationId:sample.registrationId,registrationEpoch:sample.registrationEpoch,observationOrdinal:sample.observationOrdinal,receivedSessionMs:receipt.receivedSessionMs,
            receiptClock:{id:owner.clockScope.hostClockId,epoch:owner.clockScope.hostEpoch,value:receipt.receivedSessionMs,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},clock,
            nativeReceiptClock:{id:owner.clockScope.sourceClockId,epoch:owner.nativeSessionEpoch,value:sample.receiptElapsedRealtimeNs,unit:'ns',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},rawTimestampNs:sample.timestampNs,rawReceiptElapsedRealtimeNs:sample.receiptElapsedRealtimeNs,
            sourceUnit:sample.unit,unit:scalar?'Pa':'T',rawValues:[...sample.values],measurement:scalar?{pressurePa:values[0]}:{xT:values[0],yT:values[1],zT:values[2]},coordinateFrame:sample.coordinateFrame,axisTransform:null,
            correlationGroups:[JSON.stringify([owner.ownerScope,owner.nativeSessionEpoch,'android-native-sensor-capture-shared-provenance']),JSON.stringify([owner.ownerScope,sample.registrationEpoch,sample.registrationId])],crossSensorIndependence:'unknown',accuracyRaw:sample.accuracyRaw,reportedPhysicalError:null,requestedPeriodUs:sample.requestedPeriodUs,observedCadence:sample.observedCadence,clockMapping:mapping,qualification:'validated-native-api-candidate-not-hardware-attestation',nativeBuildId:null,physicalAcquisitionErrorMs:null};
          observations.push(observation);
          events.push({kind:'signal-status',eventId:eventId+':status',receivedSessionMs:receipt.receivedSessionMs,clock:{...clock},signal:observation.signal,status:mapping.state==='candidate'?'available':'unknown',reason:mapping.state==='candidate'?'conditional-native-api-clock-only':mapping.reason});
          if(scalar){const event:Extract<IndoorTrackingEvent,{kind:'pressure'}>={kind:'pressure',eventId,receivedSessionMs:receipt.receivedSessionMs,clock:{...clock},pressurePa:values[0],providerId};events.push(event);pressure.push({event,observationEventId:eventId,clockState:mapping.state,clockReason:mapping.reason,physicalFloorId:null,physicalHeight:null,physicalErrorM:null,canCorrectPosition:false,canAuthorizeFloor:false});}
        }
        // Commit bounded watermarks only after the WHOLE batch validates.
        sourceTimes=nextSources;nativeReceipts=nextReceipts;losses=nextLosses;lastIndex=receipt.eventIndex;lastReceipt=receipt.receivedSessionMs;lastOrdinal=ordinal;
        return result('accepted','raw-native-auxiliary-candidates-only',observations,events,pressure,{droppedSamples:batch.droppedSamples,droppedBatchesForUnacknowledgedAuxiliary:batch.droppedBatchesForUnacknowledgedAuxiliary});
      }catch(error){return result('failed',error instanceof Error?error.message:'invalid-auxiliary-data');}
    },
  });
}

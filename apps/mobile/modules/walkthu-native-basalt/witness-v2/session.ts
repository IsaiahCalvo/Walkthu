// SPDX-License-Identifier: MIT
import type {NativeBasaltPort,NativeCompletion,NativeGrayFrame,NativePairedGrid,NativeSourceProvenance,NativeUnavailable} from "../index";
import type {NativeCaptureFrame} from "../../../src/features/capture/indoor-capture-controller";
import type {NativeProfile} from "../../../../../experiments/native-worker-vio/profile.mjs";
import type {PairedNativeGrid} from "../paired-imu";
import {exactNs,object,same,utf8,type PreparedNativeModel} from "../native-context";
import {authenticateV2Current,assertV2Admission,inspectV2Admission,ownV2Completion,ownV2Created,type NativeWitnessV2Admission,type NativeWitnessV2Owner} from "./context";
import {bindV2Frame,prepareV2Model,type BoundV2Frame} from "./binding";
import {ownFrontendWitness,currentInputFromPump,type FrontendSnapshot} from "./proof";
import type {BasaltGeometricCurrentInput} from "../../../../../experiments/basalt-native-quality/model-quality";

/** Distinct optional module selection is required before this port is bound. */
export type NativeWitnessV2Port=Omit<NativeBasaltPort,"inspect">&Readonly<{inspect():Promise<unknown>}>;
export type WitnessV2Emission=Readonly<{owner:NativeWitnessV2Owner;binding:BoundV2Frame;submitSnapshot:FrontendSnapshot;
 completion:NativeCompletion;envelope:Readonly<Record<string,unknown>>;backend:Readonly<Record<string,unknown>>;currentInput:BasaltGeometricCurrentInput;
 actualConsumedNs:string;nativeQualified:false;physicalAccuracy:null;sourceToHostMapping:null}>;
export type WitnessV2Close=Readonly<{disposed:boolean;nativeDestroyed:boolean;binderDeathObserved:boolean;processExitObserved:boolean;reason:string}>;
export type WitnessV2Options=Readonly<{port:NativeWitnessV2Port;admission:NativeWitnessV2Admission;model:PreparedNativeModel;
 deriveProfile(frame:NativeCaptureFrame):NativeProfile;nowMs?():number;onWithdrawal?():void;onRetirementEvidence?(value:NativeCompletion):void}>;
const failedClose=(reason:string):WitnessV2Close=>Object.freeze({disposed:false,nativeDestroyed:false,binderDeathObserved:false,processExitObserved:false,reason});
function fulfilled(value:NativeCompletion|NativeUnavailable):NativeCompletion{if(value.status==="unavailable")throw Error("native-v2-port-unavailable:"+value.reason);return value;}
function freeze<T>(value:T):T{if(value&&typeof value==="object"){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
function gridPacket(owner:NativeWitnessV2Owner,grid:PairedNativeGrid,sourceProvenance:NativeSourceProvenance):NativePairedGrid{
 if(!Array.isArray(grid.times)||grid.times.length<1||grid.times.length>64||!Array.isArray(grid.accelGyro)||grid.accelGyro.length!==6*grid.times.length||!grid.accelGyro.every(x=>typeof x==="number"&&Number.isFinite(x)))throw Error("native-v2-original-derived64-grid-required");
 const target=exactNs(grid.targetNs),available=exactNs(grid.availableSourceNs);let prior:bigint|null=null;
 for(const value of grid.times){const t=exactNs(value);if(prior!==null&&(t<=prior||t-prior>20000000n))throw Error("native-v2-paired-grid-order-gap");prior=t;}
 if(prior===null||prior<=target||prior>target+10000000n||prior>available||available>target+20000000n)throw Error("native-v2-owned-first-later-grid");
 return freeze({sourceClock:owner.model.declaration.source_clock,clockEpoch:owner.model.declaration.clock_epoch,frameEpoch:owner.model.declaration.frame_epoch,
 pairedGridSourceNs:[...grid.times],accelGyro:[...grid.accelGyro],sourceProvenance});
}
/** No constructor/native side effects. ready() explicitly starts one fresh attempt.
 * Existing raw128→derived64 synchronizer owns interpolation/commit; this session
 * consumes its prepared grid and returns only a fulfilled actual watermark. */
export function createWitnessV2Session(options:WitnessV2Options){
 const settings=Object.freeze({...options}),port=settings.port;
 // Snapshot independent model/admission before any asynchronous inspection/create.
 const capturedModel=freeze(JSON.parse(JSON.stringify(settings.model)) as PreparedNativeModel);
 const model=freeze(prepareV2Model(capturedModel.profile,capturedModel.declaration.processing_implementation_sha256));
 if(!same(model,capturedModel))throw Error("native-v2-independent-prepared-model-required");
 const admission=Object.freeze({...settings.admission});
 let owner:NativeWitnessV2Owner|null=null,initialization:Promise<NativeWitnessV2Owner>|null=null;
 let stopped=false,closing=false,attempted=false,flight=false,nextOrdinal=0,request=1n,lastTarget:bigint|null=null,lastReceipt:bigint|null=null,lastEmission:bigint|null=null,lastConsumed:bigint|null=null,lastClock:number|null=null;
 let cancelPending:((error:Error)=>void)|null=null,closeResult:Promise<WitnessV2Close>|null=null;
 let retirement:NativeCompletion|null=null;
 let detach:(()=>void)|null=null;
 const pendingWithdrawals:{ownerLease:string;owner:string;processEpoch:string|null}[]=[];
 const now=()=>{const value=(settings.nowMs??(()=>performance.now()))();if(!Number.isFinite(value)||value<0||lastClock!==null&&value<lastClock)throw Error("native-v2-monotonic-clock-required");lastClock=value;return value;};
 const remove=()=>{const fn=detach;detach=null;try{fn?.();}catch{/* Detachment cannot preserve candidate authority. */}};
 const retire=(why:string)=>{if(stopped)return;stopped=true;const cancel=cancelPending;cancelPending=null;cancel?.(Error(why));remove();try{settings.onWithdrawal?.();}catch{}try{port.withdraw();}catch{}};
 async function bounded<T>(work:()=>Promise<T>,deadline:number):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;let rejectCancel!:(error:Error)=>void;
  const cancellation=new Promise<never>((_resolve,reject)=>{rejectCancel=reject;});cancelPending=rejectCancel;
  try{if(stopped||now()>=deadline)throw Error("native-v2-stopped-or-deadline");timer=setTimeout(()=>retire("native-v2-operation-deadline"),Math.max(0,deadline-now()));
   const result=await Promise.race([work(),cancellation]);if(stopped||now()>=deadline)throw Error("native-v2-result-observed-late");return result;
  }finally{if(timer!==undefined)clearTimeout(timer);if(cancelPending===rejectCancel)cancelPending=null;}
 }
 const captureRetirement=(value:NativeCompletion)=>{if(value.nativeFailed||value.status==="retired"){retirement=freeze({...value});try{settings.onRetirementEvidence?.(value);}catch{}throw Error("native-v2-actual-failed-response");}};
 function ready():Promise<NativeWitnessV2Owner>{
  if(initialization)return initialization;
  if(stopped||closing||attempted)return Promise.reject(Error("native-v2-no-reentry"));attempted=true;
  initialization=(async()=>{try{assertV2Admission(admission);const deadline=now()+5000;
   const inspection=await bounded(()=>port.inspect(),deadline);inspectV2Admission(inspection,admission);
   const subscription=port.onWithdrawal(event=>{
    if(owner){if(event.ownerLease===owner.ownerLease&&event.owner===owner.owner&&event.processEpoch===owner.processEpoch)retire("native-v2-exact-owner-withdrawal");}
    else if(pendingWithdrawals.length>=8)retire("native-v2-precreate-withdrawal-cap");
    else pendingWithdrawals.push({ownerLease:event.ownerLease,owner:event.owner,processEpoch:event.processEpoch});
   });detach=()=>subscription.remove();
   const created=fulfilled(await bounded(()=>port.create(model.request),deadline));captureRetirement(created);
   owner=ownV2Created(model,admission,created);
   if(pendingWithdrawals.some(event=>owner&&event.ownerLease===owner.ownerLease&&event.owner===owner.owner&&event.processEpoch===owner.processEpoch))throw Error("native-v2-owner-withdrawn-during-create");pendingWithdrawals.length=0;
   if(stopped||now()>=deadline)throw Error("native-v2-create-observed-late");return owner;
  }catch(error){retire("native-v2-initialization-failed");throw error;}})();return initialization;
 }
 async function submit(frame:NativeCaptureFrame,preparedGrid:PairedNativeGrid):Promise<WitnessV2Emission>{
  if(flight){retire("native-v2-concurrent-frame");throw Error("native-v2-ready-single-flight-required");}
  if(stopped||closing||!owner)throw Error("native-v2-ready-single-flight-required");flight=true;
  try{const start=now(),deadline=start+900,currentOwner=owner;
   // Capture/model/pixels are owned synchronously before any native promise exists.
   const bound=bindV2Frame(frame,currentOwner,nextOrdinal,settings.deriveProfile),target=exactNs(bound.expected.sourceNs),receipt=exactNs(bound.rawCamera.receiptClock.value);
   if(preparedGrid.targetNs!==bound.expected.sourceNs||lastTarget!==null&&(target<=lastTarget||target-lastTarget>250000000n)||lastReceipt!==null&&receipt<lastReceipt)throw Error("native-v2-current-frame-order-or-gap");
   const sourceProvenance:NativeSourceProvenance=freeze({authority:"caller-owned-current-native-input-not-hardware-attestation",captureId:bound.expected.captureId,
    rawCameraFrameId:bound.rawCamera.frameId,rawCameraFrameEpoch:bound.rawCamera.frameEpoch,rawCameraSourceClock:{...bound.rawCamera.sourceClock},rawCameraReceiptClock:{...bound.rawCamera.receiptClock},
    calibrationSha256:currentOwner.model.declaration.calibration_sha256,configSha256:currentOwner.model.declaration.config_sha256,profileRestartKey:currentOwner.model.fullRestartKey,
    packedGraySha256:bound.expected.ownedPackedGraySha256,sourceToHostMapping:null});utf8(JSON.stringify(sourceProvenance),16384);
   const grid=gridPacket(currentOwner,preparedGrid,sourceProvenance),available=exactNs(preparedGrid.availableSourceNs);
   const packet:NativeGrayFrame=freeze({...grid,sourceNs:bound.expected.sourceNs,ordinal:String(nextOrdinal),captureId:bound.expected.captureId,
    width:bound.expected.width,height:bound.expected.height,rowStride:bound.expected.sourceStride,grayBase64:bound.grayBase64,sourceValid:true});
   let reply=fulfilled(await bounded(()=>port.submit(packet),deadline));captureRetirement(reply);
   let envelope=ownV2Completion(currentOwner,reply,++request),backend=envelope.backend_reply;
   if(!object(backend)||!['waiting-imu','emitted'].includes(String(backend.status)))throw Error("native-v2-actual-submit-not-accepted");
   const original=ownFrontendWitness(envelope,bound.expected);nextOrdinal++;lastTarget=target;lastReceipt=receipt;
   for(let pumps=0;backend.status!=="emitted";pumps++){
    if(!['waiting-imu','waiting-camera','backpressure'].includes(String(backend.status))||pumps>=8)throw Error("native-v2-emission-not-fulfilled");
    const empty=freeze({...grid,pairedGridSourceNs:[],accelGyro:[]});
    reply=fulfilled(await bounded(()=>port.pump(empty),deadline));captureRetirement(reply);envelope=ownV2Completion(currentOwner,reply,++request);backend=envelope.backend_reply;
    if(!object(backend))throw Error("native-v2-backend-reply-required");
   }
   const d=backend.diagnostic_output;
   if(!object(d)||!same(d.native_context,currentOwner.context)||d.target_ns!==bound.expected.sourceNs||d.capture_id!==bound.expected.captureId||d.consumed_imu_ns!==backend.consumed_imu_ns||d.finite!==true||d.revision!==0||d.native_qualified_position!==false||d.synthetic_support_eligible!==false||backend.native_qualified_position!==false||backend.metric_pose!==null||exactNs(backend.consumed_imu_ns)>available||exactNs(d.maximum_consumed_imu_gap_ns)>20000000n)throw Error("native-v2-actual-current-emission-correlation");
   const currentInput=currentInputFromPump(original,envelope,bound.expected);authenticateV2Current(currentOwner,d,currentInput);
   const consumed=exactNs(currentInput.consumed_raw_imu_ns),emission=exactNs(d.emission_steady_ns);
   if(!grid.pairedGridSourceNs.includes(currentInput.consumed_raw_imu_ns)||lastConsumed!==null&&consumed<=lastConsumed)throw Error("native-v2-watermark-not-owned-ordered-grid");lastConsumed=consumed;
   if(exactNs(d.receipt_steady_ns)<emission||lastEmission!==null&&emission<lastEmission||now()>=deadline||now()-start>=1000)throw Error("native-v2-emission-or-frame-clock");lastEmission=emission;
   return freeze({owner:currentOwner,binding:bound,submitSnapshot:original,completion:reply,envelope,backend,currentInput,actualConsumedNs:currentInput.consumed_raw_imu_ns,nativeQualified:false as const,physicalAccuracy:null,sourceToHostMapping:null});
  }catch(error){retire("native-v2-frame-failed");throw error;}finally{flight=false;}
 }
 function close():Promise<WitnessV2Close>{
  if(closeResult)return closeResult;closing=true;
  if(stopped||flight||!owner){retire("native-v2-close-cancelled-pending-or-failed");closeResult=Promise.resolve(failedClose("native-v2-retirement-evidence-unknown"));return closeResult;}
  const exact=owner;remove();try{settings.onWithdrawal?.();}catch{}
  closeResult=(async()=>{try{const result=fulfilled(await bounded(()=>port.close(),now()+1900));captureRetirement(result);const reply=ownV2Completion(exact,result,++request);
   const destroyed=reply.status==="destroyed",disposed=destroyed&&result.disposed&&result.binderDeathObserved&&result.processExitObserved;stopped=true;
   return Object.freeze({disposed,nativeDestroyed:destroyed,binderDeathObserved:result.binderDeathObserved,processExitObserved:result.processExitObserved,reason:disposed?"native-v2-actual-destroy-death-exit":"native-v2-retirement-evidence-incomplete"});
  }catch{retire("native-v2-close-unconfirmed");return failedClose("native-v2-close-unconfirmed");}})();return closeResult;
 }
 return Object.freeze({ready,submit,close,/** Raw observed completion only; never independently grants current owner/destroy/exit. */retirementEvidence:()=>retirement,withdraw:()=>retire("native-v2-explicit-withdrawal"),snapshot:()=>Object.freeze({stopped,attempted,flight,nextOrdinal,requestId:request.toString()})});
}

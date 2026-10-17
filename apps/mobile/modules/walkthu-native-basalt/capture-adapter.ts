// SPDX-License-Identifier: MIT
import type { IndoorCaptureProcessor,NativeCaptureFrame,NativeImuBatch,FrameProcessing } from "../../src/features/capture/indoor-capture-controller";
import { PIXEL_TRANSFORM,assertNativeFrame } from "../../../../experiments/native-worker-vio/frame.mjs";
import type { NativeProfile } from "../../../../experiments/native-worker-vio/profile.mjs";
import type { NativeBasaltPort,NativeCompletion,NativeUnavailable,JsonValue } from "./index";
import { JNI_CAPTURE_PROTOCOL,exactNs,hash,inspectNativeAdmission,modelPreparation,object,ownNativeCreated,ownNativeReply,same,utf8,
  type NativeArtifactAdmission,type NativeCreationOwner,type PreparedNativeModel,type ModelPreparationPort } from "./native-context";
import { createNativePairedImu,type PairedNativeGrid } from "./paired-imu";

export type AsyncNativeState=Readonly<{protocol:typeof JNI_CAPTURE_PROTOCOL;phase:"unavailable"|"waiting-model"|"initializing"|"ready"|"closing"|"closed"|"failed";
 reason:string;completedFrames:number;startupFramesNotAdmitted:number;startupImuRecordsUnknown:number;nativeQualified:false;metricPose:null;candidateQualification:"unavailable-until-independent-native-policy"}>;
export type NativeCloseEvidence=Readonly<{disposed:boolean;nativeDestroyed:boolean;binderDeathObserved:boolean;processExitObserved:boolean;reason:string}>;
export type NativeSourceOutput=Readonly<{protocol:typeof JNI_CAPTURE_PROTOCOL;captureId:string;targetNs:string;actualConsumedNs:string;
 nativeOwner:NativeCreationOwner;nativeOutput:Readonly<Record<string,unknown>>;rawCamera:Readonly<Omit<NativeCaptureFrame,"pixelsBase64">>;
 interpolation:PairedNativeGrid;consumedSourceDependencies:unknown;imuLossAdmission:unknown;
 sourceToHostMapping:null;physicalAccuracy:null;metricPose:null;conditionalCandidate:null}>;
export type NativeAsyncOptions=Readonly<{port:NativeBasaltPort|null;artifactAdmission:NativeArtifactAdmission|null;processingImplementationSha256:string;
 deriveProfile(frame:NativeCaptureFrame):NativeProfile;modelPreparation?:ModelPreparationPort;nowMs?():number;
 onState?(state:AsyncNativeState):void;onRetirementEvidence?(completion:NativeCompletion):void;onDiagnostic?(output:NativeSourceOutput|null):void}>;
const unknown=(reason:string):FrameProcessing=>Object.freeze({state:"unknown",featureCount:0,reason});
const bump=(value:number,add=1)=>{const next=value+add;if(!Number.isSafeInteger(next))throw Error("native-counter-overflow");return next;};
function fulfilled(value:NativeCompletion|NativeUnavailable):NativeCompletion {if(value.status==="unavailable")throw Error("native-port-unavailable:"+value.reason);return value;}
function currentFrame(frame:NativeCaptureFrame,profile:NativeProfile){
 const m=frame.metadataQualification?.scope,s=frame.sessionEpoch;
 if(!m||m.sessionEpoch!==s||m.cameraBindingEpoch!==`${s}:camera-binding`||m.opticalFrameId!==`${s}:logical-camera-output`||m.opticalEpoch!==frame.frameEpoch||m.frameId!==frame.frameId||m.frameEpoch!==frame.frameEpoch||m.sensorRegistrationEpoch!==`${s}:sensor-registrations`||m.accelerometerRegistrationId!==`${s}:registered-accelerometer`||m.gyroscopeRegistrationId!==`${s}:registered-gyroscope`)throw Error("independently-current-native-metadata-required");
 for(const k of ["id","epoch","value","unit","semantics"] as const)if(m.sourceClock[k]!==frame.sourceClock[k])throw Error("current-native-source-clock");
 if(frame.sessionEpoch!==profile.sessionEpoch||frame.frameEpoch!==profile.cameraScope.opticalEpoch||frame.outputWidth!==profile.resolution[0]||frame.outputHeight!==profile.resolution[1]||frame.outputRowStride!==frame.outputWidth||frame.pixelTransform!==PIXEL_TRANSFORM)throw Error("native-current-frame-model-or-sampler");
 if(frame.sourceClock.id!=="android-camera-imageinfo"||frame.sourceClock.epoch!==s||frame.sourceClock.unit!=="ns"||frame.sourceClock.semantics!=="api-image-timestamp"||frame.sourceClock.timestampSource!=="api-reported-realtime"||frame.receiptClock.id!=="android-elapsed-realtime"||frame.receiptClock.epoch!==s||frame.receiptClock.unit!=="ns"||frame.receiptClock.semantics!=="receipt-only"||exactNs(frame.sourceClock.value)<1n||exactNs(frame.receiptClock.value)<exactNs(frame.sourceClock.value))throw Error("native-raw-clock-evidence");
 assertNativeFrame(profile,{token:frame.token,frameId:frame.frameId,frameEpoch:frame.frameEpoch,width:frame.outputWidth,height:frame.outputHeight,rowStride:frame.outputRowStride,
  base64:frame.pixelsBase64,sourceClock:frame.sourceClock,receiptClock:frame.receiptClock,pixelTransform:frame.pixelTransform,sourceDimensions:frame.sourceDimensions,cropRect:frame.cropRect,
  sourceRowStride:frame.sourceRowStride,sourcePixelStride:frame.sourcePixelStride,rotationDegreesToUpright:frame.rotationDegreesToUpright,metadata:frame.metadataQualification,cameraRestartKey:profile.cameraRestartKey});
 if(typeof frame.pixelsBase64!=="string"||frame.pixelsBase64.length!==4*Math.ceil(frame.outputWidth*frame.outputHeight/3))throw Error("native-owned-gray-required");
}
/** Explicit asynchronous native port. This never masquerades as a WASM session.call factory. */
export function createNativeBasaltAsyncCapture(options:NativeAsyncOptions){
 const artifactAdmission=options.artifactAdmission?Object.freeze({...options.artifactAdmission}):null;
 const port=options.port,clockSource=options.nowMs??(()=>performance.now()),prepare=options.modelPreparation??modelPreparation;
 let phase:AsyncNativeState["phase"]=port&&artifactAdmission?"waiting-model":"unavailable",reason=phase==="unavailable"?"native-artifact-and-independent-proof-required":"current-native-model-required";
 let model:PreparedNativeModel|null=null,owner:NativeCreationOwner|null=null,imu:ReturnType<typeof createNativePairedImu>|null=null;
 let initialization:Promise<void>|null=null,flight:Promise<FrameProcessing>|null=null,closing:Promise<NativeCloseEvidence>|null=null;
 let failure=false,retiring=false,generation=0,completed=0,startup=0,startupImu=0,ordinal=0n,requestId=1n,lastSource:bigint|null=null,lastReceipt:bigint|null=null,lastClock:number|null=null,backendAdmitted=false;
 const pendingWithdrawals:{ownerLease:string;owner:string;processEpoch:string|null;reason:string}[]=[];
 let failedCompletion:NativeCompletion|null=null;
 let lastEmission:bigint|null=null,wake:(()=>void)|null=null;
 const snapshot=():AsyncNativeState=>Object.freeze({protocol:JNI_CAPTURE_PROTOCOL,phase,reason,completedFrames:completed,startupFramesNotAdmitted:startup,startupImuRecordsUnknown:startupImu,nativeQualified:false,metricPose:null,candidateQualification:"unavailable-until-independent-native-policy"});
 const notify=()=>{try{options.onState?.(snapshot());}catch{}};
 const withdraw=()=>{try{options.onDiagnostic?.(null);}catch{}};
 function clock(){const x=clockSource();if(!Number.isFinite(x)||x<0||lastClock!==null&&x<lastClock)throw Error("native-host-clock-rollback");lastClock=x;return x;}
 function fail(why:string){if(failure||phase==="closed")return;failure=true;retiring=true;generation++;phase="failed";reason=why;withdraw();imu?.close();wake?.();wake=null;try{port?.withdraw();}catch{}notify();}
 function inspect(frame:NativeCaptureFrame):NativeProfile{
  const profile=options.deriveProfile(frame);currentFrame(frame,profile);
  if(model&&JSON.stringify(profile)!==model.profileBinding)throw Error("native-current-model-change-requires-new-process");
  const source=exactNs(frame.sourceClock.value),receipt=exactNs(frame.receiptClock.value);
  if(lastSource!==null&&(source<=lastSource||backendAdmitted&&source-lastSource>250000000n)||lastReceipt!==null&&receipt<lastReceipt)throw Error("native-frame-gap-or-order");
  lastSource=source;lastReceipt=receipt;return profile;
 }
 async function boundedAwait<T>(work:Promise<T>,deadline:number,reason:string):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{const value=await Promise.race([work,new Promise<never>((_,reject)=>{timer=setTimeout(()=>{fail(reason);reject(Error(reason));},Math.max(0,deadline-clock()));})]);
   if(clock()>=deadline)throw Error("native-result-observed-late");return value;
  }finally{if(timer!==undefined)clearTimeout(timer);}
 }
 async function boundedCall(work:Promise<NativeCompletion|NativeUnavailable>,deadline:number):Promise<NativeCompletion>{
  const result=fulfilled(await boundedAwait(work,deadline,"native-frame-deadline"));
  if(result.nativeFailed||result.status==="retired"){failedCompletion=result;options.onRetirementEvidence?.(result);throw Error("actual-native-failed-response");}return result;
 }
 function initialize(profile:NativeProfile){
  if(!port||!artifactAdmission)throw Error("native-unavailable");
  const initializationDeadline=clock()+5000;
  model=prepare.prepare(profile,hash(options.processingImplementationSha256));imu=createNativePairedImu(profile);phase="initializing";reason="native-startup-frame-unadmitted";notify();
  const own=model;initialization=boundedAwait((async()=>{
   if(clock()>=initializationDeadline)throw Error("native-initialization-observed-late");
   const inspection=await port.inspect();inspectNativeAdmission(inspection,artifactAdmission);
   if(retiring)throw Error("native-retired-before-create");
   if(clock()>=initializationDeadline)throw Error("native-initialization-observed-late");
   const created=fulfilled(await port.create(own.request));owner=ownNativeCreated(own,artifactAdmission,created);
   if(pendingWithdrawals.some(e=>e.ownerLease===owner!.ownerLease&&e.owner===owner!.owner&&e.processEpoch===owner!.processEpoch))throw Error("native-owner-withdrawn-during-create");pendingWithdrawals.length=0;
   if(retiring)throw Error("native-retired-during-create");
   imu!.bindRuntimeOwner(Object.freeze({protocol:JNI_CAPTURE_PROTOCOL,source:"actual-native-service-creation",owner:owner.owner,processEpoch:owner.processEpoch,nativeContext:owner.context,artifact:owner.artifact}));
  })(),initializationDeadline,"native-initialization-deadline").then(()=>{
   if(retiring||clock()>=initializationDeadline)throw Error("native-retired-or-initialization-late");
   phase="ready";reason="native-ready-awaiting-current-source";notify();
  }).catch(error=>{fail(error instanceof Error?error.message:"native-initialization-failed");});
 }
 function provenance(frame:NativeCaptureFrame):Record<string,JsonValue>{
  if(!model)throw Error("native-no-model");
  const result:Record<string,JsonValue>={authority:"caller-owned-input-provenance-not-native-sensor-attestation",captureId:frame.token,
   rawCameraFrameId:frame.frameId,rawCameraFrameEpoch:frame.frameEpoch,rawCameraSourceClock:{...frame.sourceClock},rawCameraReceiptClock:{...frame.receiptClock},
   profileRestartKey:model.fullRestartKey,calibrationSha256:model.declaration.calibration_sha256,configSha256:model.declaration.config_sha256,
   pixelTransform:frame.pixelTransform,outputWidth:frame.outputWidth,outputHeight:frame.outputHeight,cropRect:[...frame.cropRect],sourceDimensions:[...frame.sourceDimensions],sourceToHostMapping:null};
  utf8(JSON.stringify(result),16384);return result;
 }
 async function run(frame:NativeCaptureFrame):Promise<FrameProcessing>{
  const ownGeneration=generation;
  try{
   if(retiring||phase==="unavailable")throw Error("native-source-unavailable-or-retired");
   if(!model){let p:NativeProfile;try{p=inspect(frame);}catch{startup=bump(startup);reason="current-native-model-unavailable";notify();return unknown(reason);}initialize(p);startup=bump(startup);return unknown("native-startup-frame-unadmitted");}
   inspect(frame);if(phase==="initializing"){startup=bump(startup);return unknown("native-startup-frame-unadmitted");}
   if(phase!=="ready"||!owner||!imu||!port)throw Error("native-source-not-ready");
   if(!imu.hasInitialPastGrid(frame.sourceClock.value)){startup=bump(startup);return unknown("native-initial-brackets-unknown");}
   const started=clock(),wholeDeadline=started+1000,waitDeadline=started+100;
   let grid=imu.prepare(frame.sourceClock.value);
   while(!grid){if(retiring||clock()>=waitDeadline)throw Error("native-first-later-wait-deadline");
    let timer:ReturnType<typeof setTimeout>|undefined;try{await new Promise<void>(resolve=>{wake=resolve;timer=setTimeout(resolve,Math.max(0,waitDeadline-clock()));});}finally{wake=null;if(timer!==undefined)clearTimeout(timer);}
    grid=imu.prepare(frame.sourceClock.value);
   }
   if(retiring||generation!==ownGeneration||clock()>=wholeDeadline)throw Error("native-retired-before-submit");
   const deadline=Math.min(wholeDeadline,clock()+900),scope=model.declaration,sourceProvenance=provenance(frame);
   backendAdmitted=true;
   let response=await boundedCall(port.submit({sourceNs:frame.sourceClock.value,ordinal:ordinal.toString(),width:frame.outputWidth,height:frame.outputHeight,rowStride:frame.outputRowStride,
    grayBase64:frame.pixelsBase64!,captureId:frame.token,sourceValid:true,sourceClock:scope.source_clock,clockEpoch:scope.clock_epoch,frameEpoch:scope.frame_epoch,
    pairedGridSourceNs:grid.times,accelGyro:grid.accelGyro,sourceProvenance}),deadline);
   let output=ownNativeReply(owner,response,++requestId);ordinal++;
   for(let pumps=0;output.status!=="emitted";pumps++){
    if(!["waiting-imu","waiting-camera","backpressure"].includes(String(output.status))||pumps>=8)throw Error("native-emission-not-fulfilled");
    if(retiring||generation!==ownGeneration)throw Error("native-retired-before-pump");
    response=await boundedCall(port.pump({sourceClock:scope.source_clock,clockEpoch:scope.clock_epoch,frameEpoch:scope.frame_epoch,pairedGridSourceNs:[],accelGyro:[],sourceProvenance}),deadline);
    output=ownNativeReply(owner,response,++requestId);
   }
   const d=output.diagnostic_output,target=exactNs(frame.sourceClock.value),consumed=exactNs(output.consumed_imu_ns);
   if(!object(d)||!same(d.native_context,owner.context)||d.capture_id!==frame.token||d.target_ns!==frame.sourceClock.value||d.consumed_imu_ns!==output.consumed_imu_ns||d.finite!==true||d.revision!==0||d.native_qualified_position!==false||d.synthetic_support_eligible!==false||output.native_qualified_position!==false||output.metric_pose!==null||consumed<target||consumed>target+10000000n||consumed>exactNs(grid.availableSourceNs)||exactNs(d.maximum_consumed_imu_gap_ns)>20000000n)throw Error("native-emission-clock-model-correlation");
   for(const k of ["source_clock","clock_epoch","frame_epoch"] as const)if(d[k]!==scope[k])throw Error("native-emission-scope");
   const emission=exactNs(d.emission_steady_ns);if(exactNs(d.receipt_steady_ns)<emission||lastEmission!==null&&emission<lastEmission)throw Error("native-emission-order");lastEmission=emission;
   const contribution=imu.commit(String(output.consumed_imu_ns));
   if(retiring||generation!==ownGeneration)return unknown("native-completed-after-withdrawal");
   completed=bump(completed);const {pixelsBase64:excluded,...rawCamera}=frame;void excluded;
   options.onDiagnostic?.(Object.freeze({protocol:JNI_CAPTURE_PROTOCOL,captureId:frame.token,targetNs:frame.sourceClock.value,actualConsumedNs:String(output.consumed_imu_ns),nativeOwner:owner,
    nativeOutput:Object.freeze(output),rawCamera:Object.freeze(rawCamera),interpolation:grid,consumedSourceDependencies:contribution,imuLossAdmission:imu.lossEvidence(),sourceToHostMapping:null,physicalAccuracy:null,metricPose:null,conditionalCandidate:null}));
   reason="actual-native-emission-unqualified-no-pose-promotion";notify();return unknown(reason);
  }catch(error){if(!retiring)fail(error instanceof Error?error.message:"native-frame-failed");throw error;}
 }
 const processor:IndoorCaptureProcessor={
  processFrame(frame){
   if(flight){fail("native-one-frame-in-flight");return Promise.reject(Error("native-one-frame-in-flight"));}
   let ownedFrame:NativeCaptureFrame;
   try{const serialized=JSON.stringify(frame);utf8(serialized,524288);ownedFrame=JSON.parse(serialized) as NativeCaptureFrame;}
   catch(error){fail("native-frame-ownership-failed");throw error;}
   const work=run(ownedFrame);flight=work;void work.finally(()=>{if(flight===work)flight=null;}).catch(()=>{});return work;
  },
  processImu(batch:NativeImuBatch){if(retiring)throw Error("native-imu-after-retirement");if(!Array.isArray(batch.samples)||batch.samples.length<1||batch.samples.length>32){fail("native-imu-batch-cap");throw Error("native-imu-batch-cap");}
   if(!imu){startupImu=bump(startupImu,batch.samples.length);return;}
   try{if(phase==="initializing"){startupImu=bump(startupImu,batch.samples.length);imu.observeStartup(batch);}else if(phase==="ready")imu.ingest(batch);wake?.();}catch(error){fail(error instanceof Error?error.message:"native-imu-failed");throw error;}},
  reset(){fail("native-explicit-reset-withdrawal");}
 };
 const subscription=port?.onWithdrawal(event=>{
  if(retiring)return;
  if(!owner){if(pendingWithdrawals.length>=8){fail("native-precreate-withdrawal-cap");return;}pendingWithdrawals.push({ownerLease:event.ownerLease,owner:event.owner,processEpoch:event.processEpoch,reason:event.reason});return;}
  if(event.ownerLease===owner.ownerLease&&event.owner===owner.owner&&event.processEpoch===owner.processEpoch)fail("native-service-withdrawal:"+event.reason);
 });
 async function close():Promise<NativeCloseEvidence>{
  if(closing)return closing;retiring=true;generation++;phase="closing";withdraw();if(!owner){try{port?.withdraw();}catch{}}wake?.();wake=null;notify();
  closing=(async()=>{await initialization;if(flight)await flight.catch(()=>{});imu?.close();subscription?.remove();
   if(failure||!port){phase="failed";return Object.freeze({disposed:false,nativeDestroyed:false,binderDeathObserved:failedCompletion?.binderDeathObserved??false,processExitObserved:failedCompletion?.processExitObserved??false,reason:failedCompletion?"actual-native-failure-retirement-no-destroy":"native-withdrawal-exit-evidence-unknown"});}
   if(!owner){phase="closed";return Object.freeze({disposed:true,nativeDestroyed:false,binderDeathObserved:false,processExitObserved:false,reason:"no-native-process-created"});}
   try{const result=fulfilled(await port.close()),output=ownNativeReply(owner,result,++requestId),destroyed=output.status==="destroyed";
    const disposed=destroyed&&result.disposed&&result.binderDeathObserved&&result.processExitObserved;
    phase=disposed?"closed":"failed";reason=disposed?"actual-native-destroy-and-private-process-exit":"native-close-evidence-incomplete";notify();
    return Object.freeze({disposed,nativeDestroyed:destroyed,binderDeathObserved:result.binderDeathObserved,processExitObserved:result.processExitObserved,reason});
   }catch{fail("native-close-unconfirmed");return Object.freeze({disposed:false,nativeDestroyed:false,binderDeathObserved:false,processExitObserved:false,reason:"native-close-unconfirmed"});}
  })();return closing;
 }
 return Object.freeze({protocol:JNI_CAPTURE_PROTOCOL,processor,snapshot,close});
}

// SPDX-License-Identifier: MIT
import type {NativeCompletion} from "../index";
import type {IndoorCaptureProcessor,NativeCaptureFrame,NativeImuBatch,FrameProcessing} from "../../../src/features/capture/indoor-capture-controller";
import type {NativeProfile} from "../../../../../experiments/native-worker-vio/profile.mjs";
import {createNativePairedImu} from "../paired-imu";
import {hash,utf8} from "../native-context";
import {assertV2StartupClock,prepareCurrentV2Model} from "./binding";
import type {NativeWitnessV2Admission} from "./context";
import {createWitnessV2Session,type NativeWitnessV2Port,type WitnessV2Emission,type WitnessV2Close} from "./session";
import {createNativeWitnessV2Quality} from "./quality";
export type NativeWitnessV2Candidate=NonNullable<ReturnType<ReturnType<typeof createNativeWitnessV2Quality>["accept"]>["candidate"]>;
export type NativeWitnessV2Evidence=Readonly<{emission:WitnessV2Emission;quality:ReturnType<ReturnType<typeof createNativeWitnessV2Quality>["accept"]>;consumedSourceDependencies:unknown;imuLossAdmission:unknown}>;
export type NativeWitnessV2CaptureOptions=Readonly<{port:NativeWitnessV2Port|null;admission:NativeWitnessV2Admission|null;processingImplementationSha256:string;
 deriveProfile(frame:NativeCaptureFrame):NativeProfile;allowUnmeasuredExperimentalModel:boolean;allowConfiguredGravityZUpAssumption:boolean;
 onCandidate?(candidate:NativeWitnessV2Candidate|null,evidence:NativeWitnessV2Evidence|null):void;
 onRetirementEvidence?(value:NativeCompletion):void;
 onState?(state:Readonly<{phase:string;reason:string;completed:number;startupFramesNotAdmitted:number}>):void;nowMs?():number}>;
const unknown=(reason:string):FrameProcessing=>Object.freeze({state:"unknown",featureCount:0,reason});
/** Native asynchronous capture seam; no WASM software-context identity is accepted.
 * The optional app mount must bind its actual profile and effect-owned lifetime.
 * Null packaged admission keeps this unavailable before any native attempt. */
export function createNativeWitnessV2Capture(options:NativeWitnessV2CaptureOptions){
 let phase=options.port&&options.admission?"waiting-model":"unavailable",reason="actual-native-v2-artifact-runtime-proof-required",stopped=false,generation=0,completed=0,startup=0;
 let imu:ReturnType<typeof createNativePairedImu>|null=null,session:ReturnType<typeof createWitnessV2Session>|null=null,quality:ReturnType<typeof createNativeWitnessV2Quality>|null=null;
 let initialization:Promise<void>|null=null,flight:Promise<FrameProcessing>|null=null,closing:Promise<WitnessV2Close>|null=null,wake:(()=>void)|null=null,lastClock:number|null=null;
 const notify=()=>{try{options.onState?.(Object.freeze({phase,reason,completed,startupFramesNotAdmitted:startup}));}catch{}};
 const withdraw=()=>{try{options.onCandidate?.(null,null);}catch{}};
 const clock=()=>{const value=(options.nowMs??(()=>performance.now()))();if(!Number.isFinite(value)||value<0||lastClock!==null&&value<lastClock)throw Error("native-v2-capture-clock");lastClock=value;return value;};
 const fail=(why:string)=>{if(stopped)return;stopped=true;generation++;phase="failed";reason=why;quality?.close();imu?.close();wake?.();wake=null;try{if(session)session.withdraw();else options.port?.withdraw();}catch{}withdraw();notify();};
 function start(frame:NativeCaptureFrame,profile:NativeProfile){
  if(!options.port||!options.admission)throw Error("native-v2-unavailable");
  const model=prepareCurrentV2Model(frame,hash(options.processingImplementationSha256),()=>profile);
  imu=createNativePairedImu(profile);phase="initializing";reason="native-v2-startup-frame-not-admitted";
  session=createWitnessV2Session({port:options.port,admission:options.admission,model,deriveProfile:options.deriveProfile,nowMs:options.nowMs,onRetirementEvidence:options.onRetirementEvidence,onWithdrawal(){fail("native-v2-source-withdrawal");}});
  const exact=session;initialization=exact.ready().then(owner=>{
   if(stopped||session!==exact)throw Error("native-v2-late-capture-create");
   imu!.bindRuntimeOwner(Object.freeze({protocol:"walkthu-android-native-witness-capture/v2",source:"actual-native-service-creation",owner:owner.owner,processEpoch:owner.processEpoch,nativeContext:owner.context,artifact:owner.artifact}));
   quality=createNativeWitnessV2Quality(owner,{allowUnmeasuredExperimentalModel:options.allowUnmeasuredExperimentalModel,allowConfiguredGravityZUpAssumption:options.allowConfiguredGravityZUpAssumption});
   phase="ready";reason="native-v2-awaiting-current-input";notify();
  }).catch(error=>{fail(error instanceof Error?error.message:"native-v2-create-failed");});notify();
 }
 async function run(frame:NativeCaptureFrame):Promise<FrameProcessing>{
  const exactGeneration=generation;
  try{if(stopped||phase==="unavailable")throw Error("native-v2-unavailable-or-stopped");
   if(!session){
    assertV2StartupClock(frame);
    let profile:NativeProfile;
    try{profile=options.deriveProfile(frame);}catch{startup++;phase="waiting-model";reason="native-v2-current-model-unavailable";notify();return unknown(reason);}
    start(frame,profile);startup++;notify();return unknown("native-v2-startup-frame-not-admitted");
   }
   if(phase==="initializing"){startup++;return unknown("native-v2-startup-frame-not-admitted");}
   if(!imu||!quality||phase!=="ready")throw Error("native-v2-capture-not-ready");
   if(!imu.hasInitialPastGrid(frame.sourceClock.value)){startup++;return unknown("native-v2-initial-raw-brackets-unknown");}
   const started=clock(),wholeDeadline=started+1000,waitDeadline=started+100;
   let grid=imu.prepare(frame.sourceClock.value);
   while(!grid){if(stopped||clock()>=waitDeadline)throw Error("native-v2-first-later-wait-deadline");
    let timer:ReturnType<typeof setTimeout>|undefined;try{await new Promise<void>(resolve=>{wake=resolve;timer=setTimeout(resolve,Math.max(0,waitDeadline-clock()));});}finally{wake=null;if(timer!==undefined)clearTimeout(timer);}
    grid=imu.prepare(frame.sourceClock.value);
   }
   if(stopped||generation!==exactGeneration||clock()>=wholeDeadline)throw Error("native-v2-retired-before-submit");
   const emission=await session.submit(frame,grid);
   const dependencies=imu.commit(emission.actualConsumedNs);
   if(stopped||generation!==exactGeneration||clock()>=wholeDeadline)throw Error("native-v2-capture-observed-late");
   const result=quality.accept(emission);if(clock()>=wholeDeadline)throw Error("native-v2-quality-observed-late");completed++;
   if(result.retireRequired){fail("native-v2-quality-retired");return unknown("native-v2-quality-retired");}
   // The only positive source callback is the unchanged strict AND current geometry.
   // Its full native input/model/raw-clock lineage accompanies the software candidate.
   if(result.eligible&&result.candidate)options.onCandidate?.(result.candidate,Object.freeze({emission,quality:result,consumedSourceDependencies:dependencies,imuLossAdmission:imu.lossEvidence()}));else withdraw();
   if(clock()>=wholeDeadline)throw Error("native-v2-publication-observed-late");
   reason=result.eligible?"native-v2-conditional-model-compatible":"native-v2-waiting-current-quality";notify();return unknown(reason);
  }catch(error){fail(error instanceof Error?error.message:"native-v2-capture-failed");throw error;}
 }
 const processor:IndoorCaptureProcessor={
  processFrame(input){if(flight){fail("native-v2-one-frame");return Promise.reject(Error("native-v2-one-frame"));}
   let frame:NativeCaptureFrame;try{const text=JSON.stringify(input);utf8(text,524288);frame=JSON.parse(text) as NativeCaptureFrame;}catch(error){fail("native-v2-frame-ownership");return Promise.reject(error);}
   const work=run(frame);flight=work;void work.finally(()=>{if(flight===work)flight=null;}).catch(()=>{});return work;
  },
  processImu(batch:NativeImuBatch){if(stopped)throw Error("native-v2-imu-after-retirement");
   if(!Array.isArray(batch.samples)||batch.samples.length<1||batch.samples.length>32){fail("native-v2-raw-batch32");throw Error("native-v2-raw-batch32");}
   if(!imu)return;
   try{if(phase==="initializing")imu.observeStartup(batch);else if(phase==="ready")imu.ingest(batch);wake?.();}catch(error){fail("native-v2-raw-imu-rejected");throw error;}
  },reset(){fail("native-v2-explicit-reset");},
 };
 function close():Promise<WitnessV2Close>{
  if(closing)return closing;const active=phase==="ready"&&!flight&&!stopped;stopped=true;generation++;phase="closing";quality?.close();imu?.close();wake?.();wake=null;withdraw();notify();
  // Cancellation settles locally even if inspect/create never reaches JS. No await
  // of initialization is needed to cancel the exact port lifetime.
  if(!active){try{if(session)session.withdraw();else options.port?.withdraw();}catch{}}
  closing=(session?session.close():Promise.resolve(Object.freeze({disposed:true,nativeDestroyed:false,binderDeathObserved:false,processExitObserved:false,reason:"native-v2-no-native-attempt"}))).then(evidence=>{phase=evidence.disposed?"closed":"failed";reason=evidence.reason;notify();return evidence;});
  return closing;
 }
 return Object.freeze({protocol:"walkthu-android-native-witness-capture/v2" as const,processor,close,retirementEvidence:()=>session?.retirementEvidence()??null,snapshot:()=>Object.freeze({phase,reason,completed,startupFramesNotAdmitted:startup,initializationPending:initialization!==null&&phase==="initializing"})});
}

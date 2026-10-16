// SPDX-License-Identifier: MIT
import type { IndoorTrackingEvent } from "@walkthrough/shared";
import type { BasaltConditionalCandidate } from "../../../../../experiments/basalt-frontend-pipeline/rolling/provider";
import type { OriginalFlowSourceEvidence } from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
import { ARTIFACTS } from "../../../../../experiments/original-flow-native-runtime/pins.mjs";
import { copyData } from "../../../../../experiments/native-worker-vio/data.mjs";
import {ownSoftwareContext} from "../../../../../experiments/basalt-generic-native-worker/software-context.mjs";
import type {OriginalFlowSourceEvidence as GenericFlowSourceEvidence} from "../../../../../experiments/basalt-generic-native-worker/controller.mjs";
import {SOFTWARE_ARTIFACT} from "../../../../../experiments/basalt-generic-native-worker/software-artifact.mjs";
import type { NativeCaptureFrame } from "./indoor-capture-controller";
export type OriginalFlowSessionDiagnostic = Readonly<{
  state: "conditional" | "lost"; reason: string;
  raw: (BasaltConditionalCandidate & {source:"walkthu-original-flow-viewer-source-v1";sessionEpoch:string}) | null;
  sourceInput: OriginalFlowSourceEvidence | GenericFlowSourceEvidence | null;
  genericSoftwareContext?:Readonly<Record<string,unknown>>;
  frontendArtifactSha256: string; numericalParity: "failed"; geometricVerification: null;
  projectionEvidence: {basis:"conditional-configured-basalt-gravity-model";physicalUp:"unknown"};
  nativeQualified:false;physicalAccuracy:null;
}>;
const id=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.length<=256;
const ns=(v:unknown):v is string=>typeof v==="string"&&/^(0|[1-9][0-9]{0,18})$/.test(v)&&BigInt(v)<=BigInt("9223372036854775807");
/** A receipt-only presentation source. The external viewer owns every map fix. */
export function createOriginalFlowViewerSource(options:{variant?:"baseline659"|"generic321a";epoch:string;nowMs():number;onEvent(event:IndoorTrackingEvent,diagnostic:OriginalFlowSessionDiagnostic):void}) {
  if(!id(options.epoch))throw Error("original-flow-viewer-epoch-required");
  const origin=options.nowMs();if(!Number.isFinite(origin)||origin<0)throw Error("original-flow-receipt-clock-invalid");
  let retired=false,serial=0,receipt=0,context:string|null=null,target:bigint|null=null,consumed:bigint|null=null;
  const generic=options.variant==="generic321a",artifact=generic?SOFTWARE_ARTIFACT.moduleSha256:ARTIFACTS.backend.sha256;
  let softwareContext:Readonly<Record<string,unknown>>|null=null;
  let raw:OriginalFlowSessionDiagnostic["raw"]=null,source:OriginalFlowSourceEvidence|GenericFlowSourceEvidence|null=null;
  function emit(active:boolean,reason:string){
    const observed=options.nowMs()-origin;
    if(active&&(!Number.isFinite(observed)||observed<receipt))throw Error("original-flow-receipt-clock-invalid");
    if(Number.isFinite(observed)&&observed>=receipt)receipt=observed;
    if(++serial>Number.MAX_SAFE_INTEGER)throw Error("original-flow-event-overflow");
    const envelope={eventId:`${options.epoch}:${serial}`,receivedSessionMs:receipt,clock:{id:"original-flow-js-receipt",epoch:options.epoch,value:active?receipt:null,unit:"ms" as const,semantics:"receipt-only" as const,mappedSessionMs:null,mappingErrorMs:null}};
    const diagnostic:OriginalFlowSessionDiagnostic={state:active?"conditional":"lost",reason,raw,sourceInput:source,...(generic&&softwareContext?{genericSoftwareContext:softwareContext}:{}),
      frontendArtifactSha256:ARTIFACTS.frontend.sha256,numericalParity:"failed",geometricVerification:null,
      projectionEvidence:{basis:"conditional-configured-basalt-gravity-model",physicalUp:"unknown"},nativeQualified:false,physicalAccuracy:null};
    const event:IndoorTrackingEvent=raw?{...envelope,kind:"provider-pose",pose:{providerId:generic?"generic-original-flow-observer-conditional":"original-flow-observer-conditional",frameId:"OriginalFlow-configured-world-XY-Z",frameEpoch:raw.frameEpoch,
      horizontalHandedness:active?"right-handed-up":"unknown",xM:active?raw.xM:0,yM:active?raw.yM:0,upM:active?raw.upM:null,
      reportedErrorM:null,tracking:active?"tracking":"lost",qualification:active?"conditional":"unknown",
      qualificationEvidenceId:active?raw.qualificationBasis:null,nativeBuildId:null,providerVersion:active?(generic?"OriginalFlow-generic-observed-reactor:":"OriginalFlow-observed-reactor:")+raw.artifactSha256:null,
      correlationGroups:["Basalt-internal-camera-IMU-fusion"],physicalFloorId:null}}:{...envelope,kind:"signal-status",signal:"vio",status:"unknown",reason};
    options.onEvent(event,diagnostic);
  }
  function retire(reason="original-flow-source-retired"){if(retired)return;retired=true;emit(false,reason);}
  return Object.freeze({retire,isRetired:()=>retired,
    accept(candidate:BasaltConditionalCandidate|null,evidence:OriginalFlowSourceEvidence|GenericFlowSourceEvidence|null,frame:NativeCaptureFrame|null){
      if(retired)return false;
      if(candidate===null){if(raw)retire("original-flow-current-candidate-lost");return true;}
      try{
        const c=copyData(candidate,32768) as BasaltConditionalCandidate,s=copyData(evidence,131072) as OriginalFlowSourceEvidence|GenericFlowSourceEvidence;
        if(!frame||!s||c.artifactSha256!==artifact||c.lineagePolicy!==ARTIFACTS.lineagePolicy||c.qualification!=="conditional"||c.nativeQualified!==false||
          c.qualificationBasis!=="explicit-unmeasured-Basalt-model-and-current-graph-lineage"||c.coordinateBasis!=="Basalt-world-XY-and-positive-Z-from-configured-gravity-model"||
          s.protocol!=="original-flow-native-source-evidence/v1"||s.nativeQualified!==false||s.sourceToHostMapping!==null||
          s.consumptionMeaning!=="dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop"||
          c.captureId!==frame.token||s.captureId!==c.captureId||c.clockEpoch!==frame.sessionEpoch||s.profileRestartKey!==c.profileRestartKey||s.actualBackendConsumedNs!==c.consumedImuNs||
          s.rawCameraFrameId!==frame.frameId||s.rawCameraFrameEpoch!==frame.frameEpoch||s.rawCameraSourceClock.value!==c.targetNs||
          s.rawCameraSourceClock.value!==frame.sourceClock.value||s.rawCameraReceiptClock.value!==frame.receiptClock.value||
          s.metadataScope.sessionEpoch!==frame.sessionEpoch||s.metadataScope.cameraBindingEpoch!==`${frame.sessionEpoch}:camera-binding`||
          s.metadataScope.opticalFrameId!==`${frame.sessionEpoch}:logical-camera-output`||s.metadataScope.opticalEpoch!==frame.frameEpoch)throw Error("source-contract");
        for(const key of ["id","epoch","unit","semantics","timestampSource"] as const)if(s.rawCameraSourceClock[key]!==frame.sourceClock[key])throw Error("source-clock");
        for(const key of ["id","epoch","unit","semantics"] as const)if(s.rawCameraReceiptClock[key]!==frame.receiptClock[key])throw Error("receipt-clock");
        if(![c.sourceClock,c.clockEpoch,c.frameEpoch,c.worldEpoch,c.profileId,c.captureId,c.observerInstanceEpoch].every(id)||
          typeof c.profileRestartKey!=="string"||!c.profileRestartKey.length||c.profileRestartKey.length>16384||
          ![c.targetNs,c.consumedImuNs,c.emissionSteadyNs,c.receiptSteadyNs].every(ns)||
          ![c.xM,c.yM,c.upM].every(Number.isFinite)||c.quaternionWxyz.length!==4||!c.quaternionWxyz.every(Number.isFinite)||Math.abs(Math.hypot(...c.quaternionWxyz)-1)>.001||
          [c.physicalUp,c.reportedErrorM,c.walkingHeading,c.physicalFloor,c.geometricInlierVerification,c.visualObservability,c.sameWorldRecoveryQualified].some(v=>v!==null)||
          !Number.isSafeInteger(c.reactorHandle)||c.reactorHandle<1||c.continuousLandmarks<8||c.consecutiveSupportedEmissions!==3)throw Error("candidate-contract");
        if(generic){
          if(!('genericSoftwareContext' in s))throw Error("generic-context-missing");
          softwareContext=ownSoftwareContext(s.genericSoftwareContext,{scope:{source_clock:c.sourceClock,clock_epoch:c.clockEpoch,frame_epoch:c.frameEpoch}},softwareContext);
        }else if('genericSoftwareContext' in s)throw Error("generic-context-on-baseline");
        const nextTarget=BigInt(c.targetNs),nextConsumed=BigInt(c.consumedImuNs);
        if(nextConsumed<nextTarget||nextConsumed-nextTarget>BigInt(10000000)||BigInt(c.receiptSteadyNs)<BigInt(c.emissionSteadyNs))throw Error("candidate-clock");
        const nextContext=JSON.stringify([c.sourceClock,c.clockEpoch,c.frameEpoch,c.worldEpoch,c.profileId,c.profileRestartKey,c.reactorHandle,c.observerInstanceEpoch,c.artifactSha256,
          s.rawCameraFrameId,s.rawCameraFrameEpoch,s.rawCameraSourceClock.id,s.rawCameraReceiptClock.id,s.metadataScope]);
        if(context!==null&&(context!==nextContext||target!==null&&nextTarget<=target||consumed!==null&&nextConsumed<=consumed))throw Error("source-context-changed");
        context=nextContext;target=nextTarget;consumed=nextConsumed;raw={...c,source:"walkthu-original-flow-viewer-source-v1",sessionEpoch:c.clockEpoch};source=s;emit(true,"observer-backed-conditional-unmeasured-model");return true;
      }catch{retire("original-flow-current-evidence-invalid");return false;}
    }});
}

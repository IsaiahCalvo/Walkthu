// SPDX-License-Identifier: MIT
import type {IndoorTrackingEvent} from "@walkthrough/shared";
import type {NativeWitnessV2Candidate,NativeWitnessV2Evidence} from "./capture";
import type {NativeWitnessV2Admission} from "./context";
import {same,utf8} from "../native-context";
import {NATIVE_BATCH_V2,NATIVE_BATCH_V2_FACADE_SHA256,NATIVE_BATCH_V2_LIBRARY,NATIVE_V2_PROVIDER,NATIVE_V2_VIEWER_VERSION} from "./protocol";
import {nativeV2ViewerEvidence} from "./viewer-contract";
export type NativeWitnessV2ViewerDiagnostic=Readonly<Record<string,unknown>>;
/** Receipt-only source for the external viewer's independently owned plan fixes.
 * Full native packets/model/source dependencies remain with the owned capture callback;
 * this bounded projection retains their exact identities and declared provenance. */
export function createNativeWitnessV2ViewerSource(options:Readonly<{epoch:string;admission:NativeWitnessV2Admission;nowMs():number;
 onEvent(event:IndoorTrackingEvent,diagnostic:NativeWitnessV2ViewerDiagnostic):void}>){
 if(!options.epoch||options.epoch.length>256)throw Error("native-v2-viewer-epoch");
 const origin=options.nowMs();if(!Number.isFinite(origin)||origin<0)throw Error("native-v2-viewer-receipt-clock");
 let stopped=false,serial=0,receipt=0,previous:ReturnType<typeof nativeV2ViewerEvidence>=null,last:Extract<IndoorTrackingEvent,{kind:"provider-pose"}>|null=null;
 function envelope(active:boolean){const now=options.nowMs()-origin;if(!Number.isFinite(now)||now<receipt)throw Error("native-v2-viewer-receipt-rollback");receipt=now;if(++serial>Number.MAX_SAFE_INTEGER)throw Error("native-v2-viewer-counter");return{eventId:options.epoch+":"+serial,receivedSessionMs:receipt,clock:{id:"native-basalt-v2-js-receipt",epoch:options.epoch,value:active?receipt:null,unit:"ms" as const,semantics:"receipt-only" as const,mappedSessionMs:null,mappingErrorMs:null}};}
 function retire(reason="native-v2-source-retired"){
  if(stopped)return;stopped=true;
  const diagnostic={protocol:"walkthu-native-basalt-viewer/v2",state:"lost",reason,nativeQualified:false,physicalAccuracy:null,sourceToHostMapping:null};
  // Clock failure must still withdraw. A null receipt clock cannot grant a pose.
  let env:ReturnType<typeof envelope>;try{env=envelope(false);}catch{env={eventId:options.epoch+":withdraw:"+(++serial),receivedSessionMs:receipt,clock:{id:"native-basalt-v2-js-receipt",epoch:options.epoch,value:null,unit:"ms",semantics:"receipt-only",mappedSessionMs:null,mappingErrorMs:null}};}
  if(last)options.onEvent({...env,kind:"provider-pose",pose:{...last.pose,tracking:"lost",qualification:"unknown",horizontalHandedness:"unknown",reportedErrorM:null,physicalFloorId:null}},diagnostic);
  options.onEvent({...env,eventId:env.eventId+":unknown",kind:"signal-status",signal:"vio",status:"unknown",reason},diagnostic);
 }
 return Object.freeze({retire,isRetired:()=>stopped,
  accept(candidate:NativeWitnessV2Candidate|null,evidence:NativeWitnessV2Evidence|null):boolean{
   if(stopped)return false;
   if(!candidate||!evidence){if(last)retire("native-v2-current-candidate-lost");return true;}
   try{const e=evidence.emission,q=evidence.quality,a=e.owner.artifact;
    if(!same(a,options.admission)||!q.eligible||q.retireRequired||!same(candidate,q.candidate)||!same(candidate,q.strict.candidate)||!q.model.eligible||!same(candidate,q.model.candidate))throw Error("native-v2-current-AND-required");
    const completion=e.completion;
    const diagnostic={protocol:"walkthu-native-basalt-viewer/v2",state:"conditional",reason:"actual-native-current-strict-AND-model-compatible",nativeQualified:false,physicalAccuracy:null,sourceToHostMapping:null,
     raw:{...candidate,source:"walkthu-android-native-witness-source/v2",sessionEpoch:candidate.clockEpoch},
     nativeEvidence:{nativeArtifactAbi:a.abi,batchRuntimeContract:NATIVE_BATCH_V2,jniFacadeSha256:NATIVE_BATCH_V2_FACADE_SHA256,libraryBasename:NATIVE_BATCH_V2_LIBRARY,
      sourceReceiptSha256:a.sourceReceiptSha256,fullNdkLinkProofSha256:a.fullNdkLinkProofSha256,nativeRuntimeProofSha256:a.nativeRuntimeProofSha256,frontendWitnessSourceProofSha256:a.frontendWitnessSourceProofSha256,
      context:e.owner.context,registration:e.owner.registration,creationReplySha256:e.owner.creationReplySha256,submitWitnessSha256:e.submitSnapshot.bodySha256,ownedPackedGraySha256:e.binding.expected.ownedPackedGraySha256,
      hostCompletion:{protocol:completion.protocol,ownerLease:completion.ownerLease,owner:completion.owner,processEpoch:completion.processEpoch,requestId:completion.requestId,requestSha256:completion.requestSha256,nativeReplySha256:completion.nativeReplySha256,receiptAcknowledged:completion.receiptAcknowledged,nativeFailed:completion.nativeFailed},
      currentInput:e.currentInput,rawCamera:e.binding.rawCamera,consumedSourceDependencies:evidence.consumedSourceDependencies,imuLossAdmission:evidence.imuLossAdmission,
      quality:{protocol:q.protocol,eligible:q.eligible,retireRequired:q.retireRequired,strictState:q.strict.state,modelStatus:q.model.status,modelEligible:q.model.eligible,nativeQualified:false,physicalUp:null,fullRank:null,physicalAccuracy:null,walkingHeading:null}}};
    const event:Extract<IndoorTrackingEvent,{kind:"provider-pose"}>={...envelope(true),kind:"provider-pose",pose:{providerId:NATIVE_V2_PROVIDER,providerVersion:NATIVE_V2_VIEWER_VERSION,frameId:"NativeBasalt-configured-world-XY-Z",frameEpoch:candidate.frameEpoch,
     horizontalHandedness:"right-handed-up",xM:candidate.xM,yM:candidate.yM,upM:candidate.upM,tracking:"tracking",qualification:"conditional",qualificationEvidenceId:candidate.qualificationBasis,
     reportedErrorM:null,nativeBuildId:null,physicalFloorId:null,correlationGroups:["Basalt-internal-camera-IMU-fusion"]}};
    // Leave routing-envelope room under the unchanged 32KiB HostBridge bound.
    utf8(JSON.stringify({event,diagnostic}),30*1024);
    const checked=nativeV2ViewerEvidence(event,diagnostic,candidate.clockEpoch,options.admission);
    if(!checked||previous&&(checked.context!==previous.context||checked.target<=previous.target||checked.consumed<=previous.consumed||checked.emission<previous.emission||checked.captureId===previous.captureId||checked.target-previous.target>250000000n))throw Error("native-v2-viewer-evidence-or-world-gap");
    previous=checked;last=event;options.onEvent(event,diagnostic);return true;
   }catch{retire("native-v2-viewer-current-evidence-invalid");return false;}
  },
 });
}

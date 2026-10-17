// SPDX-License-Identifier: MIT
import {createBasaltProviderState} from "./provider";
import {createSurvivingHostModelQuality} from "../../../../../experiments/basalt-native-quality/model-quality";
import {text} from "../../../../../packages/shared/src/indoor/basalt-geometric-quality-packet";
import {exactNs,object,same} from "../native-context";
import {authenticateV2Current,assertV2Admission,type NativeWitnessV2Owner} from "./context";
import {currentInputFromPump} from "./proof";
import type {WitnessV2Emission} from "./session";
/** Actual Android-native admission is independent of the GNU/WASI whitelists.
 * Both unchanged rolling source gates AND current prebackend geometry are mandatory. */
export function createNativeWitnessV2Quality(owner:NativeWitnessV2Owner,options:Readonly<{allowUnmeasuredExperimentalModel:boolean;allowConfiguredGravityZUpAssumption:boolean}>){
 assertV2Admission(owner.artifact);
 if(!options.allowUnmeasuredExperimentalModel||!options.allowConfiguredGravityZUpAssumption)throw Error("native-v2-explicit-model-assumptions-required");
 const c=owner.context,r=owner.registration;
 const declaration={lineagePolicy:"rolling-four-mature-sets-v1" as const,profileId:text(c.image_processing_identity),profileRestartKey:text(c.profile_restart_key),allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true};
 const providerOwner={sourceClock:text(c.source_clock),clockEpoch:text(c.clock_epoch),frameEpoch:text(c.frame_epoch),worldEpoch:text(c.frame_epoch),reactorHandle:owner.handle,artifactSha256:owner.artifact.artifactSha256};
 const provider=createBasaltProviderState(providerOwner,declaration,owner.artifact.artifactSha256);
 const quality=createSurvivingHostModelQuality({owner_token:text(c.owner_token),artifact_sha256:owner.artifact.artifactSha256,calibration_sha256:text(c.calibration_sha256),config_sha256:text(c.config_sha256),image_processing_identity:text(c.image_processing_identity),source_clock:text(c.source_clock),clock_epoch:text(c.clock_epoch),frame_epoch:text(c.frame_epoch),local_instance_epoch:text(r.observer_local_instance_epoch),diagnostic_owner_epoch:text(r.diagnostic_owner_epoch),reactor_handle:owner.handle,restart_key:text(r.restart_key),camera_resolutions:[owner.resolution]},
  {enabled:true,providerOwner:{worldEpoch:providerOwner.worldEpoch,profileId:declaration.profileId,profileRestartKey:declaration.profileRestartKey,coordinateBasis:"Basalt-world-XY-and-positive-Z-from-configured-gravity-model",lineagePolicy:declaration.lineagePolicy}});
 let stopped=false,ever=false,nextOrdinal=0,lastTarget:bigint|null=null;
 function close(){stopped=true;provider.lose("native-v2-owner-retired");quality.close();}
 return Object.freeze({
  accept(value:WitnessV2Emission){
   try{if(stopped||value.owner!==owner||value.binding.expected.ordinal!==nextOrdinal||!same(value.binding.expected.context,c)||!same(value.binding.expected.registration,r)||value.binding.expected.width!==owner.resolution[0]||value.binding.expected.height!==owner.resolution[1])throw Error("native-v2-current-quality-owner-frame");
    const current=currentInputFromPump(value.submitSnapshot,value.envelope,value.binding.expected);
    if(!same(current,value.currentInput)||current.consumed_raw_imu_ns!==value.actualConsumedNs||!same(value.envelope.backend_reply,value.backend)||!object(value.backend.diagnostic_output))throw Error("native-v2-quality-fulfilled-current-input");
    const target=exactNs(current.target_ns);if(lastTarget!==null&&target<=lastTarget)throw Error("native-v2-quality-current-order");lastTarget=target;nextOrdinal++;
    const diagnostic=authenticateV2Current(owner,value.backend.diagnostic_output,current);
    if(!same(diagnostic.native_context,c))throw Error("native-v2-quality-model-owner");
    const strict=provider.accept({diagnosticOutput:diagnostic,expectedCaptureId:current.capture_id,expectedTargetNs:current.target_ns});
    const model=quality.accept({packet:diagnostic.current_observation_reprojection??null,diagnosticOutput:diagnostic,currentInput:current,providerResult:strict});
    const retireRequired=strict.state==="lost"||model.status==="failed"||model.status==="incompatible"||ever&&!model.eligible;
    if(model.eligible)ever=true;if(retireRequired)close();
    return Object.freeze({protocol:"walkthu-android-native-witness-AND/v2" as const,strict,model,eligible:!retireRequired&&model.eligible,candidate:retireRequired?null:model.candidate,retireRequired,
     nativeQualified:false as const,physicalUp:null,fullRank:null,physicalAccuracy:null,walkingHeading:null,physicalBodyCarry:null});
   }catch(error){close();throw error;}
  },close,snapshot:()=>Object.freeze({stopped,ever,nextOrdinal}),
 });
}

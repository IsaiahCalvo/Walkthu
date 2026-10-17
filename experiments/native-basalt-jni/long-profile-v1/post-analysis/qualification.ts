// SPDX-License-Identifier: MIT
import {createGNUProof,type Admission} from './native-proof';
import {createBasaltProviderState} from './provider-strict';
import {createSurvivingHostModelQuality} from '/workspace/scratch/indoor-runtime/experiments/basalt-native-quality/model-quality';
/** This saved ABI did NOT retain pre-backend frontend keysets. Do not derive an
 * "independent" currentInput from its output packet. Strict solver/lineage
 * candidate remains separately observable; full geometry AND stays UNKNOWN. */
export function createGNUQualification(input:Admission){
 const proof=createGNUProof(input),c=proof.context,r=proof.registration;
 const owner={sourceClock:c.source_clock,clockEpoch:c.clock_epoch,frameEpoch:c.frame_epoch,worldEpoch:c.frame_epoch,reactorHandle:r.handle,artifactSha256:c.artifact_sha256};
 const declaration={lineagePolicy:'rolling-four-mature-sets-v1' as const,profileId:c.image_processing_identity,profileRestartKey:c.profile_restart_key,allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true};
 const strict=createBasaltProviderState(owner,declaration,c.artifact_sha256);
 const geometry=createSurvivingHostModelQuality({owner_token:c.owner_token,artifact_sha256:c.artifact_sha256,calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity,source_clock:c.source_clock,clock_epoch:c.clock_epoch,frame_epoch:c.frame_epoch,local_instance_epoch:r.observer_local_instance_epoch,diagnostic_owner_epoch:r.diagnostic_owner_epoch,reactor_handle:r.handle,restart_key:r.restart_key,camera_resolutions:proof.resolutions},{enabled:true,providerOwner:{worldEpoch:c.frame_epoch,profileId:declaration.profileId,profileRestartKey:declaration.profileRestartKey,coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:declaration.lineagePolicy}});
 let failed=false;
 return {
  context:c,registration:r,
  accept(raw:unknown,expected:Readonly<{target:string;capture:string;consumed:string}>){
   try{
    const d=proof.checkCurrent(raw,expected),provider=strict.accept({diagnosticOutput:d,expectedCaptureId:expected.capture,expectedTargetNs:expected.target});
    const model=geometry.accept({packet:d.current_observation_reprojection??null,diagnosticOutput:d,currentInput:null,providerResult:provider});
    return {provider,model,eligible:false as const,candidate:null,reason:'independent-prebackend-camera-key-witness-unavailable',nativeQualified:false as const,physicalAccuracy:null};
   }catch(error){failed=true;strict.lose('native-proof-contract-failed');geometry.close();throw error;}
  },
  close(raw:unknown){try{proof.close(raw);}finally{geometry.close();}return {frames:proof.count(),contractFailed:failed,retired:true,nativeQualified:false,physicalAccuracy:null};},
 };
}

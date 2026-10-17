// SPDX-License-Identifier: MIT
// GNU/host proof orchestration only. The portable witness decoder is proof.ts;
// RN uses its independently verified Service owner/model/file admission instead.
import {createGNUProof,type Admission} from './native-proof-v2';
import {ownFrontendWitness,currentInputFromPump,type ExpectedFrame,type FrontendSnapshot} from './proof';
import {createBasaltProviderState} from '../long-profile-v1/post-analysis/provider-strict';
import {createSurvivingHostModelQuality} from '/workspace/scratch/indoor-runtime/experiments/basalt-native-quality/model-quality';
import {need,object,copyOwned} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/basalt-geometric-quality-packet';
export function createGNUFrontendV2Qualification(admission:Admission){
 const proof=createGNUProof(admission),c=proof.context,r=proof.registration;
 const owner={sourceClock:c.source_clock,clockEpoch:c.clock_epoch,frameEpoch:c.frame_epoch,worldEpoch:c.frame_epoch,reactorHandle:r.handle,artifactSha256:c.artifact_sha256};
 const declaration={lineagePolicy:'rolling-four-mature-sets-v1' as const,profileId:c.image_processing_identity,profileRestartKey:c.profile_restart_key,allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true};
 const provider=createBasaltProviderState(owner,declaration,c.artifact_sha256),quality=createSurvivingHostModelQuality({owner_token:c.owner_token,artifact_sha256:c.artifact_sha256,calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity,source_clock:c.source_clock,clock_epoch:c.clock_epoch,frame_epoch:c.frame_epoch,local_instance_epoch:r.observer_local_instance_epoch,diagnostic_owner_epoch:r.diagnostic_owner_epoch,reactor_handle:r.handle,restart_key:r.restart_key,camera_resolutions:proof.resolutions},{enabled:true,providerOwner:{worldEpoch:c.frame_epoch,profileId:declaration.profileId,profileRestartKey:declaration.profileRestartKey,coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:declaration.lineagePolicy}});
 let pending:FrontendSnapshot|null=null,stopped=false,ever=false;
 const retire=()=>{stopped=true;pending=null;quality.close();};
 return {
  registerSubmit(envelope:unknown,frame:ExpectedFrame){
   try{need(!stopped&&pending===null,'one-current-owned-v2-submit');need(proof.resolutions.length===1&&frame.width===proof.resolutions[0][0]&&frame.height===proof.resolutions[0][1],'submit-dimensions-match-independent-owned-calibration');const backend=object(object(copyOwned(envelope)).backend_reply);need(backend.status==='waiting-imu'||backend.status==='emitted','actual-accepted-current-submit-only');
    const witness=ownFrontendWitness(envelope,frame);need(witness.ordinal===proof.count(),'next-owned-v2-frame-ordinal');pending=witness;return witness;
   }catch(error){retire();throw error;}
  },
  complete(envelope:unknown,frame:ExpectedFrame){
   try{need(!stopped&&pending!==null,'actual-pending-submit-witness-required');const current=currentInputFromPump(pending,envelope,frame),backend=object(object(copyOwned(envelope)).backend_reply);need(backend.status==='emitted','actual-fulfilled-current-emission-only');
    const d=proof.checkCurrent(backend.diagnostic_output,{target:current.target_ns,capture:current.capture_id,consumed:current.consumed_raw_imu_ns});pending=null;
    const strict=provider.accept({diagnosticOutput:d,expectedCaptureId:current.capture_id,expectedTargetNs:current.target_ns});
    const model=quality.accept({packet:d.current_observation_reprojection??null,diagnosticOutput:d,currentInput:current,providerResult:strict});
    const mustRetire=strict.state==='lost'||model.status==='failed'||model.status==='incompatible'||ever&&!model.eligible;
    if(model.eligible)ever=true;if(mustRetire)retire();
    return {protocol:'walkthu-native-frontend-v2-AND/v1' as const,strict,model,eligible:!mustRetire&&model.eligible,candidate:mustRetire?null:model.candidate,retireRequired:mustRetire,nativeQualified:false as const,physicalUp:null,fullRank:null,physicalAccuracy:null,walkingHeading:null};
   }catch(error){retire();throw error;}
  },
  close(actual:unknown){try{proof.close(actual);}finally{retire();}},
 };
}

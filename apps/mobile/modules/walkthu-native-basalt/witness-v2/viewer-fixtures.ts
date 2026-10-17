// Authored event-boundary fixture, not a geometry/solver/native success result.
import type {NativeWitnessV2Candidate,NativeWitnessV2Evidence} from "./capture";
import type {WitnessV2Emission} from "./session";
export function authoredViewerCandidate(e:WitnessV2Emission):NativeWitnessV2Candidate&Readonly<{lineagePolicy:"rolling-four-mature-sets-v1"}>{
 const c=e.owner.context,r=e.owner.registration;
 return Object.freeze({lineagePolicy:"rolling-four-mature-sets-v1",xM:1,yM:2,upM:3,quaternionWxyz:[1,0,0,0],qualification:"conditional",qualificationBasis:"explicit-unmeasured-Basalt-model-and-current-graph-lineage",coordinateBasis:"Basalt-world-XY-and-positive-Z-from-configured-gravity-model",
 physicalUp:null,reportedErrorM:null,walkingHeading:null,physicalFloor:null,nativeQualified:false,geometricInlierVerification:null,visualObservability:null,sameWorldRecoveryQualified:null,
 sourceClock:String(c.source_clock),clockEpoch:String(c.clock_epoch),frameEpoch:String(c.frame_epoch),worldEpoch:String(c.frame_epoch),profileId:String(c.image_processing_identity),profileRestartKey:String(c.profile_restart_key),artifactSha256:e.owner.artifact.artifactSha256,
 reactorHandle:e.owner.handle,observerInstanceEpoch:String(r.observer_local_instance_epoch),targetNs:e.currentInput.target_ns,consumedImuNs:e.currentInput.consumed_raw_imu_ns,emissionSteadyNs:"100",receiptSteadyNs:"101",captureId:e.currentInput.capture_id,continuousLandmarks:8,consecutiveSupportedEmissions:3});
}
export function authoredViewerEvidence(e:WitnessV2Emission,candidate=authoredViewerCandidate(e)):NativeWitnessV2Evidence{
 return {emission:e,consumedSourceDependencies:{meaning:"authored-dependencies-only-not-raw-ABI-pop"},imuLossAdmission:{authority:"authored"},quality:{protocol:"walkthu-android-native-witness-AND/v2",eligible:true,candidate,retireRequired:false,nativeQualified:false,physicalUp:null,fullRank:null,physicalAccuracy:null,walkingHeading:null,physicalBodyCarry:null,
 strict:{lineagePolicy:"rolling-four-mature-sets-v1",state:"conditional",reason:"authored-boundary-only",candidate,resetRequired:false,nativeQualified:false,physicalAccuracy:null},
 model:{schema:"walkthu-basalt-surviving-host-quality-v2",policyVersion:"post-surviving-host-full-huber-8-host-3-transitions-v2",status:"compatible",reason:"authored-boundary-only",targetNs:candidate.targetNs,modelCompatibilityEligible:true,modelLostForOwner:false,coverage:null,candidate,eligible:true,providerLostForOwner:false,combinedReason:null,qualification:"explicit-model-assumption-only",rawHuberTransitionPx:1,observationStddevPx:.5,nativeQualified:false,statisticalInlierVerification:null,physicalPoseCovariance:null,visualObservability:null,physicalAccuracy:null,sameWorldRecoveryQualification:null,defaultsChanged:false}}};
}

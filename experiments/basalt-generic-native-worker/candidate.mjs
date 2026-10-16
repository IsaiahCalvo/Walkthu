// Original MIT. Bounded wire ownership after the actual shared provider gate; no substitute geometry test.
import{copyData,ns,text,finite}from'../native-worker-vio/data.mjs';import{ARTIFACTS}from'./pins.mjs';
export function ownConditionalCandidate(candidate,profile,{targetNs,captureId,actualConsumedNs}){
 const c=copyData(candidate,32768);
 if(c.lineagePolicy!=='rolling-four-mature-sets-v1')throw Error('native-rolling-lineage-required');
 if(c.qualification!=='conditional'||c.qualificationBasis!=='explicit-unmeasured-Basalt-model-and-current-graph-lineage'||c.coordinateBasis!=='Basalt-world-XY-and-positive-Z-from-configured-gravity-model'||c.nativeQualified!==false||c.artifactSha256!==ARTIFACTS.backend.sha256)throw Error('native-conditional-wire-role');
 for(const k of['physicalUp','reportedErrorM','walkingHeading','physicalFloor','geometricInlierVerification','visualObservability','sameWorldRecoveryQualified'])if(c[k]!==null)throw Error('native-conditional-unknown-authority');
 if(c.sourceClock!==profile.scope.source_clock||c.clockEpoch!==profile.scope.clock_epoch||c.frameEpoch!==profile.scope.frame_epoch||c.worldEpoch!==profile.worldEpoch||c.profileId!==profile.declarationId||c.profileRestartKey!==profile.cameraRestartKey||c.targetNs!==targetNs||c.captureId!==captureId)throw Error('native-conditional-current-source');
 for(const k of['xM','yM','upM'])finite(c[k]);if(!Array.isArray(c.quaternionWxyz)||c.quaternionWxyz.length!==4||Math.abs(Math.hypot(...c.quaternionWxyz.map(v=>finite(v)))-1)>.001)throw Error('native-conditional-quaternion');
 const target=ns(c.targetNs),consumed=ns(c.consumedImuNs);if(c.consumedImuNs!==actualConsumedNs)throw Error('native-conditional-consumption-mismatch');if(consumed<target||consumed-target>10000000n||ns(c.receiptSteadyNs)<ns(c.emissionSteadyNs))throw Error('native-conditional-clock');
 if(!Number.isSafeInteger(c.reactorHandle)||c.reactorHandle<1||c.reactorHandle>2147483647||!Number.isSafeInteger(c.continuousLandmarks)||c.continuousLandmarks<8||c.continuousLandmarks>4096||c.consecutiveSupportedEmissions!==3||!/^[1-9][0-9]{0,19}$/.test(text(c.observerInstanceEpoch,20)))throw Error('native-conditional-wire-evidence');
 return c;
}

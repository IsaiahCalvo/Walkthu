// Mechanically reused authored native controls; generic software identity only.
// SPDX-License-Identifier: MIT
// Authored wire-validation controls only, not estimator-generated positions.
import test from 'node:test';import assert from 'node:assert/strict';
import {createOriginalFlowInputAdapter} from './input.mjs';
import {frame} from '../native-worker-vio/fixtures.mjs';
import {ownConditionalCandidate} from './candidate.mjs';
import {createNativeProfile} from '../native-worker-vio/profile.mjs';
import {prior,declaration,stamp} from '../native-worker-vio/fixtures.mjs';import{ARTIFACTS}from'./pins.mjs';
const profile=createNativeProfile(prior(),declaration(),'{}');
function authored(){return{lineagePolicy:ARTIFACTS.lineagePolicy,qualification:'conditional',qualificationBasis:'explicit-unmeasured-Basalt-model-and-current-graph-lineage',coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',nativeQualified:false,artifactSha256:ARTIFACTS.backend.sha256,physicalUp:null,reportedErrorM:null,walkingHeading:null,physicalFloor:null,geometricInlierVerification:null,visualObservability:null,sameWorldRecoveryQualified:null,sourceClock:profile.scope.source_clock,clockEpoch:profile.scope.clock_epoch,frameEpoch:profile.scope.frame_epoch,worldEpoch:profile.worldEpoch,profileId:profile.declarationId,profileRestartKey:profile.cameraRestartKey,targetNs:stamp(10),consumedImuNs:stamp(12),emissionSteadyNs:'100',receiptSteadyNs:'101',captureId:'authored-capture',xM:0,yM:0,upM:0,quaternionWxyz:[1,0,0,0],reactorHandle:1,continuousLandmarks:8,consecutiveSupportedEmissions:3,observerInstanceEpoch:'1'};}
const check=c=>ownConditionalCandidate(c,profile,{targetNs:stamp(10),captureId:'authored-capture',actualConsumedNs:stamp(12)});
test('generic321a rolling wire is copied without modifying unknown authority fields',()=>{const c=authored(),owned=check(c);c.xM=1;assert.equal(owned.xM,0);assert.equal(owned.geometricInlierVerification,null);assert.equal(owned.nativeQualified,false);});
for(const [key,value] of [['artifactSha256','922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f'],['lineagePolicy','pairwise-only'],['walkingHeading',0],['consumedImuNs',stamp(21)],['frameEpoch','foreign-world']])test('foreign artifact/policy/authority/watermark cannot cross the native wire: '+key,()=>{const c=authored();c[key]=value;assert.throws(()=>check(c));});

test('conditional candidate cannot borrow a different in-range consumed watermark',()=>{const c=authored();c.consumedImuNs=stamp(17);assert.throws(()=>check(c),/consumption-mismatch/);});
test('actual input completion binds published candidate to the backend watermark',()=>{const input=createOriginalFlowInputAdapter({profile,deriveProfile:()=>profile});const f=frame(profile);f.token='authored-capture';input.prepareFrame(f);const c=authored();c.consumedImuNs=stamp(17);assert.throws(()=>input.complete({sequence:0,nativeQualified:false,metricPose:null,backend:{conditionalEligible:true,providerState:'conditional',conditionalCandidate:c,actualConsumedNs:stamp(12),graphHealth:null,continuityQualified:null}}),/consumption-mismatch/);input.close();});

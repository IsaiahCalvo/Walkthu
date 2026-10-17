// SPDX-License-Identifier: MIT
// Eight NEW adapter seam controls; prior21 production equivariance tests are not rerun.
import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {carryFixed,carryReadiness} from './adapter';
import {createCarryObserver} from './observer';
import type {Sample,PublicContext} from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/v2/usability';
import {IndoorTrackingEngine} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/engine';
import type {IndoorTrackingEvent} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/types';
const context:PublicContext={authority:'provided-TUMVI-room1-calibration-no-phone-authority/high-detail-v1',sourceStep:1,
  owner:{sourceClock:'authored-source',clockEpoch:'authored-clock',frameEpoch:'authored-world',worldEpoch:'authored-world',reactorHandle:1,artifactSha256:'321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'},
  declaration:{profileId:'authored-only-control',profileRestartKey:'authored-long-full-profile-context-'+ 'x'.repeat(300),allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true,lineagePolicy:'rolling-four-mature-sets-v1'}};
function samples(n=24,lostAt=n):Sample[]{return Array.from({length:n},(_,i)=>{
 const targetNs=String(1000000000000000000n+BigInt(i)*100000000n),consumed=String(BigInt(targetNs)+5000000n),steady=String(i*100000000+1);
 const c:NonNullable<Sample['candidate']>={...context.owner,lineagePolicy:'rolling-four-mature-sets-v1',profileId:context.declaration.profileId,profileRestartKey:context.declaration.profileRestartKey,
  xM:i*.3,yM:0,upM:0,quaternionWxyz:[1,0,0,0],qualification:'conditional',qualificationBasis:'explicit-unmeasured-Basalt-model-and-current-graph-lineage',coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',physicalUp:null,reportedErrorM:null,walkingHeading:null,physicalFloor:null,nativeQualified:false,geometricInlierVerification:null,visualObservability:null,sameWorldRecoveryQualified:null,
  observerInstanceEpoch:'1',targetNs,consumedImuNs:consumed,emissionSteadyNs:steady,receiptSteadyNs:steady,captureId:'authored-'+i,continuousLandmarks:8,consecutiveSupportedEmissions:3};
 return {index:i,targetNs,availableNs:consumed,state:i<lostAt?'conditional':'lost',reason:i<lostAt?'authored-port-only':'authored-loss',candidate:i<lostAt?c:null,source:{sourceClock:context.owner.sourceClock,clockEpoch:context.owner.clockEpoch,frameEpoch:context.owner.frameEpoch,consumedNs:consumed,emissionSteadyNs:steady,receiptSteadyNs:steady,sourceToReplayMapping:null}};
});}
const arms=['research-events-unchanged','mobile-short-version-compatible']as const;
test('observer-only source hooks reverse exactly and production engine identity is exact',()=>{
 const h=process.env.CARRY_POST_SOURCE_ROOT!,d=JSON.parse(fs.readFileSync(path.join(h,'derivation.json'),'utf8'));
 for(const f of d.files){let s=fs.readFileSync(f.derived.path,'utf8');for(const[a,b]of [...f.replacements].reverse()){assert.equal(s.split(b).length-1,1);s=s.replace(b,a);}assert.equal(s,fs.readFileSync(f.original.path,'utf8'));}
 for(const x of d.productionEngineIdentity)assert.equal(crypto.createHash('sha256').update(fs.readFileSync(x.actual.path)).digest('hex'),x.sealed.sha256);
 const port=JSON.parse(fs.readFileSync(path.join(h,'runner-port.json'),'utf8'));let runner=fs.readFileSync(port.derived.path,'utf8');for(const[a,b]of [...port.replacements].reverse()){if(b)runner=runner.replace(b,a);else runner=runner.replace(port.deletedBlockReinsertAfter,port.deletedBlockReinsertAfter+a);}assert.equal(runner,fs.readFileSync(port.source.path,'utf8'));
 const emitter=fs.readFileSync('/workspace/scratch/indoor-runtime/apps/mobile/src/features/capture/original-flow-viewer-source.ts','utf8');assert(emitter.includes('"OriginalFlow-generic-observed-reactor:"'));assert.equal(context.owner.artifactSha256.length,64);
});
test('all five readiness fixtures retain exact original engine and fix records in both event arms',()=>{
 for(const arm of arms)for(const variant of ['normal','wrong-second','missing-second','late-second','same-page-second']as const){const r=carryReadiness(samples(),context,variant,arm);assert.equal(r.records.length,24);assert.equal(r.summary.queries,24);assert(r.records.every(x=>x.walkingHeadingRad===null&&x.walkingState==='unknown'&&x.covariance===null));}
});
test('research IDs remain intact while separately branded mobile version arm reaches unchanged production helper',()=>{
 const a=carryReadiness(samples(),context,'normal',arms[0]),b=carryReadiness(samples(),context,'normal',arms[1]);
 assert.deepEqual(a.engine,b.engine);assert.equal(a.summary.displayedQueries,0);assert(a.records.some(x=>x.helperReason==='invalid-or-unavailable-provider-position'));assert(b.summary.displayedQueries>0);
 assert.equal(b.summary.independentContext.declaration.profileRestartKey,context.declaration.profileRestartKey);assert(b.summary.shortProviderVersionDoesNotIdentifyRestart);
});
test('fixed tap resets and sticky loss are forwarded through both engine/helper without stale display',()=>{
 for(const arm of arms){const r=carryFixed(samples(24,18),context,[0,10],arm);assert(!r.records[10].displayed);assert(r.records.slice(18).every(x=>!x.displayed&&x.helperState==='unknown'));}
});
test('real raw source/consumed endpoint sidecars remain separate from receipt-only helper clocks',()=>{
 const data=samples(),before=JSON.stringify(data),r=carryReadiness(data,context,'normal',arms[1]);assert.equal(JSON.stringify(data),before);
 for(const x of r.records.filter(x=>x.helperState==='conditional')){assert.equal(x.helperIntervalBasis,'receipt-only');assert(x.rawFrom&&x.rawTo);assert.equal(x.rawTo.targetNs,data[x.index].targetNs);assert.equal(x.rawTo.consumedNs,data[x.index].source.consumedNs);assert.equal(x.rawTo.sourceToHostMapping,null);assert.notEqual(x.rawTo.targetNs,x.rawTo.consumedNs);}
});
test('new adapter preserves full prefixes and cannot substitute a foreign current profile',()=>{
 const a=samples(24),b=a.slice(0,12);for(const arm of arms){const x=carryReadiness(a,context,'normal',arm),y=carryReadiness(b,context,'normal',arm);assert.deepEqual(x.records.slice(0,12),y.records);}
 const foreign={...context,declaration:{...context.declaration,profileRestartKey:'foreign'}};assert.throws(()=>carryReadiness(a,foreign,'normal',arms[1]),/profileRestartKey|equal/i);
});
test('pause and new physical fixes clear the wired observer instead of retaining a previous arrow',()=>{
 const data=samples(5),o=createCarryObserver(data,context,arms[1],'authored-controls'),engine=new IndoorTrackingEngine('authored-controls',{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});let id=0;
 const send=(index:number,body:object)=>{const at=index*100,event={eventId:'authored-'+ ++id,receivedSessionMs:at,clock:{id:'authored-receipt',epoch:'1',value:at,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},...body}as IndoorTrackingEvent;assert(engine.accept(event).accepted);o.hooks.onEvent!(event,at);};
 for(let i=0;i<5;i++){if(i===3)send(i,{kind:'tracking-control',action:'pause'});else if(i===4)send(i,{kind:'confirm-location',physicalFloorId:'authored-level',page:{documentId:'doc',assetId:'one',pageIndex:0,width:1000,height:1000,xPct:.5,yPct:.5}});else send(i,{kind:'provider-pose',pose:{providerId:'authored',frameId:'authored',frameEpoch:'authored-world',horizontalHandedness:'right-handed-up',xM:i*.3,yM:0,upM:0,reportedErrorM:null,tracking:'tracking',qualification:'conditional',qualificationEvidenceId:null,nativeBuildId:null,providerVersion:'authored',correlationGroups:[]}});o.hooks.onQuery!(i,engine.snapshot(i*100),i*100);}
 assert.equal(o.records[3].helperReason,'tracking-not-active');assert.equal(o.records[4].helperReason,'physical-fix-resets-translation');assert(!o.records[3].displayed&&!o.records[4].displayed);
});
test('no candidate orientation or empty/lost payload manufactures walking or a viewer vector',()=>{
 const a=samples(),b=a.map((s,i)=>({...s,candidate:s.candidate?{...s.candidate,quaternionWxyz:[Math.cos(i),0,0,Math.sin(i)]}:null}));
 assert.deepEqual(carryReadiness(a,context,'normal',arms[1]).records,carryReadiness(b,context,'normal',arms[1]).records);
 const empty=a.map(s=>({...s,state:'lost'as const,candidate:null}));for(const arm of arms){const r=carryReadiness(empty,context,'normal',arm);assert.equal(r.summary.displayedQueries,0);assert.equal(r.summary.unknownOrWithdrawnQueries,a.length);}
});

// SPDX-License-Identifier: MIT
// Causal authored registration reachability only; never a physical recovery policy.
import assert from 'node:assert/strict';
import {IndoorTrackingEngine} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/engine';
import type {IndoorTrackingEvent} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/types';
export type Sample={index:number;sourceNs:string;consumedNs:string|null;sourceClock:string;clockEpoch:string;frameEpoch:string;ownerKey:string;eligible:boolean;qualification:'initial'|'conditional-reentry'|'none';status:string;reason:string;position:readonly[number,number,number]|null;receiptSteadyNs:string|null;emissionSteadyNs:string|null};
export type Options={minimumChordM:.5|1;variant?:'normal'|'missing-second'|'late-second'|'same-page-second'|'wrong-second';entranceBeforePose?:boolean;browse?:boolean;physicalLevel?:string};
const ns=(v:string)=>{assert(/^(0|[1-9][0-9]{0,18})$/.test(v),'canonical exact source clock');return BigInt(v);};
const key=(s:Sample)=>JSON.stringify([s.ownerKey,s.sourceClock,s.clockEpoch,s.frameEpoch]);
export function evaluate(samples:readonly Sample[],options:Options,hooks:import('./observer').CarryHooks={}){
 assert(samples.length>0&&samples.length<=601);assert(options.minimumChordM===.5||options.minimumChordM===1);
 const engine=new IndoorTrackingEngine('readiness-assisted-synthetic-registration',{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});
 const origin=ns(samples[0].sourceNs),variant=options.variant??'normal';let ordinal=0,episode=0,last:Sample|null=null,anchor:Sample|null=null,secondAttempted=false,priorTime=-1n,receiptOffsetMs=0;
 const records:any[]=[],fixes:any[]=[],episodes:any[]=[];let lossEvents=0,sourceChanges=0;
 const send=(at:number,body:Record<string,unknown>,withdrawal=false)=>{const event={eventId:'authored-'+ ++ordinal,receivedSessionMs:at,clock:{id:'readiness-synthetic-logical-receipt',epoch:'evaluation-1',value:withdrawal?null:at,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},...body}as IndoorTrackingEvent;const d=engine.accept(event);assert(d.accepted,d.reason);hooks.onEvent?.(event,at);};
 const pose=(s:Sample,at:number,tracking:'tracking'|'lost')=>{assert(s.position);send(at,{kind:'provider-pose',pose:{providerId:'provided-public-certified-research',frameId:'configured-gravity-world-XY-Z',frameEpoch:s.frameEpoch,horizontalHandedness:'right-handed-up',xM:s.position[0],yM:s.position[1],upM:s.position[2],reportedErrorM:null,tracking,qualification:'conditional',qualificationEvidenceId:'synthetic-registration-not-physical-recovery',nativeBuildId:null,providerVersion:key(s),correlationGroups:['provided-public-camera-IMU-one-estimator'],physicalFloorId:null}},tracking==='lost');};
 const fix=(s:Sample,at:number,number:number,point:readonly[number,number])=>{const valid=point.every(v=>Number.isFinite(v)&&v>=0&&v<=1);if(valid)send(at,{kind:'confirm-location',page:{documentId:'authored-reachability-page',assetId:'authored-revision',pageIndex:0,width:1000,height:1000,xPct:point[0],yPct:point[1]},physicalFloorId:options.physicalLevel??'authored-level'});fixes.push({episode,index:s.index,number,executed:valid,reason:valid?'current-explicit-authored-tap':'authored-similarity-tap-outside-page',progress:engine.snapshot(at).registrationProgress});};
 for(const s of samples){
  assert(s.index===records.length,'complete chronological denominator');const t=ns(s.sourceNs);assert(t>priorTime,'strict source clock order');priorTime=t;if(s.eligible)assert(s.consumedNs!==null&&ns(s.consumedNs)>t,'eligible exact later IMU retained');const delta=t-origin;assert(delta>=0n&&delta<=BigInt(Number.MAX_SAFE_INTEGER));const at=Number(delta)/1e6+receiptOffsetMs;let queryAt=at;
  if(options.entranceBeforePose&&s.index===0)fix(s,at,0,[.5,.5]);
  assert(!s.eligible||s.position!==null,'eligible evidence needs actual finite pose');const current=s.eligible&&s.position!==null;const changed=current&&last!==null&&key(last)!==key(s);
  if(last&&(!current||changed)){pose(last,at,'lost');lossEvents++;if(changed)sourceChanges++;last=null;anchor=null;secondAttempted=false;assert.equal(engine.snapshot(at).pageEstimate,null,'eligibility loss cannot retain registration');}
  if(current){
   assert(s.position!.every(Number.isFinite));pose(s,at,'tracking');
   if(!anchor){episode++;anchor=s;secondAttempted=false;episodes.push({episode,first:s.index,last:s.index,eligibleQueries:0,firstFixIndex:s.index,secondFixIndex:null});fix(s,at,1,[.5,.5]);}
   const e=episodes.at(-1)!;e.last=s.index;e.eligibleQueries++;
   if(!secondAttempted&&s.index>anchor.index&&Math.hypot(s.position![0]-anchor.position![0],s.position![1]-anchor.position![1])>=options.minimumChordM){
    secondAttempted=true;e.secondFixIndex=s.index;
    if(variant!=='missing-second'){
     const page:readonly[number,number]=variant==='same-page-second'?[.5,.5]:[.5+.05*(s.position![0]-anchor.position![0])+(variant==='wrong-second'?.1:0),.5+.05*(s.position![1]-anchor.position![1])];
     // late fix is deliberately after the existing engine's1000ms pose age; no future source is borrowed.
     if(variant==='late-second'){receiptOffsetMs+=1001;queryAt=at+1001;}fix(s,queryAt,2,page);
    }
   }
   last=s;
  }
  if(options.browse)send(queryAt,{kind:'plan-asset-current',documentId:'other-browsed-page',assetId:'other-browsed-revision'});
  const snapshot=engine.snapshot(queryAt);assert(!snapshot.pageEstimate||current,'no current source no estimate');
  hooks.onQuery?.(s.index,snapshot,queryAt);
  records.push({index:s.index,sourceStatus:s.status,sourceQualification:s.qualification,state:snapshot.state,progress:snapshot.registrationProgress,estimated:snapshot.state==='estimated',registered:snapshot.pageEstimate!==null,uncertainty:snapshot.uncertainty,episode:current?episode:null});
 }
 const counts=(name:string)=>Object.fromEntries([...new Set(records.map(r=>r[name]))].map(k=>[String(k),records.filter(r=>r[name]===k).length]));let run=0,longest=0;for(const r of records){run=r.estimated?run+1:0;longest=Math.max(longest,run);}
 return{records,summary:{queries:samples.length,minimumChordM:options.minimumChordM,variant,sourceStates:counts('sourceStatus'),sourceQualifications:counts('sourceQualification'),states:counts('state'),progress:counts('progress'),eligibleQueries:samples.filter(s=>s.eligible).length,estimatedQueries:records.filter(r=>r.estimated).length,longestConsecutiveEstimates:longest,firstEstimate:records.find(r=>r.estimated)?.index??null,lastEstimate:records.filter(r=>r.estimated).at(-1)?.index??null,episodes,explicitAuthoredTapCount:fixes.filter(v=>v.executed).length,fixes,lossEvents,sourceChanges,uncertaintyAlwaysUnknown:records.every(r=>r.uncertainty==='unknown'),physicalAccuracy:null,physicalSameWorldRecoveryQualification:null,sourceToHostMapping:null,GTRead:false,automaticPhysicalFixes:false,sourceIndexTimingIsOnlyLogicalQuerySchedule:true}};
}

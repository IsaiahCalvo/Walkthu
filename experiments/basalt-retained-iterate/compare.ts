// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { IndoorTrackingEngine } from '../../packages/shared/src/indoor/engine';
import { createBasaltProviderState, type BasaltConditionalCandidate } from '../basalt-frontend-pipeline/rolling/provider';
import { createBasaltRetainedIterateState, BASALT_RETAINED_ITERATE_POLICY, type BasaltConditionalCandidate as RetainedCandidate } from './provider';
export const CONFIG='3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d' as const;
export const SCHEDULES=[[0,50],[33,100],[33,150],[33,200]] as const;
const TAPS=[{documentId:'synthetic-availability-sheet',assetId:'synthetic-revision-1',pageIndex:0,width:1000,height:1000,xPct:.45,yPct:.5},{documentId:'synthetic-availability-sheet',assetId:'synthetic-revision-1',pageIndex:0,width:1000,height:1000,xPct:.5,yPct:.5}];
type Candidate=BasaltConditionalCandidate|RetainedCandidate;
export type Row=Record<string,any>;
export const ns=(v:unknown):bigint=>{if(typeof v!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(v)||BigInt(v)>9223372036854775807n)throw Error('exact-source-ns');return BigInt(v);};
const scope=(c:Candidate)=>JSON.stringify([c.sourceClock,c.clockEpoch,c.frameEpoch,c.worldEpoch,c.profileId,c.profileRestartKey,c.artifactSha256,c.reactorHandle,c.observerInstanceEpoch,c.qualificationBasis]);
export type Sample={index:number;sourceNs:string;state:string;reason:string;candidate:Candidate|null};
export function decode(rows:readonly Row[],context:Parameters<typeof createBasaltProviderState>[0],declaration:Parameters<typeof createBasaltProviderState>[1]){
 const strict=createBasaltProviderState(context,declaration),retained=createBasaltRetainedIterateState(context,{...declaration,optimizerAdmissionPolicy:BASALT_RETAINED_ITERATE_POLICY,configMaxIterations:7,configSha256:CONFIG});
 const results:{strict:Sample[];retained:Sample[]}={strict:[],retained:[]};let previous=-1n;
 for(let i=0;i<rows.length;i++){
  const r=rows[i],target=ns(r.input.source_ns),available=ns(r.input.available_source_ns),d=r.output;
  if(r.input.source_camera_index!==i||target<=previous||!d||d.target_ns!==r.input.source_ns||ns(d.consumed_imu_ns)>available||r.input.width!==240||r.input.height!==240)throw Error('pinned-current-public-row');
  const before=JSON.stringify(d),input={diagnosticOutput:d,expectedCaptureId:'room1-cam0-'+i,expectedTargetNs:r.input.source_ns};
  const a=strict.accept(input),b=retained.accept(input);assert.deepEqual(a,r.provider,'original-recorded-strict-result-must-match');assert.equal(JSON.stringify(d),before,'never-rewrite-converged-or-other-source-fields');
  for(const[name,p]of[['strict',a],['retained',b]]as const)results[name].push({index:i,sourceNs:r.input.source_ns,state:p.state,reason:p.reason,candidate:p.candidate});
  previous=target;
 }
 return results;
}
export function evaluate(samples:readonly Sample[],schedule:readonly number[]){
 if(!samples.length||samples.length>601||schedule.length!==2||!schedule.every(Number.isSafeInteger)||schedule[0]<0||schedule[0]>=schedule[1])throw Error('bounded-causal-schedule');
 const engine=new IndoorTrackingEngine('retained-iterate-synthetic-registration',{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});let event=0;const origin=ns(samples[0].sourceNs),records:Row[]=[],fixes:Row[]=[];let last:Candidate|null=null;
 const send=(at:number,body:Row)=>{const decision=engine.accept({eventId:'event-'+ ++event,receivedSessionMs:at,clock:{id:'public-usability-authored-receipt',epoch:'replay-1',value:at,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},...body});assert.equal(decision.accepted,true,decision.reason);};
 for(const s of samples){
  if(s.index!==records.length)throw Error('causal-index');const delta=ns(s.sourceNs)-origin;if(delta<0n||delta>BigInt(Number.MAX_SAFE_INTEGER))throw Error('exact-bounded-relative-time');const at=Number(delta)/1e6;
  if(s.candidate)last=s.candidate;
  if(last){const c=last;send(at,{kind:'provider-pose',pose:{providerId:'provided-public-research-basalt',frameId:'public-conditional-configured-gravity-XY-Z',frameEpoch:c.frameEpoch,horizontalHandedness:'right-handed-up',xM:c.xM,yM:c.yM,upM:c.upM,reportedErrorM:null,tracking:s.candidate?'tracking':'lost',qualification:'conditional',qualificationEvidenceId:c.qualificationBasis,nativeBuildId:null,providerVersion:scope(c),correlationGroups:['public-Basalt-camera-IMU-shared-estimator'],physicalFloorId:null}});}
  for(let n=0;n<2;n++)if(s.index===schedule[n]){const before=engine.snapshot(at);send(at,{kind:'confirm-location',page:TAPS[n],physicalFloorId:'synthetic-physical-level'});const after=engine.snapshot(at);fixes.push({index:s.index,tapNumber:n+1,eligibleCurrentSource:before.availableProviderIds.length>0,progressBefore:before.registrationProgress,progressAfter:after.registrationProgress,registeredAfter:after.pageEstimate!==null});}
  const snapshot=engine.snapshot(at);if(snapshot.pageEstimate&&!s.candidate)throw Error('no-current-candidate-no-estimate');records.push({index:s.index,providerState:s.state,state:snapshot.state,reason:snapshot.reason,progress:snapshot.registrationProgress,estimated:snapshot.state==='estimated',registered:snapshot.pageEstimate!==null,uncertainty:snapshot.uncertainty});
 }
 const counts=(key:string)=>Object.fromEntries([...new Set(records.map(r=>r[key]))].map(k=>[k,records.filter(r=>r[key]===k).length]));let longest=0,streak=0,start=0,span=0n;
 for(const r of records){if(r.estimated){if(!streak)start=r.index;streak++;const next=ns(samples[r.index].sourceNs)-ns(samples[start].sourceNs);if(next>span)span=next;}else streak=0;longest=Math.max(longest,streak);}
 const estimated=records.filter(r=>r.estimated).map(r=>r.index);
 return{records,summary:{schedule:[...schedule],queries:samples.length,fixedSyntheticTaps:fixes,unexecutedTapIndices:schedule.filter(i=>i>=samples.length),states:counts('state'),reasons:counts('reason'),progress:counts('progress'),estimatedQueries:estimated.length,registeredQueries:records.filter(r=>r.registered).length,postSecondTapQueries:records.filter(r=>r.index>schedule[1]).length,postSecondTapEstimated:estimated.filter(i=>i>schedule[1]).length,preSecondTapEstimated:estimated.filter(i=>i<schedule[1]).length,longestConsecutiveEstimatedQueries:longest,longestEstimatedSourceSpanNs:span.toString(),firstEstimated:estimated[0]??null,lastEstimated:estimated.at(-1)??null,uncertaintyAlwaysUnknown:records.every(r=>r.uncertainty==='unknown'),accuracy:null,nativeQualified:false,sourceToHostMapping:null,walkingHeading:null}};
}
export function opportunity(samples:readonly Sample[]){
 const intervals:Row[]=[];let points:Candidate[]=[],key:string|null=null;
 for(const row of samples){const c=row.candidate;if(!c){points=[];key=null;continue;}const current=scope(c);if(!points.length||current!==key){points=[];key=current;intervals.push({first:row.index,last:row.index,queries:0,maximumProviderChordM:0,separationAvailable:false,firstSeparationIndex:null,sourceSpanNs:'0'});}const interval=intervals.at(-1)!;for(const p of points){const distance=Math.hypot(c.xM-p.xM,c.yM-p.yM);assert(Number.isFinite(distance));interval.maximumProviderChordM=Math.max(interval.maximumProviderChordM,distance);if(distance>=.5&&!interval.separationAvailable){interval.separationAvailable=true;interval.firstSeparationIndex=row.index;}}points.push(c);interval.last=row.index;interval.queries++;interval.sourceSpanNs=(ns(c.targetNs)-ns(points[0].targetNs)).toString();}
 return{intervals,feasibleIntervals:intervals.filter(v=>v.separationAvailable).length,automaticFixesExecuted:false};
}

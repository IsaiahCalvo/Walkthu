// SPDX-License-Identifier: MIT
// Research caller for the unchanged shipped engine; no estimator or GT reader.
import {IndoorTrackingEngine} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/engine';
import type {IndoorTrackingEvent,IndoorTrackingSnapshot} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/types';

function need(v:unknown,r:string):asserts v{if(!v)throw Error(r);}
export type Point=readonly[number,number,number];
export type SourceRow=Readonly<{index:number;sourceNs:string;owner:string;eligible:boolean;position:Point|null}>;
export type Fix=Readonly<{index:number;referenceX:number;referenceY:number}>;
export const PAGE=Object.freeze({documentId:'position-only-reference-XY-v1',assetId:'predeclared-100m-square-origin-zero',pageIndex:0,width:10000,height:10000,metres:100,centrePct:.5});
export const POLICY=Object.freeze({schema:'walkthu-GNU-position-fix-policy/v1',queries:601,chords:[.5,1],referenceOrientationUsed:false,futurePathFit:false,referenceClockFit:false,reseed:false,allQueriesRequired:true,physicalUp:'unknown',physicalFloor:'unknown',referencePageIsPhysicalFloor:false,actualPlaneAuthorityAvailable:false,strictUnknownOracleAccess:'forbidden-missing-plane-and-floor-contract',configuredModelOracleAccess:'exactly-two-preselected-XY-positions-under-explicit-experiment-assumption'});
export type Selection=Readonly<{chordM:.5|1;first:number|null;second:number|null;stoppedAtGap:number|null;complete:boolean}>;
const exactNs=(v:string)=>{need(/^(0|[1-9][0-9]{0,18})$/.test(v),'canonical-source-nanoseconds');return BigInt(v);};
export function selectSourceFixes(rows:readonly SourceRow[],chordM:.5|1):Selection{
 need(rows.length===601&&(chordM===.5||chordM===1),'fixed601-predeclared-chord');
 let first:SourceRow|null=null,second:number|null=null,gap:number|null=null,prior=BigInt(-1);
 for(let i=0;i<rows.length;i++){
  const r=rows[i],t=exactNs(r.sourceNs);need(r.index===i&&t>prior&&r.owner.length>0,'complete-ordered-source-denominator');prior=t;
  need(!r.eligible||r.position!==null&&r.position.length===3&&r.position.every(Number.isFinite),'eligible-finite-current-source');
  if(gap!==null||second!==null)continue;
  if(first===null){if(r.eligible)first=r;continue;}
  if(!r.eligible||r.owner!==first.owner){gap=i;continue;}
  if(Math.hypot(r.position![0]-first.position![0],r.position![1]-first.position![1])>=chordM)second=i;
 }
 return Object.freeze({chordM,first:first?.index??null,second,stoppedAtGap:gap,complete:first!==null&&second!==null});
}
export function referencePage(point:Pick<Fix,'referenceX'|'referenceY'>){
 need(Number.isFinite(point.referenceX)&&Number.isFinite(point.referenceY),'finite-two-position-only-fix');
 const xPct=PAGE.centrePct+point.referenceX/PAGE.metres,yPct=PAGE.centrePct-point.referenceY/PAGE.metres;
 need(xPct>=0&&xPct<=1&&yPct>=0&&yPct<=1,'fixed-page-outside-no-recentre');
 return{documentId:PAGE.documentId,assetId:PAGE.assetId,pageIndex:PAGE.pageIndex,width:PAGE.width,height:PAGE.height,xPct,yPct};
}
export const EXPERIMENT_PLANE='experiment-reference-XY-plane-v1-not-a-physical-floor';
export type Plane=Readonly<{kind:'unknown'}>|Readonly<{kind:'configured-gravity-model-experiment'}>|Readonly<{kind:'authored-control-only';handedness:'right-handed-up';floor:string}>;
/** The model experiment is the explicit shipped configured-gravity projection
 * assumption, never independently qualified physical up. Its engine-required
 * floor field is an experiment-plane namespace, not a physical-floor claim. */
export function evaluateTwoPositionFixes(rows:readonly SourceRow[],chordM:.5|1,fixes:readonly Fix[],plane:Plane={kind:'unknown'},variant:'normal'|'missing-second'|'late-second'|'coincident-second'|'wrong-second'='normal'){
 const selected=selectSourceFixes(rows,chordM);need(selected.complete,'two-source-chords-not-available-no-reseed');
 need(fixes.length===2&&fixes[0].index===selected.first&&fixes[1].index===selected.second,'only-two-preselected-position-fixes');
 for(const f of fixes)need(Object.keys(f).sort().join('|')==='index|referenceX|referenceY','only-position-oracle-fields-no-orientation');
 const engine=new IndoorTrackingEngine('position-only-registration-research',{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});
 const origin=exactNs(rows[0].sourceNs);let serial=0,prior:SourceRow|null=null,fatalGap=false,receiptOffsetMs=0;
 const records:{index:number;queryAtSessionMs:number;state:string;progress:string;estimated:boolean;pageEstimate:IndoorTrackingSnapshot['pageEstimate']}[]=[];
 const acceptedFixes:{index:number;accepted:boolean;reason:string}[]=[];
 const eventLog:{index:number;event:IndoorTrackingEvent}[]=[];let currentIndex=-1;
 function send(at:number,body:object){const event={eventId:'position-fix-'+ ++serial,receivedSessionMs:at,clock:{id:'position-fix-logical-receipt-not-source-mapping',epoch:'one-frozen-file-v1',value:at,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},...body}as IndoorTrackingEvent;const decision=engine.accept(event);eventLog.push({index:currentIndex,event:JSON.parse(JSON.stringify(event))});return decision;}
 function pose(r:SourceRow,at:number,tracking:'tracking'|'lost'){
  const p=r.position!;return send(at,{kind:'provider-pose',pose:{providerId:'GNU-certified-source-position-only-research',frameId:'provided-native-world-axis-label-not-physical-plane',frameEpoch:r.owner,horizontalHandedness:plane.kind==='unknown'?'unknown':'right-handed-up',xM:p[0],yM:p[1],upM:plane.kind==='unknown'?null:p[2],reportedErrorM:null,tracking,qualification:'conditional',qualificationEvidenceId:'sealed-current-witness-AND-not-physical-plane',nativeBuildId:null,providerVersion:r.owner,correlationGroups:['one-camera-IMU-estimator'],physicalFloorId:null}});
 }
 for(const r of rows){
  currentIndex=r.index;const delta=exactNs(r.sourceNs)-origin;need(delta>=0&&delta<=BigInt(Number.MAX_SAFE_INTEGER),'bounded-source-time-difference');const at=Number(delta)/1e6+receiptOffsetMs;let queryAt=at;
  if(prior&&(!r.eligible||r.owner!==prior.owner)){need(pose(prior,at,'lost').accepted,'actual-source-withdrawal-accepted');prior=null;fatalGap=true;}
  if(r.eligible&&!fatalGap){need(pose(r,at,'tracking').accepted,'actual-provider-event-accepted');prior=r;}
  for(const [number,f]of fixes.entries())if(f.index===r.index){if(number===1&&variant==='missing-second')continue;const point=number===1&&variant==='coincident-second'?{...fixes[0],index:f.index}:number===1&&variant==='wrong-second'?{...f,referenceX:f.referenceX+1}:f;if(number===1&&variant==='late-second'){receiptOffsetMs+=1001;queryAt=at+1001;}const d=send(queryAt,{kind:'confirm-location',physicalFloorId:plane.kind==='unknown'?null:plane.kind==='authored-control-only'?plane.floor:EXPERIMENT_PLANE,page:referencePage(point)});acceptedFixes.push({index:r.index,accepted:d.accepted,reason:d.reason});}
  const snapshot=engine.snapshot(queryAt);need(!snapshot.pageEstimate||r.eligible&&!fatalGap,'no-estimate-on-waiting-or-gap');
  if(plane.kind==='unknown')need(snapshot.pageEstimate===null,'unknown-plane-cannot-acquire-page-authority');
  records.push({index:r.index,queryAtSessionMs:queryAt,state:snapshot.state,progress:snapshot.registrationProgress,estimated:snapshot.state==='estimated',pageEstimate:snapshot.pageEstimate});
 }
 return{selection:selected,records,acceptedFixes,eventLog,summary:{queries:records.length,actualPositionFixes:acceptedFixes.length,variant,estimatedQueries:records.filter(r=>r.estimated).length,planeMode:plane.kind,physicalUp:'unknown',physicalFloor:'unknown',referenceOrientationUsed:false,futurePathFit:false,reseed:false,uncertainty:'unknown',referencePageIsPhysicalFloor:false,modelProjectionAssumption:plane.kind==='configured-gravity-model-experiment'?'explicit-shipped-configured-gravity-model-not-physical-up-proof':null,engineFloorFieldMeaning:plane.kind==='configured-gravity-model-experiment'?'experiment-plane-namespace-not-physical-floor':null}};
}
/** Actual sealed public data has no independently supplied physical-up/plane or
 * current floor contract. Refuse BEFORE calling the oracle; two position fixes
 * cannot establish those missing facts. This API cannot mint a positive plane. */
export async function actualPositionOnly(rows:readonly SourceRow[],chordM:.5|1,oracle:(index:number)=>Promise<Fix>){
 const selection=selectSourceFixes(rows,chordM);void oracle;
 return{status:'refused-missing-plane-and-floor-capability' as const,selection,queries:rows.length,oracleCalls:0,GTRead:false,reason:'two-position-values-do-not-establish-horizontal-handedness-physical-up-or-floor-continuity',candidateRegistration:false,policy:POLICY};
}

/** Prefix replay sees only already emitted engine events; oracle values and future
 * source positions cannot enter before their original current-frame event. */
export function replayEventPrefix(rows:readonly SourceRow[],events:readonly{index:number;event:IndoorTrackingEvent}[],limit:number,queryTimes?:readonly number[]){
 need(Number.isInteger(limit)&&limit>0&&limit<=601,'bounded-prefix');const engine=new IndoorTrackingEngine('position-only-registration-research',{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true}),origin=exactNs(rows[0].sourceNs);let cursor=0;const records=[];
 for(const r of rows.slice(0,limit)){while(cursor<events.length&&events[cursor].index===r.index){need(engine.accept(events[cursor].event).accepted,'prefix-event-accepted');cursor++;}need(cursor>=events.length||events[cursor].index>r.index,'ordered-event-journal');const at=queryTimes?.[r.index]??Number(exactNs(r.sourceNs)-origin)/1e6,s=engine.snapshot(at);records.push({index:r.index,queryAtSessionMs:at,state:s.state,progress:s.registrationProgress,estimated:s.state==='estimated',pageEstimate:s.pageEstimate});}
 return records;
}

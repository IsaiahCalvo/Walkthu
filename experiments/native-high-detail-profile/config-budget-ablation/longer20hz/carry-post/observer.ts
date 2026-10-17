// SPDX-License-Identifier: MIT
// Actual production leaves; no new heading, direction or registration equations.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {IndoorTranslationDirection,type TranslationDirection} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/translation-direction';
import {IndoorTrackingEngine} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/engine';
import type {IndoorTrackingEvent,IndoorTrackingSnapshot} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/types';
import {registeredMovementVector} from './movement-estimate';
import type {Sample,PublicContext} from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/v2/usability';
export type EventArm='research-events-unchanged'|'mobile-short-version-compatible';

export type CarryHooks = Readonly<{
  onEvent?: (event: IndoorTrackingEvent, at: number) => void;
  onQuery?: (index: number, snapshot: IndoorTrackingSnapshot, at: number) => void;
}>;
export type RawEndpoint = Readonly<{
  index: number; targetNs: string; consumedNs: string | null;
  sourceClock: string; clockEpoch: string; frameEpoch: string;
  sourceToHostMapping: null;
}>;
export type CarryRecord = Readonly<{
  index: number; arm: EventArm; providerState: Sample['state']; engineState: string; engineReason: string;
  registered: boolean; helperState: 'conditional' | 'unknown'; helperReason: string;
  displayed: boolean; displayVectorSha256: string | null;
  helperQualification: TranslationDirection['qualification']; helperIntervalBasis: TranslationDirection['intervalBasis'];
  helperIntervalMs: number | null; displacementM: number | null;
  rawCurrent: RawEndpoint; rawFrom: RawEndpoint | null; rawTo: RawEndpoint | null; rawEndpointIntervalNs: string | null;
  walkingHeadingRad: null; walkingState: 'unknown'; phoneYawUsed: false;
  angularErrorRad: null; covariance: null; bodyCarry: null; acquisitionFreshness: 'unknown';
}>;
const endpoint=(s:Sample):RawEndpoint=>({index:s.index,targetNs:s.targetNs,consumedNs:s.source.consumedNs,
  sourceClock:s.source.sourceClock,clockEpoch:s.source.clockEpoch,frameEpoch:s.source.frameEpoch,sourceToHostMapping:null});
const opaque=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** Both leaves receive the same forwarded event and receipt-only clock.
 * The exact provided-rig target/consumed clocks are sidecar evidence, never relabelled
 * as the engine's authored receipt schedule or an acquisition-age mapping.
 */
export function createCarryObserver(samples:readonly Sample[],context:PublicContext,arm:EventArm,sessionId:string) {
  const helper=new IndoorTranslationDirection();let direction:TranslationDirection|null=null;
  const engine=new IndoorTrackingEngine(sessionId,{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});
  const records:CarryRecord[]=[],byEvent=new Map<string,RawEndpoint>();let pending:string[]=[];
  const hooks:CarryHooks={
    onEvent(event,at){
      assert.equal(event.clock.semantics,'receipt-only');assert.equal(event.clock.mappedSessionMs,null);assert.equal(event.clock.mappingErrorMs,null);
      const before=JSON.stringify(event);
      // A separately branded companion uses the exact existing mobile version
      // format, never truncating/hashing the original research identity. Full
      // independent context is retained and checked alongside each source row.
      const forwarded:IndoorTrackingEvent=arm==='mobile-short-version-compatible'&&event.kind==='provider-pose'
        ?{...event,pose:{...event.pose,providerVersion:'OriginalFlow-generic-observed-reactor:'+context.owner.artifactSha256}}:event;
      const accepted=engine.accept(forwarded);assert(accepted.accepted,accepted.reason);
      direction=helper.observe(forwarded,at);assert.equal(JSON.stringify(event),before,'helper-never-rewrites-original-research-event');
      if(event.kind==='provider-pose'&&event.pose.tracking==='tracking')pending.push(event.eventId);
    },
    onQuery(index,snapshot,at){
      assert.equal(index,records.length);assert.equal(at,snapshot.atSessionMs);const s=samples[index];assert(s&&s.index===index);
      if(s.candidate){const c=s.candidate;assert.equal(c.targetNs,s.targetNs);assert.equal(c.consumedImuNs,s.source.consumedNs);
        for(const k of ['sourceClock','clockEpoch','frameEpoch','worldEpoch','reactorHandle','artifactSha256']as const)assert.equal(c[k],context.owner[k],'independent-current-owner-'+k);
        assert.equal(c.profileId,context.declaration.profileId);assert.equal(c.profileRestartKey,context.declaration.profileRestartKey);
      }
      const actual=engine.snapshot(at);
      for(const k of ['sessionId','atSessionMs','mode','state','reason','registrationProgress','lastConfirmedFix','physicalFloorId','floorStatus','uncertainty','acceptedEvents','rejectedEvents']as const)assert.deepEqual(actual[k],snapshot[k],'identical-corresponding-engine-and-fix-record-'+k);
      const page=(p:IndoorTrackingSnapshot['pageEstimate'])=>p?{documentId:p.documentId,assetId:p.assetId,pageIndex:p.pageIndex,width:p.width,height:p.height,xPct:p.xPct,yPct:p.yPct,a:p.registration.a,b:p.registration.b,providerYSign:p.registration.providerYSign}:null;
      assert.deepEqual(page(actual.pageEstimate),page(snapshot.pageEstimate),'identical-registered-page-geometry-with-independent-context-sidecar');
      const current=endpoint(s);for(const id of pending)byEvent.set(id,current);pending=[];
      const d=direction as TranslationDirection|null,vector=registeredMovementVector(actual,d);
      assert(d===null||d.walkingHeadingRad===null&&d.walkingState==='unknown'&&d.angularErrorRad===null&&d.acquisitionFreshness==='unknown');
      const from=d?.from?byEvent.get(d.from.eventId)??null:null,to=d?.to?byEvent.get(d.to.eventId)??null:null;
      if(d?.state==='conditional'){
        assert(from&&to,'actual-helper-endpoints-have-current-source-sidecars');
        assert.equal(from.sourceClock,to.sourceClock);assert.equal(from.clockEpoch,to.clockEpoch);assert.equal(from.frameEpoch,to.frameEpoch);
        assert(BigInt(to.targetNs)>BigInt(from.targetNs));assert.equal(to.index,index);
        for(const x of [from,to])assert(x.consumedNs!==null&&BigInt(x.consumedNs)>BigInt(x.targetNs),'actual-later-IMU-not-camera-acquisition');
        assert.equal(d.intervalBasis,'receipt-only');
      }
      if(vector)assert(s.state==='conditional'&&s.candidate!==null&&snapshot.state==='estimated'&&snapshot.registrationProgress==='registered','display-needs-current-eligible-registered-source');
      records.push({index,arm,providerState:s.state,engineState:snapshot.state,engineReason:snapshot.reason,
        registered:snapshot.pageEstimate!==null,helperState:d?.state??'unknown',helperReason:d?.reason??'no-provider-event',displayed:vector!==null,
        displayVectorSha256:vector?opaque(vector):null,helperQualification:d?.qualification??'unknown',helperIntervalBasis:d?.intervalBasis??null,
        helperIntervalMs:d?.clockIntervalMs??null,displacementM:d?.displacementM??null,rawCurrent:current,rawFrom:from,rawTo:to,
        rawEndpointIntervalNs:from&&to?(BigInt(to.targetNs)-BigInt(from.targetNs)).toString():null,
        walkingHeadingRad:null,walkingState:'unknown',phoneYawUsed:false,angularErrorRad:null,covariance:null,bodyCarry:null,acquisitionFreshness:'unknown'});
    },
  };
  return {hooks,records,summary(){
    assert.equal(records.length,samples.length,'complete-carry-denominator');
    const displayed=records.filter(r=>r.displayed),count=(key:'engineState'|'helperState'|'helperReason')=>Object.fromEntries([...new Set(records.map(r=>r[key]))].map(k=>[k,records.filter(r=>r[key]===k).length]));
    let longest=0,streak=0;for(const r of records){streak=r.displayed?streak+1:0;longest=Math.max(longest,streak);}
    return {queries:records.length,displayedQueries:displayed.length,unknownOrWithdrawnQueries:records.length-displayed.length,
      firstDisplayed:displayed[0]?.index??null,lastDisplayed:displayed.at(-1)?.index??null,longestConsecutiveDisplayed:longest,
      engineStates:count('engineState'),helperStates:count('helperState'),helperReasons:count('helperReason'),orderedRecordSha256:opaque(records),
      arm,independentContext:context,shortProviderVersionDoesNotIdentifyRestart:arm==='mobile-short-version-compatible',conditionalDeviceTranslationOnly:true,walkingDirection:null,phoneYaw:null,bodyCarry:null,covariance:null,angularAccuracy:null,
      acquisitionFreshness:null,sourceToHostMapping:null,receiptSchedule:'unchanged-authored-replay-receipt-only',nativeQualified:false};
  }};
}

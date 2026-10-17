// MIT. Authored pixels and explicit policy controls; no public data, pose or fitted GT.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PartialVisualFeatureTracker, PARTIAL_FEATURE_POLICY } from './partial-tracker.js';
import { PartialFeatureObservationAdapter } from './partial-feature-observations.js';
import { VisualFeatureTracker } from './tracker.js';
import { ContinuousVisualFeatureTracker } from './continuous-tracker.js';
import { FeatureObservationAdapter } from './feature-observations.js';
import { solveTwoView } from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-vo-v2/initializer.mjs';
const width=512,height=256;
function pixels(dx,revealRight=true){
 const data=new Uint8Array(width*height);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const sx=x-dx,texture=((Math.floor(sx/5)*73856093^Math.floor(y/5)*19349663)>>>0)%220+15;
  const fade=Math.max(0,Math.min(1,(sx-32)/24,(192-sx)/24,(y-16)/24,(height-16-y)/24));
  data[y*width+x]=sx>=224&&revealRight?texture:80+Math.floor(texture*.3*fade);
 }
 return data;
}
function frame(n,revealRight=true){return{frameId:'authored-partial',epoch:'e',imageTransformId:'p',width,height,format:'gray8',stride:width,data:pixels(n*2,revealRight),nativeFrameId:null,callbackFrameId:'callback-'+n,callbackSequence:n,receiptClock:{id:'receipt',epoch:'e',unit:'ms',value:n*50+1},captureClock:null,presentationClock:null,mediaClock:null};}
function lowSupport(){
 const p=new PartialVisualFeatureTracker({futurePoolTarget:60}),c=new ContinuousVisualFeatureTracker(),a=new PartialFeatureObservationAdapter({streamId:'p'});
 const seed=p.accept(frame(0,false)),seed2=c.accept(frame(0,false));a.accept(seed);
 const carried=p.previous.points.filter(q=>q.x>=60&&q.x<=160&&q.y>=48&&q.y<=208).slice(0,27);
 assert.equal(carried.length,27);
 p.previous.points=carried.map(x=>({...x}));c.previous.points=carried.map(x=>({...x}));
 const first=p.accept(frame(1)),first2=c.accept(frame(1));const packet=a.accept(first);
 assert.equal(first.state,'tracked');assert.equal(first2.state,'tracked');assert.equal(packet.observations.length,27);
 assert.equal(p.previous.points.length,60);assert.deepEqual(p.previous.points,c.previous.points);
 return{p,c,a,packet,seed2};
}
function strip(result){const{policy,...rest}=result;return{...rest,protocol:'visual-feature-frontend-v1'};}
test('explicit new protocol and default no-replenishment preserve canonical high-retention outputs',()=>{
 const p=new PartialVisualFeatureTracker(),c=new VisualFeatureTracker();
 for(let n=0;n<4;n++){const a=p.accept(frame(n)),b=c.accept(frame(n));assert.deepEqual(strip(a),b);assert.equal(a.policy.futurePoolTarget,null);assert.deepEqual(p.previous?.points,c.previous?.points);}
 assert.equal(PARTIAL_FEATURE_POLICY.geometryMustIndependentlyQualifyEveryPose,true);
 assert.throws(()=>new PartialVisualFeatureTracker({futurePoolTarget:80}),TypeError);
 assert.throws(()=>new PartialVisualFeatureTracker({get futurePoolTarget(){assert.fail('getter');}}),TypeError);
});
test('authored occlusion keeps≥24 individual LK/FB tracks despite<.5 cohort and retains real IDs',()=>{
 const{p,c,a,packet}=lowSupport();const output=p.accept(frame(2,false)),canonical=c.accept(frame(2,false));
 assert.equal(canonical.state,'unknown');assert.equal(output.state,'partial');assert.ok(output.tracks.length>=24);assert.ok(output.quality.retainedRatio<.5);
 assert.equal(output.quality.retainedRatio,output.tracks.length/output.quality.previous);assert.deepEqual(output.quality,canonical.quality);
 assert.equal(output.policy.canonicalGateStateForCurrentCohort,'unknown');assert.equal(output.policy.canonicalGateReasonForCurrentCohort,'insufficient-consistent-tracks');
 assert.ok(output.tracks.every(t=>t.forwardBackwardErrorPx<=1&&t.to.x>=12&&t.to.x<width-12&&t.to.y>=12&&t.to.y<height-12));
 const next=a.accept(output),ids=new Set(packet.observations.map(o=>o.featureId));assert.equal(next.state,'partial-observed');
 assert.equal(next.observations.length,output.tracks.length);assert.ok(next.observations.every(o=>ids.has(o.featureId)&&o.lineage==='continued'));
 assert.equal(next.quality.retainedRatio,output.quality.retainedRatio);assert.equal(next.metricPose,null);assert.equal(next.walkingHeadingRad,null);
 assert.equal(new FeatureObservationAdapter({streamId:'legacy'}).accept(output).state,'unknown');
});
test('future replenishment emits no current added points and mints only after later actual flow',()=>{
 const{p,a,packet}=lowSupport();const raw=p.accept(frame(2,false)),current=a.accept(raw);
 assert.equal(current.observations.length,raw.tracks.length);assert.ok(p.lastReplenishment.added>=0);
 const old=new Set(current.observations.map(o=>o.featureId)),maximum=Math.max(...current.observations.map(o=>o.featureId),...packet.observations.map(o=>o.featureId));
 const later=a.accept(p.accept(frame(3,false)));
 for(const q of later.observations)if(!old.has(q.featureId))assert.ok(q.featureId>maximum&&q.lineage==='new');
 assert.equal(new Set(later.observations.map(o=>o.featureId)).size,later.observations.length);
});
test('blank, frozen, rollback, gap and unknown source clocks still clear tracking',()=>{
 const p=new PartialVisualFeatureTracker({futurePoolTarget:60});p.accept(frame(0));p.accept(frame(1));
 const repeated=frame(2);repeated.data=pixels(2);assert.equal(p.accept(repeated).reason,'repeated-pixels-capture-freshness-unknown');assert.equal(p.previous,null);
 const blank=frame(3);blank.data=new Uint8Array(width*height);assert.equal(p.accept(blank).state,'unknown');assert.equal(p.previous,null);
 p.accept(frame(4));p.accept(frame(5));assert.equal(p.accept(frame(4)).reason,'nonincreasing-source-clock');assert.equal(p.previous,null);
 p.accept(frame(6));assert.equal(p.accept(frame(20)).reason,'receipt-gap');assert.equal(p.previous,null);
 const unknown=frame(21);unknown.captureClock={id:'capture',epoch:'e',unit:'unknown',value:null};assert.equal(p.accept(unknown).reason,'unknown-source-clock-value');assert.equal(p.previous,null);
});
function partialInput(){const{p}=lowSupport();return p.accept(frame(2,false));}
test('adapter refuses policy camouflage and incorrect truthful ratio/classification',()=>{
 for(const mutate of [x=>{x.policy={...x.policy,canonicalGateStateForCurrentCohort:'tracked'};},x=>{x.quality.retainedRatio=.75;},x=>{x.state='tracked';},x=>{x.protocol='visual-feature-frontend-v1';}]){
  const input=partialInput();mutate(input);const out=new PartialFeatureObservationAdapter({streamId:'bad'}).accept(input);assert.equal(out.state,'unknown');assert.equal(out.observations.length,0);
 }
});
test('adapter refuses >1px errors, repeated endpoints and forged per-track quantities',()=>{
 for(const mutate of [x=>{x.tracks[0].forwardBackwardErrorPx=1.00001;},x=>{x.tracks[1].from={...x.tracks[0].from};},x=>{x.tracks[1].to={...x.tracks[0].to};},x=>{x.quality.forwardAccepted=x.quality.retained-1;},x=>{x.tracks[0].to.x=NaN;}]){
  const input=partialInput();mutate(input);const out=new PartialFeatureObservationAdapter({streamId:'bad'}).accept(input);assert.equal(out.state,'unknown');assert.equal(out.observations.length,0);
 }
});
test('policy accessors are refused without invoking them',()=>{
 const input=partialInput();input.policy={...input.policy};Object.defineProperty(input.policy,'id',{get(){assert.fail('getter');}});
 const out=new PartialFeatureObservationAdapter({streamId:'hostile'}).accept(input);assert.equal(out.reason,'invalid-individual-policy');assert.equal(out.observations.length,0);
});
test('read gaps, resets and source scope changes retire identities; IDs never resurrect',()=>{
 const{p,a,packet}=lowSupport();const max=Math.max(...packet.observations.map(q=>q.featureId));
 const raw=p.accept(frame(2,false));raw.readAttempt+=1;const gap=a.accept(raw);assert.ok(gap.continuityResetReasons.includes('input-read-gap'));
 assert.ok(gap.retiredFeatureIds.length>0);assert.ok(gap.observations.every(q=>q.featureId>max&&q.lineage==='new'));
 const high=Math.max(...gap.observations.map(q=>q.featureId));a.reset();p.reset();const n=p.accept(frame(3));n.readAttempt=raw.readAttempt+1;a.accept(n);
 const next=p.accept(frame(4));next.readAttempt=n.readAttempt+1;const fresh=a.accept(next);assert.ok(fresh.observations.every(q=>q.featureId>high));
});
test('small repeated checker texture never becomes a pose or inferred heading',()=>{
 const p=new PartialVisualFeatureTracker();const f=frame(0);f.data=Uint8Array.from({length:width*height},(_,i)=>((Math.floor(i/width/8)+Math.floor(i%width/8))%2)*255);
 const first=p.accept(f),repeat={...f,receiptClock:{...f.receiptClock,value:51},callbackSequence:1};const out=p.accept(repeat);
 assert.equal(out.state,'unknown');assert.equal(out.metricPose,null);assert.equal(out.walkingHeadingRad,null);assert.equal(out.walkingState,'unknown');
 assert.ok(['insufficient-seed-features','repeated-pixels-capture-freshness-unknown'].includes(out.reason));assert.equal(first.metricPose,null);
});
test('unrelated authored noise candidates fail unchanged independent geometry',(t)=>{
 const p=new PartialVisualFeatureTracker();p.accept(frame(0));const f=frame(1);let seed=123456789;f.data=Uint8Array.from({length:width*height},()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return seed>>>24;});
 const out=p.accept(f);assert.equal(out.state,'partial');assert.ok(out.tracks.length>=8);
 const pairs=out.tracks.map((q,i)=>({id:i,a:[q.from.x,q.from.y],b:[q.to.x,q.to.y]}));
 const geometry=solveTwoView(pairs,{width,height,K:[256,0,255.5,0,256,127.5,0,0,1]},2);
 assert.equal(geometry.accepted,false);assert.equal(out.metricPose,null);
 t.diagnostic(JSON.stringify({adverseCase:'unrelated-authored-noise',state:out.state,quality:out.quality,geometryAccepted:geometry.accepted,geometryReason:geometry.reason,geometryChecks:geometry.checks}));
});
test('canonical sources are unchanged and partial files explicitly use new names',()=>{
 const source=readFileSync(new URL('./partial-tracker.js',import.meta.url),'utf8');assert.ok(source.includes("protocol: 'visual-feature-individual-frontend-v1'"));
 assert.ok(source.includes("if (tracks.length < c.minTracks) return fail('insufficient-consistent-tracks');"));
 const original=readFileSync(new URL('./tracker.js',import.meta.url),'utf8');assert.ok(original.includes("if (tracks.length < c.minTracks || output.quality.retainedRatio < c.minTrackRatio) return fail('insufficient-consistent-tracks');"));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG, scene } from '../ordinal-monocular-vo/fixtures.mjs';
import { LIVE_PIXEL_TRANSFORM } from '../ordinal-monocular-live-session/feature-port.mjs';
import { createOwnedLivePlanSession } from './live-session.mjs';
const I=[1,0,0,0,1,0,0,0,1], R=scene().R;
const path=[[0,0,0],[0,0,0],[.7,.04,.03],[.4,.04,.03],[.1,.24,.03],[-.2,.04,.03],[-.3,.1,.03]];
function fixture(sink) {
 const owner={ownerId:'authored-account',walkthroughId:'authored-walk',navigationNonce:'authored-navigation',
  requestId:'authored-request',webSessionId:'authored-web',ownerEpoch:'authored-owner'};
 const source={epoch:'authored-producer',imageFrameId:'authored-producer:gl-output-pixel-frame',
  pixelTransformId:LIVE_PIXEL_TRANSFORM,processingImplementationSha256:'a'.repeat(64)};
 const model={...CONFIG.model,id:'authored160',width:160,height:120,K:[100,0,80,0,102.5,60,0,0,1]};
 const events=[], session=createOwnedLivePlanSession({owner,source,model,onEvent:sink??(event=>{events.push(event);})});
 return {owner,source,model,events,session};
}
function read(f,i) {
 const features=[];
 if(i>0) for(let row=0;row<6;row++)for(let col=0;col<10;col++){
  const X=[(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32];
  const rotation=i===1?I:R,t=path[i],q=[0,1,2].map(j=>rotation.slice(j*3,j*3+3).reduce((s,x,k)=>s+x*X[k],t[j]));
  features.push({id:row*10+col,point:[100*q[0]/q[2]+80,102.5*q[1]/q[2]+60]});
 }
 return {protocol:'walkthu-go-local-feature-read/v1',epoch:f.source.epoch,imageFrameId:f.source.imageFrameId,pixelTransformId:f.source.pixelTransformId,
  readOrdinal:i,width:160,height:120,state:i===0?'seeded':'observed',
  receiptClock:{id:'expo-js-performance',epoch:f.source.epoch,unit:'ms',semantics:'receipt-only',beforeMs:i,afterMs:i+.01,acquisitionQualified:false},
  captureTimestamp:null,nativeFrameId:null,features};
}
function deliver(f,i) {
 const r=read(f,i);
 assert.equal(f.session.deliver(r,f.owner),undefined);
 return f.events.at(-1);
}
const page=i=>({documentId:'authored-plan',assetId:'authored-version',pageIndex:0,width:1000,height:1000,
 xPct:.5-path[i][0]*.1,yPct:.5-path[i][1]*.1});
function started() {
 const f=fixture();f.session.setPhysicalLevel('user-confirmed-L1',f.owner);
 for(let i=0;i<3;i++)deliver(f,i);
 return f;
}
test('one real live feature stream drives one map and current fixes into a future plan point',()=>{
 const f=started();
 for(let i=3;i<=5;i++){
  const event=deliver(f,i);assert.equal(event.kind,'camera-gauge');assert.equal(event.conditionalPlan,null);
  const fixed=f.session.confirmHere({confirmation:event.confirmation,fixEventId:`authored-${i}`,page:page(i)},f.owner);
  assert.equal(fixed.anchorCount,i-2);assert.equal(fixed.fixedSource.readOrdinal,i);
  assert.equal(fixed.fixedSource.receipt.afterMs,i+.01);
  assert.equal(fixed.registrationStatus,i===5?'conditional-registration':'unknown',fixed.reason);
 }
 const future=deliver(f,6);
 assert.equal(future.conditionalPlan.status,'conditional-projection',future.conditionalPlan.reason);
 assert.ok(Math.abs(future.conditionalPlan.point.xPct-page(6).xPct)<1e-6);
 assert.ok(Math.abs(future.conditionalPlan.point.yPct-page(6).yPct)<1e-6);
 assert.equal(future.metricScale,null);assert.equal(future.physicalUp,null);assert.equal(future.walkingHeadingRad,null);
 assert.equal(f.session.snapshot().conditionalPlan,null);assert.equal(f.session.snapshot().confirmation,null);
});
test('a command from a replacement or mutated owner withdraws instead of rebinding',()=>{
 for(const mutate of [false,true]){
  const f=started(), e=deliver(f,3);let current={...f.owner};
  if(mutate){f.owner.navigationNonce='changed';current=f.owner;}
  const result=f.session.confirmHere({confirmation:e.confirmation,fixEventId:'foreign',page:page(3)},current);
  assert.equal(result.actionStatus,'unknown');assert.equal(f.session.snapshot().closed,true);
  assert.equal(f.events.at(-1).kind,'withdrawn');assert.equal(f.events.at(-1).cameraGauge,null);
 }
});
test('foreign tickets fail without changing the current owner or anchor count',()=>{
 const a=started(), b=started();deliver(a,3);const other=deliver(b,3);
 assert.equal(a.session.confirmHere({confirmation:other.confirmation,fixEventId:'foreign',page:page(3)},a.owner).actionStatus,'unknown');
 assert.equal(a.session.snapshot().closed,false);assert.equal(a.session.snapshot().planState.anchorCount,0);
});
test('loss withdraws once and cannot emit an old gauge or revive with later good features',()=>{
 const f=started(), e=deliver(f,3);f.session.confirmHere({confirmation:e.confirmation,fixEventId:'one',page:page(3)},f.owner);
 const empty=read(f,4);empty.state='unknown';empty.features=[];
 f.session.deliver(empty,f.owner);assert.equal(f.events.at(-1).kind,'withdrawn');
 assert.equal(f.events.at(-1).planState.anchorCount,0);const count=f.events.length;
 deliver(f,5);f.session.close();assert.equal(f.events.length,count);
 assert.equal(f.session.snapshot().cameraGauge,null);assert.equal(f.session.snapshot().planState,null);
});
test('throwing and async consumers retire without unhandled pose authority',()=>{
 for(const sink of [()=>{throw Object.create(null);},()=>Promise.reject('authored-consumer-failure')]){
  const f=fixture(sink);deliver(f,0);
  assert.equal(f.session.snapshot().closed,true);assert.equal(f.session.snapshot().cameraGauge,null);
 }
});
test('reentrant delivery from an event consumer closes before another input is consumed',()=>{
 let f;const events=[];
 f=fixture(event=>{events.push(event);if(event.kind!=='withdrawn')f.session.deliver({},f.owner);});
 deliver(f,0);assert.equal(f.session.snapshot().closed,true);
 assert.deepEqual(events.map(e=>e.kind),['status','withdrawn']);
 assert.equal(events.at(-1).currentSource,null);
});
test('explicit physical-level change clears only plan anchors while the same camera stream continues',()=>{
 const f=started(), e=deliver(f,3);
 f.session.confirmHere({confirmation:e.confirmation,fixEventId:'one',page:page(3)},f.owner);
 const next=f.session.setPhysicalLevel('user-confirmed-L2',f.owner);assert.equal(next.anchorCount,0);
 const continued=deliver(f,4);assert.equal(continued.kind,'camera-gauge');
 assert.equal(continued.planState.level.id,'user-confirmed-L2');assert.equal(continued.conditionalPlan,null);
});
test('owner mutation while parsing a fix cannot capture or preserve an anchor',()=>{
 const f=started(), event=deliver(f,3);
 const changed=new Proxy(page(3),{ownKeys(target){f.owner.navigationNonce='changed-during-fix';return Reflect.ownKeys(target);}});
 const result=f.session.confirmHere({confirmation:event.confirmation,fixEventId:'during',page:changed},f.owner);
 assert.equal(result.actionStatus,'unknown');assert.equal(f.session.snapshot().closed,true);
 assert.equal(f.events.at(-1).kind,'withdrawn');assert.equal(f.events.at(-1).planState.anchorCount,0);
});
test('owner mutation during source parsing cannot publish another camera gauge',()=>{
 const f=started();deliver(f,3);
 const raw=new Proxy(read(f,4),{ownKeys(target){f.owner.navigationNonce='changed-during-source';return Reflect.ownKeys(target);}});
 f.session.deliver(raw,f.owner);
 assert.equal(f.session.snapshot().closed,true);
 assert.equal(f.events.at(-1).kind,'withdrawn');assert.equal(f.events.at(-1).cameraGauge,null);
});
test('an event consumer replacing its owner triggers immediate withdrawal',()=>{
 let f;const events=[];
 f=fixture(event=>{events.push(event);if(event.kind==='camera-gauge')f.owner.navigationNonce='changed-in-consumer';});
 for(let i=0;i<4;i++)deliver(f,i);
 assert.equal(f.session.snapshot().closed,true);
 assert.deepEqual(events.slice(-2).map(e=>e.kind),['camera-gauge','withdrawn']);
 assert.equal(events.at(-1).currentSource,null);
});

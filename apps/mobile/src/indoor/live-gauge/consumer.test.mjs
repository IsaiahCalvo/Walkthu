import test from 'node:test';
import assert from 'node:assert/strict';
import pipelineModule from '../../../../../experiments/iphone-motion-check/camera-observations/pipeline.js';
import { CONFIG, scene } from '../../../../../experiments/ordinal-monocular-vo/fixtures.mjs';
import { createLiveGaugeConsumer } from './consumer.mjs';

const I=[1,0,0,0,1,0,0,0,1];
function fixture(overrides={}) {
  const owner={ownerId:'authored-user',walkthroughId:'authored-walk',navigationNonce:'authored-nav',
    requestId:'authored-request',webSessionId:'authored-web',ownerEpoch:'authored-app-owner'};
  let current=owner, getterCalls=0;
  const events=[], model={...CONFIG.model,id:'explicit-authored-live-K',width:160,height:120,K:[100,0,80,0,102.5,60,0,0,1]};
  const options={enabled:true,owner,getCurrentOwner(){getterCalls++;return current;},model,
    onChange:event=>{events.push(event);},...overrides};
  const consumer=createLiveGaugeConsumer(options);
  const pipeline=pipelineModule.createCameraObservationPipeline({gl:{},sessionKey:'authored-scope',Tracker:class{reset(){}},
    localProcessingDeclaration:{protocol:'walkthu-go-declared-processing-source/v1',processingImplementationSha256:'a'.repeat(64)}});
  return {owner,events,model,options,consumer,pipeline,replaceOwner(next){current=next;},getterCalls:()=>getterCalls};
}
function project(R,t) {
  const values=[];
  for(let row=0;row<6;row++)for(let col=0;col<10;col++) {
    const X=[(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32];
    const q=[0,1,2].map(i=>R.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*X[k],t[i]));
    values.push({id:row*10+col,point:[100*q[0]/q[2]+80,102.5*q[1]/q[2]+60]});
  }
  return values;
}
function read(f,ordinal,features=[]) {
  const s=f.pipeline.localFeatureSource;
  return {protocol:'walkthu-go-local-feature-read/v1',epoch:s.epoch,readOrdinal:ordinal,
    imageFrameId:s.imageFrameId,pixelTransformId:s.pixelTransformId,width:160,height:120,
    state:features.length?'observed':ordinal===0?'seeded':'unknown',
    receiptClock:{id:'expo-js-performance',epoch:s.epoch,unit:'ms',semantics:'receipt-only',
      beforeMs:ordinal,afterMs:ordinal+.01,acquisitionQualified:false},
    captureTimestamp:null,nativeFrameId:null,features};
}
function walk(f) {
  f.consumer.onLocalFeatures(read(f,0));
  f.consumer.onLocalFeatures(read(f,1,project(I,[0,0,0])));
  f.consumer.onLocalFeatures(read(f,2,project(scene().R,[.7,.04,.03])));
  f.consumer.onLocalFeatures(read(f,3,project(scene().R,[.4,.04,.03])));
}
const page={documentId:'authored-doc',assetId:'authored-revision',pageIndex:0,width:1000,height:800,xPct:.2,yPct:.3};

test('consumer construction is inert and explicit opt-out never touches the camera boundary',()=>{
  const f=fixture({enabled:false});assert.equal(f.getterCalls(),0);assert.equal(f.events.length,0);
  const hostile=new Proxy({}, {getOwnPropertyDescriptor(){throw Error('must-not-read');}});
  assert.doesNotThrow(()=>f.consumer.attachPipeline(hostile));f.consumer.onLocalFeatures({});
  assert.equal(f.events.length,0);assert.equal(f.getterCalls(),0);assert.equal(f.consumer.snapshot().state,'off');
});
test('actual producer scope is bound before reads and real internal PnP emits separate gauge',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);walk(f);
  const gauge=f.events.findLast(e=>e.kind==='camera-gauge');assert.ok(gauge);
  assert.equal(gauge.currentSource.epoch,f.pipeline.localFeatureSource.epoch);
  assert.equal(gauge.currentSource.readOrdinal,3);assert.equal(gauge.cameraGauge.effectiveReadOrdinal,3);
  assert.equal(gauge.cameraGauge.scale,'unit-baseline-gauge-not-metres');assert.equal(gauge.canConfirmCurrent,false);
  for(const key of ['positionM','metricScale','physicalUp','physicalFloorId','walkingHeadingRad','captureClock'])assert.equal(gauge[key],null);
  assert.equal(gauge.calibrationQualified,false);assert.equal(gauge.conditionalPlan,null);
  assert.equal('confirmation' in gauge,false);assert.equal('xM' in gauge,false);
});
test('missing processing declaration is unavailable while the producer remains owned by its caller',()=>{
  const f=fixture();const p=pipelineModule.createCameraObservationPipeline({gl:{},sessionKey:'no-source-declaration',Tracker:class{reset(){}}});
  let disposed=0;p.dispose=()=>{disposed++;};f.consumer.attachPipeline(p);
  assert.equal(f.consumer.snapshot().state,'unavailable');assert.equal(f.consumer.snapshot().reason,'explicit-processing-source-unknown');
  assert.equal(disposed,0);f.consumer.close();assert.equal(disposed,0);
});
test('a first feature packet cannot infer or install missing producer source scope',()=>{
  const f=fixture();f.consumer.onLocalFeatures(read(f,0));f.consumer.attachPipeline(f.pipeline);
  assert.equal(f.consumer.snapshot().closed,true);assert.equal(f.events.length,1);
  assert.equal(f.events[0].reason,'feature-read-before-source-handoff');assert.equal(f.events[0].cameraGauge,null);
});
test('a replacement pipeline requires a fresh owner and cannot reuse this map',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);
  const another=fixture();f.consumer.attachPipeline(another.pipeline);walk(f);
  assert.equal(f.consumer.snapshot().closed,true);assert.equal(f.events.at(-1).kind,'withdrawn');
  assert.equal(f.events.filter(e=>e.kind==='camera-gauge').length,0);
});
test('event-time owner replacement withdraws before any stale feature can authorize a pose',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);f.replaceOwner({...f.owner});
  f.consumer.onLocalFeatures(read(f,0));assert.equal(f.events.at(-1).kind,'withdrawn');assert.equal(f.consumer.snapshot().closed,true);
});
test('owner mutation during raw parsing causes withdrawal and cannot enter a future callback',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);let changed=false;
  const p=new Proxy(read(f,0),{ownKeys(target){if(!changed){changed=true;f.owner.navigationNonce='replaced';}return Reflect.ownKeys(target);}});
  f.consumer.onLocalFeatures(p);assert.equal(changed,true);assert.equal(f.events.length,2);
  assert.equal(f.events.at(-1).kind,'withdrawn');assert.equal(f.events.at(-1).currentSource,null);
});
test('an initial location tap is refused rather than attached to a later actual pose',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);f.consumer.setPhysicalLevel('explicit-level');
  f.consumer.confirmHere({fixEventId:'before-any-pose',page});
  assert.equal(f.events.at(-1).actionResult.actionReason,'no-current-camera-confirmation');
  walk(f);const e=f.events.at(-1);assert.equal(e.kind,'camera-gauge');assert.equal(e.anchorCount,0);assert.equal(e.canConfirmCurrent,true);
});
test('only the latest real PnP opportunity can capture a fix once and its opaque ticket stays private',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);f.consumer.setPhysicalLevel('explicit-level');walk(f);
  assert.equal(f.events.at(-1).canConfirmCurrent,true);f.consumer.confirmHere({fixEventId:'current-fix',page});
  assert.equal(f.events.at(-1).actionResult.actionStatus,'fix-captured');assert.equal(f.events.at(-1).anchorCount,1);
  assert.equal(f.events.at(-1).currentSource,null);assert.equal(f.events.at(-1).cameraGauge,null);
  f.consumer.confirmHere({fixEventId:'duplicate-opportunity',page});
  assert.equal(f.events.at(-1).actionResult.actionReason,'no-current-camera-confirmation');
});
test('a new read clears confirmation before descriptor parsing or unknown/lost processing',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);f.consumer.setPhysicalLevel('explicit-level');walk(f);
  let called=false;const p=new Proxy(read(f,4),{ownKeys(target){if(!called){called=true;f.consumer.confirmHere({fixEventId:'during-next-read',page});}return Reflect.ownKeys(target);}});
  f.consumer.onLocalFeatures(p);assert.equal(called,true);assert.equal(f.consumer.snapshot().closed,true);
  assert.equal(f.events.filter(e=>e.actionResult?.actionStatus==='fix-captured').length,0);
});
test('physical-level selection is explicit and changing it does not reuse the previous pose',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);f.consumer.setPhysicalLevel('level-one');walk(f);
  f.consumer.setPhysicalLevel('level-two');f.consumer.confirmHere({fixEventId:'old-level-pose',page});
  assert.equal(f.events.at(-1).actionResult.actionReason,'no-current-camera-confirmation');
  assert.equal(f.consumer.snapshot().cameraGauge,null);assert.equal(f.events.at(-2).chosenPhysicalLevel.id,'level-two');
});
test('owner mutation during a genuine gauge UI callback withdraws immediately without a later pose',()=>{
  const f=fixture();
  const events=[];let consumer;
  consumer=createLiveGaugeConsumer({...f.options,onChange:e=>{events.push(e);if(e.kind==='camera-gauge')f.owner.navigationNonce='replaced-in-UI';}});
  const g={...f,consumer};consumer.attachPipeline(f.pipeline);walk(g);
  assert.equal(events.at(-2).kind,'camera-gauge');assert.equal(events.at(-1).kind,'withdrawn');
  assert.equal(consumer.snapshot().closed,true);assert.equal(consumer.snapshot().cameraGauge,null);
});
test('close retires only this consumer and never disposes its producer or a replacement',()=>{
  const f=fixture();let disposed=0;f.pipeline.dispose=()=>{disposed++;};f.consumer.attachPipeline(f.pipeline);walk(f);
  f.consumer.close();f.consumer.close();f.consumer.onLocalFeatures(read(f,4));
  assert.equal(disposed,0);assert.equal(f.events.filter(e=>e.kind==='withdrawn').length,1);
  assert.equal(f.consumer.snapshot().cameraGauge,null);assert.equal(f.consumer.snapshot().canConfirmCurrent,false);
});
test('throwing and async UI consumers fail closed without adding an observation queue',()=>{
  for(const callback of [()=>{throw Error('authored-UI');},()=>Promise.resolve()]) {
    const f=fixture({onChange:callback});assert.doesNotThrow(()=>f.consumer.attachPipeline(f.pipeline));
    assert.equal(f.consumer.snapshot().closed,true);
  }
});
test('no external seed pose registration or authority flags can be injected',()=>{
  const f=fixture();for(const key of ['seed','pose','tracker','verified','registration'])
    assert.throws(()=>createLiveGaugeConsumer({...f.options,[key]:{}}));
  const bad=fixture({model:null});bad.consumer.attachPipeline(bad.pipeline);assert.equal(bad.consumer.snapshot().closed,true);
  assert.equal(bad.events.at(-1).cameraGauge,null);assert.equal(bad.consumer.snapshot().state,'unavailable');
  assert.equal(bad.consumer.snapshot().reason,'explicit-camera-model-invalid-or-unknown');
});

test('pipeline descriptor inspection cannot replace the owner between its guard and publication',()=>{
  const f=fixture();let inspected=0;
  const pipeline=new Proxy(f.pipeline,{getOwnPropertyDescriptor(target,key){
    if(key==='localFeatureSource' && ++inspected===2)f.replaceOwner({...f.owner});
    return Reflect.getOwnPropertyDescriptor(target,key);
  }});
  assert.equal(f.consumer.attachPipeline(pipeline),undefined);
  assert.equal(f.consumer.snapshot().closed,true);
  assert.deepEqual(f.events.map(e=>e.kind),['withdrawn']);
});
test('three actual consumer fixes register only future poses and reset clears both anchors and opportunity',()=>{
  const f=fixture();assert.equal(f.consumer.attachPipeline(f.pipeline),undefined);
  f.consumer.setPhysicalLevel('explicit-physical-level');walk(f);
  const positions=[[.4,.04,.03],[.1,.24,.03],[-.2,.04,.03],[-.3,.1,.03]];
  // Equal pixel scale on a rectangular page requires unequal percentage slopes.
  const point=t=>({...page,xPct:.5-t[0]*100/page.width,yPct:.5-t[1]*100/page.height});
  for(let i=3;i<=5;i++) {
    if(i>3)assert.equal(f.consumer.onLocalFeatures(read(f,i,project(scene().R,positions[i-3]))),undefined);
    assert.equal(f.events.at(-1).conditionalPlan,null);
    f.consumer.confirmHere({fixEventId:`actual-consumer-${i}`,page:point(positions[i-3])});
    assert.equal(f.events.at(-1).anchorCount,i-2);
    assert.equal(f.events.at(-1).registrationStatus,i===5?'conditional-registration':'unknown');
    assert.equal(f.events.at(-1).canConfirmCurrent,false);
  }
  f.consumer.onLocalFeatures(read(f,6,project(scene().R,positions[3])));
  const e=f.events.at(-1);assert.equal(e.kind,'camera-gauge');
  assert.equal(e.conditionalPlan.status,'conditional-projection');
  assert.ok(Math.abs(e.conditionalPlan.point.xPct-point(positions[3]).xPct)<1e-6);
  assert.ok(Math.abs(e.conditionalPlan.point.yPct-point(positions[3]).yPct)<1e-6);
  assert.equal(e.metricScale,null);assert.equal(e.walkingHeadingRad,null);
  f.consumer.resetRegistration();assert.equal(f.consumer.snapshot().anchorCount,0);
  assert.equal(f.consumer.snapshot().registrationStatus,'unknown');
  f.consumer.confirmHere({fixEventId:'after-reset-before-new-pose',page});
  assert.equal(f.events.at(-1).actionResult.actionReason,'no-current-camera-confirmation');
});
test('failed tracking withdraws once, clears current fixes and cannot revive on good features',()=>{
  const f=fixture();f.consumer.attachPipeline(f.pipeline);f.consumer.setPhysicalLevel('explicit-level');walk(f);
  f.consumer.confirmHere({fixEventId:'before-loss',page});assert.equal(f.events.at(-1).anchorCount,1);
  f.consumer.onLocalFeatures(read(f,4));assert.equal(f.consumer.snapshot().closed,true);
  assert.equal(f.events.at(-1).kind,'withdrawn');assert.equal(f.events.at(-1).anchorCount,0);
  const count=f.events.length;f.consumer.onLocalFeatures(read(f,5,project(scene().R,[.1,.1,.1])));
  f.consumer.confirmHere({fixEventId:'after-loss',page});assert.equal(f.events.length,count);
});
test('a reentrant UI action withdraws before it can consume its just-issued confirmation',()=>{
  const f=fixture();const events=[];let consumer;
  consumer=createLiveGaugeConsumer({...f.options,onChange:e=>{
    events.push(e);if(e.kind==='camera-gauge')consumer.confirmHere({fixEventId:'reentrant',page});
  }});
  const g={...f,consumer};consumer.attachPipeline(f.pipeline);consumer.setPhysicalLevel('explicit-level');walk(g);
  assert.equal(events.at(-1).kind,'withdrawn');assert.equal(consumer.snapshot().closed,true);
  assert.equal(events.filter(e=>e.actionResult?.actionStatus==='fix-captured').length,0);
});
test('a same-identity owner mutation in its lookup cannot authorize a current UI event',()=>{
  let f,lookups=0,mutated=false;const publications=[];
  f=fixture({getCurrentOwner(){
    // The old publication guard's trailing ninth lookup was never copied again.
    if(++lookups===9){mutated=true;f.owner.navigationNonce='mutated-during-owner-lookup';}
    return f.owner;
  },onChange:event=>{publications.push({event,currentNonce:f.owner.navigationNonce});}});
  f.consumer.attachPipeline(f.pipeline);assert.equal(mutated,true);
  // A status before the mutation is legitimate; authority after it is not.
  assert.deepEqual(publications.filter(p=>p.event.kind!=='withdrawn').map(p=>p.currentNonce),
    publications.filter(p=>p.event.kind!=='withdrawn').map(()=>'authored-nav'));
  assert.equal(f.consumer.snapshot().closed,true);
  assert.equal(publications.at(-1).event.kind,'withdrawn');
});

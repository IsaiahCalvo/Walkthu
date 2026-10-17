import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG, scene } from '../ordinal-monocular-vo/fixtures.mjs';
import { createLiveFeatureFramePort, LIVE_PIXEL_TRANSFORM } from './feature-port.mjs';
import { createOrdinalMonocularLiveSession } from './session.mjs';

const I = [1,0,0,0,1,0,0,0,1];
function fixture(onEvent) {
  const owner = { ownerId: 'authored-account', walkthroughId: 'authored-walk', navigationNonce: 'authored-navigation',
    requestId: 'authored-viewer-request', webSessionId: 'authored-web-session', ownerEpoch: 'authored-local-owner' };
  const source = { epoch: 'authored-live-read-epoch', imageFrameId: 'authored-live-read-epoch:gl-output-pixel-frame',
    pixelTransformId: LIVE_PIXEL_TRANSFORM, processingImplementationSha256: 'a'.repeat(64) };
  const model = { ...CONFIG.model, id: 'authored160-declared-K', width: 160, height: 120,
    K: [100,0,80,0,102.5,60,0,0,1] };
  const events = [], options = { owner, source, model, onEvent: onEvent ?? (e => { events.push(e); }) };
  return { owner, source, model, events, options };
}
function read(f, ordinal, features = [], state = features.length ? 'observed' : 'unknown') {
  return { protocol: 'walkthu-go-local-feature-read/v1', epoch: f.source.epoch, readOrdinal: ordinal,
    imageFrameId: f.source.imageFrameId, pixelTransformId: f.source.pixelTransformId,
    width: 160, height: 120, state, receiptClock: { id: 'expo-js-performance', epoch: f.source.epoch,
      unit: 'ms', semantics: 'receipt-only', beforeMs: ordinal, afterMs: ordinal + .01, acquisitionQualified: false },
    captureTimestamp: null, nativeFrameId: null, features: features.map(p => ({ id: p.id, point: [...p.point] })) };
}
function projected(R, t) {
  const points = [];
  for (let row = 0; row < 6; row++) for (let col = 0; col < 10; col++) {
    const X = [(col-4.5)*.45, (row-2.5)*.45, 4+((col*7+row*3)%11)*.32];
    const q = [0,1,2].map(i => R.slice(i*3,i*3+3).reduce((s,x,k) => s+x*X[k], t[i]));
    points.push({ id: row*10+col, point: [100*q[0]/q[2]+80, 102.5*q[1]/q[2]+60] });
  }
  return points;
}
function positive(f, session) {
  session.deliver(read(f, 0, [], 'seeded'), f.owner);
  session.deliver(read(f, 1, projected(I,[0,0,0])), f.owner);
  session.deliver(read(f, 2, projected(scene().R,[.7,.04,.03])), f.owner);
  session.deliver(read(f, 3, projected(scene().R,[.4,.04,.03])), f.owner);
}

test('actual internal bootstrap then later PnP emits only current arbitrary camera gauge', () => {
  const f = fixture(), session = createOrdinalMonocularLiveSession(f.options);
  positive(f, session);
  assert.deepEqual(f.events.map(e => e.kind), ['status','status','status','camera-gauge']);
  const e = f.events[3]; assert.equal(e.currentSource.readOrdinal, 3);
  assert.equal(e.currentSource.requestSequence, 4); assert.equal(e.cameraGauge.effectiveReadOrdinal, 3);
  assert.equal(e.world.anchorReadOrdinal, 1); assert.equal(e.world.seedReadOrdinal, 2);
  assert.equal(e.world.modelKey, e.currentSource.modelKey);
  assert.equal(e.modelAuthority, 'explicit-developer-intrinsics-not-measured');
  for (const key of ['metricScale','positionM','physicalUp','physicalFloorId','walkingHeadingRad','acquisitionClock']) assert.equal(e[key], null);
  assert.equal('pose' in e, false); assert.equal('xM' in e.cameraGauge, false);
  assert.equal(session.snapshot().cameraGauge, null); assert.equal(session.snapshot().currentSource, null);
});
test('conversion preserves genuine ID zero, original ordinal and receipt values', () => {
  const f = fixture(), frames = [];
  const port = createLiveFeatureFramePort({ owner: f.owner, source: f.source, model: f.model,
    onFrame: e => { frames.push(e); }, onRetired: () => {} });
  port.deliver(read(f, 0, [{ id: 0, point: [22,33] }]), f.owner);
  assert.equal(frames.length, 1); assert.equal(frames[0].features[0].id, 0);
  assert.equal(frames[0].receipt.afterMs, .01); assert.equal(frames[0].captureClock, null);
  assert.equal(frames[0].sourceCameraOrdinal, null); assert.equal(frames[0].rawCaptureTimestampNs, null);
  assert.ok(Object.isFrozen(frames[0].features[0].point));
  assert.equal(Object.isFrozen(f.model), false);
});
test('long unknown prefix retains ordinals without a pretend frame rate', () => {
  const f = fixture(), session = createOrdinalMonocularLiveSession(f.options);
  for (let i=0;i<25;i++) session.deliver(read(f,i),f.owner);
  assert.equal(f.events.length,25); assert.equal(f.events[24].currentSource.readOrdinal,24);
  assert.equal(f.events[24].state,'waiting'); assert.equal(f.events[24].cameraGauge,null);
  assert.equal(f.events[24].world,null); assert.equal(session.snapshot().closed,false);
});
test('a replacement owner with identical fields is foreign and withdraws once', () => {
  const f = fixture(), session = createOrdinalMonocularLiveSession(f.options);
  session.deliver(read(f,0),{...f.owner}); session.deliver(read(f,0),f.owner); session.close();
  assert.equal(f.events.length,1); assert.equal(f.events[0].kind,'withdrawn');
  assert.match(f.events[0].reason,/owner-replaced/); assert.equal(session.snapshot().consumed,null);
});
test('mutation of a captured owner retires rather than rebinding the session', () => {
  const f = fixture(), session = createOrdinalMonocularLiveSession(f.options);
  f.owner.requestId='replacement'; session.deliver(read(f,0),f.owner);
  assert.equal(session.snapshot().closed,true); assert.match(f.events[0].reason,/owner-replaced-or-mutated/);
});
test('missing or duplicate complete read attempts permanently retire the live session', () => {
  for(const next of [0,2]) {
    const f=fixture(), session=createOrdinalMonocularLiveSession(f.options);
    session.deliver(read(f,0),f.owner); session.deliver(read(f,next),f.owner); session.deliver(read(f,1),f.owner);
    assert.equal(session.snapshot().closed,true); assert.equal(f.events.length,2);
    assert.match(f.events[1].reason,/complete-read-order/);
  }
});
test('source pixel model and acquisition mismatches fail before tracker submission', () => {
  const mutations = [r=>{r.epoch='foreign';},r=>{r.imageFrameId='foreign';},r=>{r.pixelTransformId='foreign';},
    r=>{r.width=320;},r=>{r.captureTimestamp=0;},r=>{r.nativeFrameId='invented';},
    r=>{r.receiptClock.acquisitionQualified=true;},r=>{r.receiptClock.epoch='foreign';}];
  for(const mutate of mutations) {
    const f=fixture(), session=createOrdinalMonocularLiveSession(f.options), r=read(f,0); mutate(r);
    session.deliver(r,f.owner); assert.equal(session.snapshot().closed,true);
    assert.equal(f.events[0].kind,'withdrawn'); assert.equal(f.events[0].currentSource,null);
  }
});
test('seeded and unknown reads cannot smuggle nonempty observations', () => {
  for(const state of ['seeded','unknown']) {
    const f=fixture(), session=createOrdinalMonocularLiveSession(f.options);
    session.deliver(read(f,0,[{id:0,point:[20,20]}],state),f.owner);
    assert.match(session.snapshot().reason,/state-feature-conflict/);
  }
});
test('empty read retires IDs and their later resurrection cannot restart authority', () => {
  const f=fixture(), session=createOrdinalMonocularLiveSession(f.options);
  session.deliver(read(f,0,[{id:0,point:[20,20]}]),f.owner);
  session.deliver(read(f,1),f.owner); session.deliver(read(f,2,[{id:0,point:[21,20]}]),f.owner);
  assert.equal(session.snapshot().closed,true); assert.match(session.snapshot().reason,/lineage/);
});
test('actual lost map withdraws and refuses a later good frame', () => {
  const f=fixture(), session=createOrdinalMonocularLiveSession(f.options); positive(f,session);
  session.deliver(read(f,4),f.owner); session.deliver(read(f,5,projected(I,[0,0,0])),f.owner);
  assert.equal(session.snapshot().closed,true); assert.equal(f.events.length,5);
  assert.equal(f.events[4].kind,'withdrawn'); assert.match(f.events[4].reason,/tracker:lost/);
});
test('close and snapshots cannot repeat a current camera gauge', () => {
  const f=fixture(), session=createOrdinalMonocularLiveSession(f.options); positive(f,session);
  session.close();session.close();session.deliver(read(f,4),f.owner);
  assert.equal(f.events.length,5);assert.equal(f.events[4].kind,'withdrawn');
  assert.equal(session.snapshot().cameraGauge,null);assert.equal(session.snapshot().consumed,null);
});
test('event sink reentry cannot commit a subsequent frame or repeat withdrawal', () => {
  let session; const f=fixture(e=>{ if(e.kind!=='withdrawn') session.deliver(read(f,1),f.owner); });
  session=createOrdinalMonocularLiveSession(f.options);session.deliver(read(f,0),f.owner);
  assert.equal(session.snapshot().closed,true);assert.equal(session.snapshot().eventSequence,2);
});
test('async or throwing event consumers retire without a background delivery queue', () => {
  for(const callback of [()=>Promise.resolve(),()=>{throw Error('authored');}]) {
    const f=fixture(callback),session=createOrdinalMonocularLiveSession(f.options);
    assert.equal(session.deliver(read(f,0),f.owner),undefined);
    assert.equal(session.snapshot().closed,true);assert.equal(session.snapshot().eventSequence,2);
  }
});
test('construction refuses extra authority fields and incompatible camera declarations', () => {
  const f=fixture();
  for(const extra of ['verifiedSeed','pose','metricScale','tracker']) assert.throws(()=>createOrdinalMonocularLiveSession({...f.options,[extra]:{}}));
  for(const model of [{...f.model,width:320},{...f.model,intrinsicsProvenance:'factory-measured'},
    {...f.model,distortion:'calibrated-zero'},{...f.model,physicalCameraAxes:'device'}]) {
    assert.throws(()=>createOrdinalMonocularLiveSession({...f.options,model}));
  }
});
test('caller data descriptors cannot close a session and then publish a frame', () => {
  const f=fixture(),session=createOrdinalMonocularLiveSession(f.options),r=read(f,0);
  let trapped=false;
  const proxy=new Proxy(r,{ownKeys(target){if(!trapped){trapped=true;session.close();}return Reflect.ownKeys(target);}});
  session.deliver(proxy,f.owner);
  assert.equal(f.events.length,1);assert.equal(f.events[0].kind,'withdrawn');assert.equal(session.snapshot().consumed,null);
});
test('hostile thrown message accessors and error proxies cannot escape sticky retirement', () => {
  let messageReads=0;
  const accessor=Object.defineProperty(new Error(), 'message', {get(){messageReads++;throw Error('hostile-message');}});
  const errorProxy=new Proxy(new Error(), {getOwnPropertyDescriptor(){throw Error('hostile-descriptor');}});
  for(const thrown of [accessor,errorProxy]) {
    const f=fixture(),session=createOrdinalMonocularLiveSession(f.options);
    const raw=new Proxy(read(f,0),{ownKeys(){throw thrown;}});
    assert.doesNotThrow(()=>session.deliver(raw,f.owner));
    assert.equal(session.snapshot().closed,true);assert.equal(session.snapshot().reason,'live-unreadable-feature');
    session.deliver(read(f,0),f.owner);session.close();
    assert.equal(f.events.length,1);assert.equal(f.events[0].kind,'withdrawn');
  }
  assert.equal(messageReads,0);
});
test('midparse owner mutation at raw or nested point descriptors cannot reach the frame consumer', () => {
  for(const surface of ['raw','point']) {
    const f=fixture(), frames=[], retired=[];
    const port=createLiveFeatureFramePort({owner:f.owner,source:f.source,model:f.model,
      onFrame:frame=>{frames.push(frame);},onRetired:why=>{retired.push(why);}});
    const r=read(f,0,[{id:0,point:[22,33]}]);let mutated=false;
    const mutate=()=>{if(!mutated){mutated=true;f.owner.navigationNonce='midparse-replacement';}};
    let raw=r;
    if(surface==='raw')raw=new Proxy(r,{ownKeys(target){mutate();return Reflect.ownKeys(target);}});
    else r.features[0].point=new Proxy(r.features[0].point,{getOwnPropertyDescriptor(target,key){mutate();return Reflect.getOwnPropertyDescriptor(target,key);}});
    port.deliver(raw,f.owner);
    assert.equal(mutated,true);assert.equal(frames.length,0);assert.equal(port.snapshot().closed,true);
    assert.equal(port.snapshot().acceptedReads,0);assert.match(retired[0],/owner-replaced-or-mutated/);
    f.owner.navigationNonce='authored-navigation';port.deliver(read(f,0),f.owner);port.close();
    assert.equal(frames.length,0);assert.equal(retired.length,1);
  }
});
test('a composable frame consumer cannot mutate the owner and leave the port active', () => {
  const f=fixture(),retired=[];let delivered=0;
  const port=createLiveFeatureFramePort({owner:f.owner,source:f.source,model:f.model,
    onFrame(){delivered++;f.owner.navigationNonce='consumer-replacement';},onRetired:why=>{retired.push(why);}});
  port.deliver(read(f,0),f.owner);
  assert.equal(port.snapshot().closed,true);assert.equal(delivered,1);assert.equal(retired.length,1);
  f.owner.navigationNonce='authored-navigation';port.deliver(read(f,1),f.owner);
  assert.equal(delivered,1);assert.equal(retired.length,1);
});
test('an event consumer owner mutation withdraws synchronously and cannot produce a later pose', () => {
  const f=fixture();f.options.onEvent=event=>{f.events.push(event);if(event.kind==='camera-gauge')f.owner.navigationNonce='event-replacement';};
  const session=createOrdinalMonocularLiveSession(f.options);positive(f,session);
  assert.equal(session.snapshot().closed,true);assert.equal(f.events.length,5);
  assert.equal(f.events[3].kind,'camera-gauge');assert.equal(f.events[4].kind,'withdrawn');
  assert.equal(f.events[4].cameraGauge,null);assert.equal(f.events[4].currentSource,null);
  assert.equal(f.events[4].owner.navigationNonce,'authored-navigation');
  assert.match(f.events[4].reason,/owner-mutated-during-event/);
  f.owner.navigationNonce='authored-navigation';session.deliver(read(f,4,projected(scene().R,[.1,.04,.03])),f.owner);
  assert.equal(f.events.length,5);assert.equal(session.snapshot().cameraGauge,null);
});

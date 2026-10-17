import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createStreamingCameraRecoveryOwner, createStreamingCameraTracker } from '../ordinal-monocular-streaming-tracking/tracker.mjs';
import { createMapRecoveryOwner } from './owner.mjs';
import { STREAM_CONFIG, packet, scene } from '../ordinal-monocular-streaming-bootstrap/fixtures.mjs';

const I = [1,0,0,0,1,0,0,0,1];
const world = [];
for (let row = 0; row < 5; row++) for (let col = 0; col < 8; col++) {
  const z = 5 + ((row * 7 + col * 3) % 11) * .28;
  const u = 65 + col * 65, v = 65 + row * 80;
  world.push({ id: row * 8 + col, X: [(u - 320) * z / 400, (v - 240) * z / 410, z] });
}
function projectWorld(points, t, offset = 0) {
  return points.map(({id, X}) => ({id: id + offset,
    point: [400 * (X[0] + t) / X[2] + 320, 410 * X[1] / X[2] + 240]}));
}
function features(t, offset = 0) { return projectWorld(world, t, offset); }
function image(points, mode = 'normal') {
  const width = 640, height = 480, data = new Uint8Array(width * height);
  for (const p of points) {
    const x = Math.floor(p.point[0] + .5), y = Math.floor(p.point[1] + .5);
    let id = p.id % 1000;
    if (mode === 'repeated') id = 0;
    if (mode === 'false') id = (id + 17) % 40;
    if (mode === 'rotated') id = 39 - id;
    for (let dy = -24; dy <= 24; dy++) for (let dx = -24; dx <= 24; dx++) {
      let h = ((id + 1) * 2654435761 ^ (Math.floor(dx/4) + 8) * 2246822519 ^ (Math.floor(dy/4) + 8) * 3266489917) >>> 0;
      h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
      if (x+dx>=0 && x+dx<width && y+dy>=0 && y+dy<height) data[(y+dy)*width+x+dx] = h & 255;
    }
  }
  return {width, height, data};
}
function seed(mode = 'normal') {
  const owner = createStreamingCameraRecoveryOwner(STREAM_CONFIG), rows = [];
  for (const [i,t] of [0,.7].entries()) {
    const f = features(t); rows.push(owner.accept(packet(owner.modelKey, f, i+1), image(f, mode)));
  }
  assert.equal(rows[1].originalTrackerPhase, 'provisional-seed', rows[1].reason);
  assert.equal(rows[1].archiveKeyframes, 1);
  const lost = owner.accept(packet(owner.modelKey, [], 3));
  assert.equal(lost.originalTrackerPhase, 'lost'); assert.equal(lost.pose, null);
  return { owner, rows, lost };
}
test('real descriptors recover freshly minted IDs against privately triangulated old map, then track', () => {
  const {owner} = seed(), f = features(.4, 1000);
  const recovered = owner.accept(packet(owner.modelKey, f, 4), image(f));
  assert.equal(recovered.phase, 'recovered-tracking', JSON.stringify(recovered));
  assert.ok(recovered.pose); assert.equal(recovered.originalTrackerPhase, 'lost');
  assert.equal(recovered.newIdsBoundAfterCurrentPnP, true);
  assert.equal(recovered.lostGap.fromReadOrdinal, 2);
  assert.equal(recovered.pose.effectiveReadOrdinal, 3);
  const next = owner.accept(packet(owner.modelKey, features(.35, 1000), 5));
  assert.equal(next.phase, 'recovered-tracking', next.reason);
  assert.equal(next.actualRecoveryPnPCalls, recovered.actualRecoveryPnPCalls + 1);
  assert.equal(next.recoveryEpoch, recovered.recoveryEpoch);
  assert.equal(owner.snapshot().pose, null);
  assert.equal(owner.snapshot().sourceCurrent, null);
  assert.equal(owner.snapshot().lastConsumedSource.readOrdinal,4);
  owner.close();
  assert.equal(owner.accept(packet(owner.modelKey,features(.3,1000),6)).sourceCurrent,null);
  for (const key of ['positionM','metricScale','physicalUp','physicalFloor','walkingHeadingRad','captureClock','nativeFrameId']) assert.equal(next[key], null);
});
test('repeated descriptors cannot become a geometric recovery or physical revisit fix', () => {
  const {owner} = seed('repeated'), f = features(.4,1000);
  const row = owner.accept(packet(owner.modelKey,f,4),image(f,'repeated'));
  assert.equal(row.pose,null); assert.equal(row.actualRecoveryPnPCalls,0);
});
test('uniquely matched but false associations fail old-map geometry', () => {
  const {owner} = seed(), f=features(.4,1000);
  const row=owner.accept(packet(owner.modelKey,f,4),image(f,'false'));
  assert.equal(row.pose,null); assert.equal(row.phase,'recovery-search');
  assert.ok(row.actualRecoveryPnPCalls>0);
});
test('two independently plausible inconsistent old-map hypotheses abstain without binding IDs', () => {
  const symmetric=[];
  for(let row=0;row<5;row++)for(let col=0;col<8;col++) {
    const id=row*8+col,z=5+(Math.min(id,39-id)%7)*.3;
    symmetric.push({id,X:[(92.5+65*col-320)*z/400,(80+80*row-240)*z/410,z]});
  }
  const owner=createStreamingCameraRecoveryOwner(STREAM_CONFIG);
  for(const [i,t] of [0,.7,.65].entries()) {
    const f=projectWorld(symmetric,t),row=owner.accept(packet(owner.modelKey,f,i+1),image(f,i===2?'rotated':'normal'));
    assert.notEqual(row.originalTrackerPhase,'lost',row.reason);
  }
  const lost=owner.accept(packet(owner.modelKey,[],4));assert.equal(lost.originalTrackerPhase,'lost');
  const f=projectWorld(symmetric,.4,1000),row=owner.accept(packet(owner.modelKey,f,5),image(f));
  assert.equal(row.actualRecoveryPnPCalls,2);
  assert.equal(row.reason,'ambiguous-old-map-camera-hypotheses',JSON.stringify(row));
  assert.equal(row.pose,null);assert.equal(row.boundAssociations,0);
});
test('foreign owner, receipt rollback, old ID resurrection, and request rollback withdraw', () => {
  for (const mode of ['owner','receipt','old-id','request','model','processing','image-frame','pixel-frame']) {
    const {owner}=seed(), f=features(.4,mode==='old-id'?0:1000), raw=packet(owner.modelKey,f,4);
    if(mode==='owner')raw.ownerEpoch='foreign';
    if(mode==='receipt')raw.receipt.beforeMs=0;
    if(mode==='request')raw.requestSequence=3;
    if(mode==='model')raw.modelKey='foreign';
    if(mode==='processing')raw.processingImplementationSha256='b'.repeat(64);
    if(mode==='image-frame')raw.imageFrameId='foreign';
    if(mode==='pixel-frame')raw.pixelTransformId='foreign';
    const row=owner.accept(raw,image(f));
    assert.equal(row.phase,'closed',mode);assert.equal(row.pose,null);
    assert.equal(owner.accept(packet(owner.modelKey,features(.4,2000),5)).pose,null);
  }
});
test('close and reentry during image read withdraw before pose or descriptor publication', () => {
  for(const action of ['close','reenter']) {
    const {owner}=seed(), f=features(.4,1000), im=image(f);let hit=false;
    const hostile=new Proxy(im,{ownKeys(target){if(!hit){hit=true;if(action==='close')owner.close();else owner.accept(packet(owner.modelKey,f,4),im);}return Reflect.ownKeys(target);}});
    const row=owner.accept(packet(owner.modelKey,f,4),hostile);
    assert.equal(row.phase,'closed');assert.equal(row.pose,null);assert.equal(row.archiveAssociations,0);
  }
});
test('planar source cannot bypass unchanged initializer into a recoverable map', () => {
  const owner=createStreamingCameraRecoveryOwner(STREAM_CONFIG), s=scene({planar:true});
  owner.accept(packet(owner.modelKey,s.anchor,1));
  const row=owner.accept(packet(owner.modelKey,s.current,2),image(s.current));
  assert.equal(row.pose,null);assert.equal(row.archiveAssociations,0);
  assert.equal(row.actualRecoveryPnPCalls,0);
});
test('image shape mismatch withdraws and never delegates a candidate pose', () => {
  const {owner}=seed(),f=features(.4,1000),im=image(f);im.width=320;
  const row=owner.accept(packet(owner.modelKey,f,4),im);
  assert.equal(row.phase,'closed');assert.equal(row.pose,null);
});
test('descriptor archive stays bounded at two keyframes and eighty associations each', () => {
  const owner=createStreamingCameraRecoveryOwner(STREAM_CONFIG);
  for(const [i,t] of [0,.7,.65,.6,.55].entries()) {
    const f=features(t),row=owner.accept(packet(owner.modelKey,f,i+1),image(f));
    assert.ok(row.archiveKeyframes<=2);assert.ok(row.archiveAssociations<=160);
  }
});
test('two actual eighty-point checkpoints retain all160 mapped descriptor associations', () => {
  const old=[],fresh=[];
  for(let row=0;row<6;row++)for(let col=0;col<10;col++) {
    if(col===4||col===5)continue;
    old.push({id:row*10+col,X:[(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32]});
  }
  for(let row=0;row<4;row++)for(let col=0;col<8;col++)
    fresh.push({id:100+row*8+col,X:[(col-3.5)*.55+.03,(row-1.5)*.7+.02,4.13+((col*7+row*3)%11)*.32]});
  const owner=createStreamingCameraRecoveryOwner(STREAM_CONFIG),R=scene().R;
  let final;
  for(let i=0;i<6;i++) {
    const pts=i<2?old:[...old,...fresh], t=i===0?[0,0,0]:[.7-(i-1)*.3,.04,.03],rotation=i===0?I:R;
    const f=pts.map(({id,X})=>{const q=[0,1,2].map(j=>rotation.slice(j*3,j*3+3).reduce((v,x,k)=>v+x*X[k],t[j]));
      return {id,point:[400*q[0]/q[2]+320,410*q[1]/q[2]+240]};});
    final=owner.accept(packet(owner.modelKey,f,i+1),image(f));
    assert.notEqual(final.originalTrackerPhase,'lost',final.reason);
  }
  assert.equal(final.originalTrackerPhase,'tracking');
  assert.equal(final.archiveKeyframes,2);assert.equal(final.archiveAssociations,160);
});
test('no caller seed, world points or map setter is exposed', () => {
  const owner=createStreamingCameraRecoveryOwner(STREAM_CONFIG);
  assert.deepEqual(Object.keys(owner).sort(),['accept','close','model','modelKey','snapshot']);
  assert.throws(()=>createStreamingCameraRecoveryOwner({...STREAM_CONFIG,worldPoints:[]}));
  assert.throws(()=>createMapRecoveryOwner(STREAM_CONFIG,{},{}),/private-tracker/);
});
test('default tracker refactor has an exact inverse to the original numerical body', () => {
  let s=readFileSync(new URL('../ordinal-monocular-streaming-tracking/tracker.mjs',import.meta.url),'utf8');
  s=s.replace("import { createMapRecoveryOwner } from '../ordinal-monocular-map-recovery/owner.mjs';\n",'');
  s=s.replace('const recoveryCapabilities = new WeakSet();\nexport function isStreamingRecoveryCapability(value) { return recoveryCapabilities.has(value); }\n\n','');
  s=s.replace('function createTracker(options, provide = null) {','export function createStreamingCameraTracker(options) {');
  s=s.replace('  const tracker = Object.freeze({\n    model: all.model, modelKey: all.modelKey,','  return Object.freeze({\n    model: all.model, modelKey: all.modelKey,');
  s=s.slice(0,s.indexOf('  if (provide !== null) {'))+'}\n';
  const expected=readFileSync(new URL('./tracker-original.sha256',import.meta.url),'utf8').trim();
  assert.equal(createHash('sha256').update(s).digest('hex'),expected);
  assert.equal(typeof createStreamingCameraTracker,'function');
});

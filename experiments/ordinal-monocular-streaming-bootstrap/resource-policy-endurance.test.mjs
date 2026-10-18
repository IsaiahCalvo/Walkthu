/** Separately admitted actual solver count endurance; no wall-clock/hardware claim. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createStreamingCameraTracker } from '../ordinal-monocular-streaming-tracking/tracker.mjs';
import { LEGACY_STREAMING_RESOURCES } from './resource-policy.mjs';
import { STREAM_CONFIG, packet, scene } from './fixtures.mjs';
const {R}=scene(), I=[1,0,0,0,1,0,0,0,1];
const world=[];
for(let row=0;row<6;row++)for(let col=0;col<10;col++) {
  if(col===4||col===5)continue;
  world.push([(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32]);
}
function features(index) {
  const rotation=index===0?I:R;
  const t=index===0?[0,0,0]:index===1?[.7,.04,.03]:index%2?[.1,.24,.03]:[.4,.04,.03];
  return world.map((X,id)=>{const q=[0,1,2].map(i=>rotation.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*X[k],t[i]));
    return {id,point:[400*q[0]/q[2]+320,410*q[1]/q[2]+240]};});
}
test('same-map actual PnP survives4097 solves without relaxing geometry or source history',()=>{
  const tracker=createStreamingCameraTracker(STREAM_CONFIG,{...LEGACY_STREAMING_RESOURCES,maxAcceptedFrames:5000,maxReceivedCalls:10000});
  let row;
  for(let i=0;i<4099;i++) {
    row=tracker.accept(packet(tracker.modelKey,features(i),i+1));
    assert.equal(row.phase,i===0?'waiting':i===1?'provisional-seed':'tracking',`${i}:${row.reason}`);
    if(i>=2)assert.equal(row.actualPnPCalls,i-1);
    assert.equal(row.acceptedRequests,i+1);assert.equal(row.sourceCurrent.readOrdinal,i);
  }
  assert.equal(row.successfulPnPFrames,4097);assert.equal(row.actualPnPCalls,4097);
  assert.equal(row.pose.effectiveReadOrdinal,4098);assert.equal(row.landmarks,48);
  assert.equal(row.seed.anchorReadOrdinal,0);assert.equal(row.seed.currentReadOrdinal,1);
  assert.equal(row.physicalUp,null);assert.equal(row.walkingHeadingRad,null);assert.equal(row.metricScale,null);
  assert.equal(row.hardwareQualified,false);assert.equal(row.steadyTrackingQualified,false);
});

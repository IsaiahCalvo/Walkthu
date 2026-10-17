// SPDX-License-Identifier: MIT
// Independent authority regression; identical numerical fixture, stale original
// main-realm readback receipt with a recently enqueued/quick worker response.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,walk,read,points,R} from '/tmp/walkthu-actual-capture-gauge/experiments/iphone-motion-check/camera-observations/gauge-worker/test-fixture.mjs';

test('a recent enqueue cannot refresh an old source readback receipt',()=>{
 const f=fixture(),pipeline=f.start();walk(f,pipeline);
 assert.ok(f.events.at(-1).cameraGauge,'genuine actual bootstrap/PnP positive before staleness');
 f.setClock(5000);
 const delayed=read(pipeline,4,points(R,[.3,.04,.03]));
 assert.equal(delayed.receiptClock.afterMs,500.01);
 f.host.onLocalFeatures(delayed);f.flush();
 assert.equal(f.events.at(-1).cameraGauge,null,'original source receipt, not recent enqueue, defines freshness');
});

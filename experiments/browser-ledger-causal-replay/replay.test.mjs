// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {replay,responseProjection} from './replay.mjs';
import {createBrowserGaugeRuntime,BROWSER_GAUGE_PROTOCOL} from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/runtime.mjs';
import {BROWSER_KERNEL_SHA256} from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/processing-id.mjs';
const {createInputLedger,forwardWithLedger,decodeMessage}=createRequire(import.meta.url)('../../docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs');
function fixture(ops=['init','level','close']) {
  const owner={ownerId:'authored',walkthroughId:'walk',sessionId:'session',ownerEpoch:'owner'};
  const source={protocol:'walkthu-browser-camera-source/v1',epoch:'e',frameId:'image',imageTransformId:'transform',featureStreamId:'features',
    width:320,height:240,sourceWidth:640,sourceHeight:480,pixelTransform:{scale:.5,translateX:0,translateY:0},
    receiptClockId:'browser-performance-receipt',receiptClockDomain:'dom-performance',ordinalOrigin:'browser-callback-sequence-minus-one'};
  const model={protocol:'walkthu-declared-ordinal-camera-model/v1',id:'authored',width:320,height:240,
    K:[320,0,159.5,0,320,119.5,0,0,1],axes:'software-image-x-right-y-down-z-forward',
    intrinsicsProvenance:'explicit-developer-intrinsics-not-measured',distortion:'declared-zero-unmeasured',physicalCameraAxes:'unknown'};
  const ledger=createInputLedger(),runtime=createBrowserGaugeRuntime(),trace={overflow:false,violations:[],rows:[]};
  for (const [i,op] of ops.entries()) {
    const m={protocol:BROWSER_GAUGE_PROTOCOL,id:String(i),op,owner,processingImplementationSha256:BROWSER_KERNEL_SHA256,
      ...(op==='init'?{source,model}:{}),...(op==='level'?{level:'authored-ground'}:{})};
    forwardWithLedger(()=>{const r=runtime.accept(m);trace.rows.push({direction:'response',worker:0,...responseProjection(r)});},null,[m],ledger,0,
      ()=>trace.rows.push({direction:'request',worker:0,id:m.id,op:m.op,owner:m.owner,source:m.source??null}));
  }
  const value=ledger.seal();value.boundary={cleanupTailQualified:true,activeGaugeWorkersAtSeal:0};
  return {ledger:JSON.parse(JSON.stringify(value)),trace:JSON.parse(JSON.stringify(trace)),decodeMessage,
    createRuntime:createBrowserGaugeRuntime,protocol:BROWSER_GAUGE_PROTOCOL,processingIdentity:BROWSER_KERNEL_SHA256};
}
test('real lossless codec and unchanged runtime reproduce captured init/level/close responses',()=>{
  const r=replay(fixture());assert.equal(r.safe.compared,3);assert.equal(r.safe.workers,1);
  assert.equal(r.safe.confirmationClockParity,false);assert.equal(r.safe.exactRecordedResponseProjection,true);
});
test('tampered actual response and incomplete ledger cannot become a parity pass',()=>{
  const a=fixture();a.trace.rows.find(r=>r.direction==='response').reason='tampered';assert.throws(()=>replay(a),/differs/);
  const b=fixture();b.ledger.summary.complete=false;assert.throws(()=>replay(b));
});
test('confirmation and its later dependent state remain excluded without original Worker timing',()=>{
  const r=replay(fixture(['init','level','confirm','level','close']));
  assert.equal(r.safe.compared,2);assert.equal(r.safe.excludedAfterConfirmation,3);
});
test('returned post without Worker response ends that Worker prefix without inventing delivery',()=>{
  const f=fixture();f.trace.rows=f.trace.rows.filter(r=>!(r.direction==='response'&&r.id==='1'));
  const r=replay(f);assert.equal(r.safe.compared,1);assert.equal(r.safe.unmatchedTerminalPosts,1);
  assert.equal(r.safe.excludedAfterMissingResponse,1);
});

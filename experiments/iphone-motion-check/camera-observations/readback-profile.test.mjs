// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import profile from './readback-profile.js';
import pipelineModule from './pipeline.js';
import { VisualFeatureTracker } from '../../visual-features/tracker.js';
import { FeatureObservationAdapter } from '../../visual-features/feature-observations.js';
import { createLiveGaugeConsumer } from '../../../apps/mobile/src/indoor/live-gauge/consumer.mjs';

function glFixture() {
  let n = 0, frame = 0;
  const calls = [], gl = {};
  for (const name of ['VERTEX_SHADER','FRAGMENT_SHADER','COMPILE_STATUS','LINK_STATUS','ARRAY_BUFFER','STATIC_DRAW',
    'TEXTURE_2D','TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER','LINEAR','TEXTURE_WRAP_S','TEXTURE_WRAP_T','CLAMP_TO_EDGE',
    'RGBA','UNSIGNED_BYTE','FRAMEBUFFER','COLOR_ATTACHMENT0','FRAMEBUFFER_COMPLETE','FLOAT','TEXTURE0','TRIANGLE_STRIP','NO_ERROR']) gl[name] = ++n;
  for (const kind of ['Shader','Program','Buffer','Texture','Framebuffer']) {
    gl[`create${kind}`] = () => ({kind, id:++n}); gl[`delete${kind}`] = () => {};
  }
  for (const name of ['shaderSource','compileShader','attachShader','linkProgram','bindBuffer','bufferData','bindTexture',
    'texParameteri','texImage2D','bindFramebuffer','framebufferTexture2D','viewport','useProgram','enableVertexAttribArray',
    'vertexAttribPointer','activeTexture','uniform1i','drawArrays','flush','endFrameEXP']) gl[name] = (...args) => calls.push([name,...args]);
  gl.getShaderParameter = gl.getProgramParameter = () => true;
  gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_COMPLETE;
  gl.getAttribLocation = () => 0; gl.getUniformLocation = () => ({}); gl.getError = () => gl.NO_ERROR;
  gl.readPixels = (_x,_y,w,h,_format,_type,bytes) => {
    calls.push(['readPixels',w,h,bytes.length]);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const sx = Math.max(0,x-frame), sy = h-1-y;
      const v = ((Math.floor(sx/5)*73856093 ^ Math.floor(sy/5)*19349663)>>>0)%220+15;
      bytes.set([v,v,v,255],4*(y*w+x));
    }
    frame++;
  };
  return {gl,calls};
}
const model = (w=320,h=240) => ({protocol:'walkthu-declared-ordinal-camera-model/v1',id:`authored-${w}x${h}`,
  width:w,height:h,K:[w*.625,0,w/2,0,h*(102.5/120),h/2,0,0,1],axes:'software-image-x-right-y-down-z-forward',
  intrinsicsProvenance:'explicit-developer-intrinsics-not-measured',distortion:'declared-zero-unmeasured',physicalCameraAxes:'unknown'});
function consumerFixture(cameraModel=model()) {
  const owner=Object.freeze({ownerId:'authored',walkthroughId:'authored-walk',navigationNonce:'authored-nav',
    requestId:'authored-request',webSessionId:'authored-web',ownerEpoch:'authored-owner'}), events=[];
  const consumer=createLiveGaugeConsumer({enabled:true,owner,getCurrentOwner:()=>owner,model:cameraModel,
    onChange:event=>{events.push(event);}});
  const pipeline=pipelineModule.createCameraObservationPipeline({gl:{},sessionKey:'authored-profile',Tracker:class{reset(){}},
    readbackProfile:'geometry320-v1',localProcessingDeclaration:{protocol:'walkthu-go-declared-processing-source/v1',
      processingImplementationSha256:'b'.repeat(64)}});
  return {consumer,pipeline,events};
}
function ordinalRead(p,n,features=[]) {
  const s=p.localFeatureSource;
  return {protocol:'walkthu-go-local-feature-read/v1',epoch:s.epoch,readOrdinal:n,imageFrameId:s.imageFrameId,
    pixelTransformId:s.pixelTransformId,width:320,height:240,state:features.length?'observed':n===0?'seeded':'unknown',
    receiptClock:{id:'expo-js-performance',epoch:s.epoch,unit:'ms',semantics:'receipt-only',beforeMs:n*125,
      afterMs:n*125+.01,acquisitionQualified:false},captureTimestamp:null,nativeFrameId:null,features};
}
function points(R,t) {
  const K=model().K, result=[];
  for (let row=0;row<6;row++) for(let col=0;col<10;col++) {
    const X=[(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32];
    const q=[0,1,2].map(i=>R.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*X[k],t[i]));
    const point=[K[0]*q[0]/q[2]+K[2],K[4]*q[1]/q[2]+K[5]];
    assert.ok(point[0]>=0&&point[0]<320&&point[1]>=0&&point[1]<240);
    result.push({id:row*10+col,point});
  }
  return result;
}

test('readback grids are explicit, immutable and preserve the default observation profile',()=>{
  assert.deepEqual(profile.resolveReadbackProfile(),{width:160,height:120,pixelTransformId:'normalized-texture-uv:160x120:readPixels-bottom-up-to-top-down'});
  const higher=profile.resolveReadbackProfile('geometry320-v1');assert.equal(higher.width,320);assert.equal(higher.height,240);
  assert.ok(Object.isFrozen(higher));assert.notEqual(higher.pixelTransformId,profile.resolveReadbackProfile().pixelTransformId);
  for(const value of [null,{},'constructor','__proto__','640x480','']) assert.throws(()=>profile.resolveReadbackProfile(value));
});
test('renderer allocates and reads the declared320 framebuffer with exact top-down rows',()=>{
  const f=glFixture(),renderer=pipelineModule.createPixelRenderer(f.gl,{},'geometry320-v1'),pixels=renderer.read();
  assert.equal(pixels.length,320*240*4);assert.deepEqual(f.calls.find(x=>x[0]==='readPixels'),['readPixels',320,240,320*240*4]);
  assert.ok(f.calls.some(x=>x[0]==='texImage2D'&&x[4]===320&&x[5]===240));
  const bottom=((0*73856093 ^ Math.floor(239/5)*19349663)>>>0)%220+15;
  assert.equal(pixels[0],15);assert.equal(pixels[239*320*4],bottom);renderer.dispose();
});
test('unknown profiles fail before tracker construction or GL allocation',()=>{
  let constructors=0;
  assert.throws(()=>pipelineModule.createCameraObservationPipeline({gl:{},sessionKey:'authored',
    Tracker:class{constructor(){constructors++;}},readbackProfile:'arbitrary-grid'}));
  assert.equal(constructors,0);
});
test('actual320 readback flows through real FAST/LK and immutable local source without new clock authority',async()=>{
  const f=glFixture(),timers=new Map(),reads=[],summaries=[];let handle=0,clock=100;
  const p=pipelineModule.createCameraObservationPipeline({gl:f.gl,Tracker:VisualFeatureTracker,ObservationAdapter:FeatureObservationAdapter,
    sessionKey:'authored320',readbackProfile:'geometry320-v1',createCameraTextureAsync:async()=>({}),destroyCameraTextureAsync:async()=>{},
    nowPerformance:()=>clock++,nowSessionMs:()=>clock-100,onSummary:s=>summaries.push(s),onLocalFeatures:r=>{reads.push(r);},
    onFailure:reason=>assert.fail(reason),schedule:(fn,delay)=>{timers.set(++handle,{fn,delay});return handle;},cancel:id=>timers.delete(id)});
  const source=p.localFeatureSource;assert.equal(source.width,320);assert.equal(source.height,240);assert.ok(Object.isFrozen(source));
  assert.equal(await p.start(),true);
  for(let n=0;n<4;n++){const [id,timer]=timers.entries().next().value;timers.delete(id);clock+=timer.delay;timer.fn();}
  assert.equal(reads.length,4);assert.ok(reads.slice(1).some(r=>r.state==='observed'&&r.features.length>=24));
  for(const r of reads){assert.equal(r.width,320);assert.equal(r.height,240);assert.equal(r.pixelTransformId,source.pixelTransformId);
    assert.equal(r.captureTimestamp,null);assert.equal(r.nativeFrameId,null);assert.equal(r.receiptClock.acquisitionQualified,false);
    assert.ok(Object.isFrozen(r));assert.ok(r.features.every(x=>x.point[0]<320&&x.point[1]<240));}
  assert.deepEqual(summaries[0].textureUvAtOutputPixelCenter,{u:'(x+0.5)/320',v:'1-(y+0.5)/240',origin:'output-top-left-pixel-indices'});
  assert.equal(summaries[0].intrinsics,null);assert.equal(summaries[0].metricPose,null);p.dispose();assert.equal(timers.size,0);
});
test('real consumer bootstraps and solves320 geometry only with the matching separately declared model',()=>{
  const f=consumerFixture();f.consumer.attachPipeline(f.pipeline);
  const I=[1,0,0,0,1,0,0,0,1],a=.035,R=[Math.cos(a),0,Math.sin(a),0,1,0,-Math.sin(a),0,Math.cos(a)];
  f.consumer.onLocalFeatures(ordinalRead(f.pipeline,0));
  f.consumer.onLocalFeatures(ordinalRead(f.pipeline,1,points(I,[0,0,0])));
  f.consumer.onLocalFeatures(ordinalRead(f.pipeline,2,points(R,[.7,.04,.03])));
  f.consumer.onLocalFeatures(ordinalRead(f.pipeline,3,points(R,[.4,.04,.03])));
  const event=f.events.at(-1);assert.equal(event.kind,'camera-gauge');assert.equal(event.currentSource.readOrdinal,3);
  assert.equal(event.cameraGauge.scale,'unit-baseline-gauge-not-metres');
  for(const key of ['positionM','metricScale','physicalUp','physicalFloorId','walkingHeadingRad','captureClock','nativeFrameId']) assert.equal(event[key],null);
  assert.equal(event.hardwareQualified,false);assert.equal(event.calibrationQualified,false);
});
test('a160 model cannot silently calibrate320 output or rescale its coordinates',()=>{
  const f=consumerFixture(model(160,120));f.consumer.attachPipeline(f.pipeline);
  assert.equal(f.events.at(-1).state,'unavailable');assert.equal(f.events.at(-1).cameraGauge,null);
  assert.equal(f.events.at(-1).reason,'explicit-camera-model-invalid-or-unknown');
});
test('changing dimensions inside a live320 source withdraws without rebasing its read or model',()=>{
  const f=consumerFixture();f.consumer.attachPipeline(f.pipeline);
  f.consumer.onLocalFeatures({...ordinalRead(f.pipeline,0),width:160,height:120});
  assert.equal(f.events.at(-1).kind,'withdrawn');assert.equal(f.events.at(-1).cameraGauge,null);assert.equal(f.consumer.snapshot().closed,true);
});

// SPDX-License-Identifier: MIT
// Authored source-aligned DTOs, actual normalizer/developer-prior code; no camera/backend execution.
import {it,expect} from 'vitest';
import {IndoorCaptureController,type NativeCaptureFrame} from '../../apps/mobile/src/features/capture/indoor-capture-controller';
import {originalFlowNativeRawFixture} from '../../apps/mobile/src/features/capture/original-flow-native-fixtures';
import {createDeveloperFrameProfile} from '../native-worker-vio/developer-profile';
async function derive(raw=originalFlowNativeRawFixture()) {
 let admitted:NativeCaptureFrame|null=null;
 const c=new IndoorCaptureController({available:true,requestPermission:async()=>({granted:true}),processor:{processFrame(frame){admitted=frame;return{state:'unknown',featureCount:0,reason:'authored-no-estimator'};},reset(){}}});
 c.setMounted(true);await c.start();const ticket=c.snapshot().generation;c.setTransport(ticket,{acknowledgeFrame:async()=>true,acknowledgeImu:async()=>true});
 c.status(ticket,{protocol:'walkthu-android-capture-v1',sessionEpoch:'session',state:'capturing-candidates',reason:'imu-availability',sensors:{accelerometer:'requested',gyroscope:'requested'}});
 await c.receiveFrame(ticket,raw);c.stop();expect(admitted).not.toBeNull();
 const frame=admitted!;return{frame,profile:createDeveloperFrameProfile({enabled:true,frame,worldEpoch:'authored-stable-world',configText:'{}'})};
}
it.each([0,90,180,270])('raw upright metadata %i preserves exact backend model/restart while remaining raw',async rotation=>{
 const baseline=await derive(),raw=originalFlowNativeRawFixture();raw.rotationDegreesToUpright=rotation;const next=await derive(raw);
 expect(next.frame.rotationDegreesToUpright).toBe(rotation);
 expect(next.frame.metadataQualification?.raw?.rotationDegreesToUpright).toBe(rotation);
 expect(next.profile.cameraRestartKey).toBe(baseline.profile.cameraRestartKey);
 expect(next.profile.files).toEqual(baseline.profile.files);
 expect(next.profile.declaration).toEqual(baseline.profile.declaration);
 expect(next.profile.nativeQualified).toBe(false);expect(next.profile.cameraPrior).toMatchObject({sourceQualifiedHardware:false});
});
it('changed matched focal calibration still changes actual files and restart key',async()=>{
 const baseline=await derive(),raw=originalFlowNativeRawFixture();raw.captureResult.androidLensIntrinsicCalibration![0]=520;const next=await derive(raw);
 expect(next.profile.cameraRestartKey).not.toBe(baseline.profile.cameraRestartKey);expect(next.profile.files).not.toEqual(baseline.profile.files);
});
it('changed reported sensor crop still changes model and restart',async()=>{
 const baseline=await derive(),raw=originalFlowNativeRawFixture();raw.captureResult.cropRegion=[32,24,608,456];const next=await derive(raw);
 expect(next.profile.cameraRestartKey).not.toBe(baseline.profile.cameraRestartKey);expect(next.profile.files).not.toEqual(baseline.profile.files);
});
it('changed independently admitted optical epoch still requires restart with identical pixels/K',async()=>{
 const baseline=await derive(),raw=originalFlowNativeRawFixture();raw.frameEpoch='2';raw.opticalEpoch='2';const next=await derive(raw);
 expect(next.profile.cameraRestartKey).not.toBe(baseline.profile.cameraRestartKey);expect(next.profile.cameraScope.opticalEpoch).toBe('2');
});
it('real sensor orientation is still used in the explicit camera-to-device prior, not ignored like UI rotation',async()=>{
 const baseline=await derive(),raw=originalFlowNativeRawFixture();raw.rawCameraCharacteristics.sensorOrientationDegreesRaw=180;const next=await derive(raw);
 expect(next.profile.declaration.extrinsics).toMatchObject({rotationCameraToBodyXyzw:[Math.cos(Math.PI/2),-1,0,0]});
 expect(next.profile.declaration.extrinsics).not.toEqual(baseline.profile.declaration.extrinsics);
 expect(next.profile.declaration).not.toEqual(baseline.profile.declaration);expect(next.profile.files).not.toEqual(baseline.profile.files);
});

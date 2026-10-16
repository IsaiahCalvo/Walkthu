import { test } from "vitest";
import assert from "node:assert/strict";
import { qualifyAndroidVideoCalibration, projectCameraRay, zeroDistortionCameraRay } from "./android-video-calibration";

const current = { sessionEpoch: "authored-session", frameId: "image", frameEpoch: "2", opticalFrameId: "opaque-optical-frame",
  opticalEpoch: "1", sourceClock: { id: "imageinfo", epoch: "source-epoch", value: "1234567890123456789", unit: "ns", semantics: "api-image-timestamp" } };
function fixture() {
  return { protocol: "walkthu-android-calibration-input/v1", scope: structuredClone(current),
    characteristics: { opticalFrameId: current.opticalFrameId, opticalEpoch: "1", activeArray: [0,0,640,480],
      preCorrectionActiveArray: [0,0,640,480], lensPoseReference: "GYROSCOPE" },
    result: { scope: structuredClone(current), sensorTimestampNs: current.sourceClock.value, frameNumber: "42",
      intrinsics: [500,510,320,240,3], distortion: [0,0,0,0,0], distortionCorrectionMode: "OFF", pixelMode: "DEFAULT", zoomRatio: 1,
      rotateAndCrop: "NONE", videoStabilization: "OFF", opticalStabilization: "OFF", extensionMode: "NONE", cropRegion: [0,0,640,480],
      lensPoseRotation: [0,0,0,1], lensPoseTranslation: [0,0,0] },
    image: { scope: structuredClone(current), width: 640, height: 480, cropRect: [20,30,620,450], sensorToBuffer: [1,0,0,0,1,0,0,0,1],
      sensorToBufferProvenance: "concrete-camerax-1.5.1-image-analysis", rotationAppliedToPixels: false,
      mirroringAppliedToPixels: false, rotationDegreesToUpright: 90 },
    sampling: { kind: "floor-nearest-center", width: 200, height: 140, rotationAppliedDegrees: 0, horizontalMirrorApplied: false } };
}
function close(actual: number, expected: number) { assert.ok(Math.abs(actual-expected) <= 1e-10, `${actual} differs from ${expected}`); }
function neutral(value: ReturnType<typeof qualifyAndroidVideoCalibration>) {
  for (const name of ["cameraToImu","captureTimingQualification","nativeHardwareQualification","position","walkingHeading"] as const) assert.equal(value[name],null);
  assert.equal(value.estimatorAdmission,false);
}
test("non-square crop uses Android edge-center convention and raw ns unchanged", () => {
  const out = qualifyAndroidVideoCalibration(fixture(),current);
  assert.equal(out.status,"candidate"); assert.equal(out.raw!.sensorTimestampNs,current.sourceClock.value);
  close(out.geometry!.pinhole!.fx,500/3); close(out.geometry!.pinhole!.cx,99.5); close(out.geometry!.pinhole!.cy,69.5);
  const pixel=projectCameraRay(out,[0,0,1])!;close(pixel[0],99.5);close(pixel[1],69.5);neutral(out);
});
test("nonidentity CameraX center-crop map composes before actual nearest sampling",()=>{
  const input=fixture();input.image.width=320;input.image.height=180;input.image.cropRect=[0,0,320,180];
  input.image.sensorToBuffer=[.5,0,0,0,.5,-30,0,0,1];input.sampling.width=80;input.sampling.height=45;
  const out=qualifyAndroidVideoCalibration(input,current);assert.equal(out.status,"candidate");
  const pixel=projectCameraRay(out,[.1,-.2,1])!;
  close(pixel[0],(((500*.1+3*(-.2)+320)*.5)-2.5)/4);
  close(pixel[1],(((510*(-.2)+240)*.5-30)-2.5)/4);
  const ray=zeroDistortionCameraRay(out,pixel)!;close(ray[0],.1);close(ray[1],-.2);
});
test("identity labelled concrete still rejects contradicted source/buffer dimensions",()=>{
  const input=fixture();input.image.width=320;input.image.height=180;input.image.cropRect=[0,0,320,180];
  input.sampling.width=80;input.sampling.height=45;
  assert.equal(qualifyAndroidVideoCalibration(input,current).status,"unknown");
});
test("small-scale relative error cannot hide under an absolute epsilon floor",()=>{
  const input=fixture();input.characteristics.activeArray=[0,0,65536,65536];input.characteristics.preCorrectionActiveArray=[0,0,65536,65536];
  input.result.cropRegion=[0,0,65536,65536];input.image.width=1;input.image.height=1;input.image.cropRect=[0,0,1,1];
  input.image.sensorToBuffer=[1.01/65536,0,0,0,1.01/65536,0,0,0,1];input.sampling.width=1;input.sampling.height=1;
  assert.equal(qualifyAndroidVideoCalibration(input,current).status,"unknown");
});
test("accepted metadata arithmetic roundoff is preserved rather than snapped",()=>{
  const input=fixture();input.image.width=320;input.image.height=180;input.image.cropRect=[0,0,320,180];
  const scale=Math.fround(.5*(1+2**-23));input.image.sensorToBuffer=[scale,0,0,0,scale,-30,0,0,1];input.sampling.width=80;input.sampling.height=45;
  const out=qualifyAndroidVideoCalibration(input,current);assert.equal(out.status,"candidate");
  assert.equal((out.raw!.sensorToBuffer as number[])[0],scale);assert.equal(out.geometry!.pinhole!.fx,scale*500/4);neutral(out);
});
test("even-factor floor sampling retains the extra half-source-pixel offset", () => {
  const input=fixture();input.image.cropRect=[0,0,640,480];input.sampling.width=160;input.sampling.height=120;
  const out=qualifyAndroidVideoCalibration(input,current);close(out.geometry!.pinhole!.cx,79.375);close(out.geometry!.pinhole!.cy,59.375);
});
for (const rotation of [0,90,180,270]) for (const mirror of [false,true]) {
  test(`anisotropic integer raster, actual rotation${rotation}, mirror${mirror} preserve camera ray`, () => {
    const input=fixture();input.sampling.width=120;input.sampling.rotationAppliedDegrees=rotation;input.sampling.horizontalMirrorApplied=mirror;
    const out=qualifyAndroidVideoCalibration(input,current);assert.equal(out.status,"candidate");
    const ray=[.1,-.2,1];let x=(500*.1+3*(-.2)+320-22.5)/5, y=(510*(-.2)+240-31.5)/3;
    if(rotation===90)[x,y]=[139-y,x];else if(rotation===180)[x,y]=[119-x,139-y];else if(rotation===270)[x,y]=[y,119-x];
    const width=rotation===90||rotation===270?140:120;if(mirror)x=width-1-x;
    const pixel=projectCameraRay(out,ray)!;close(pixel[0],x);close(pixel[1],y);
    const back=zeroDistortionCameraRay(out,pixel)!;close(back[0],ray[0]);close(back[1],ray[1]);
    assert.equal(out.geometry!.pinhole!==null,rotation===0&&!mirror);neutral(out);
  });
}
test("upright rotation metadata alone never rotates already unrotated pixels",()=>{
  const a=fixture(),b=fixture();a.image.rotationDegreesToUpright=0;
  assert.deepEqual(projectCameraRay(qualifyAndroidVideoCalibration(a,current),[.1,.2,1]),projectCameraRay(qualifyAndroidVideoCalibration(b,current),[.1,.2,1]));
});
test("nonzero radial model is preserved, never promoted as undistorted pinhole or guessed inverse",()=>{
  const input=fixture();input.result.distortion=[.2,0,0,0,0];const out=qualifyAndroidVideoCalibration(input,current);
  assert.equal(out.status,"candidate");assert.equal(out.geometry!.pinhole,null);assert.equal(zeroDistortionCameraRay(out,[2,3]),null);
  const value=projectCameraRay(out,[1,0,1])!;close(value[0],299.5);close(value[1],69.5);neutral(out);
});
test("tangential coefficient order follows Android k1,k2,k3,p1,p2",()=>{
  const input=fixture();input.result.distortion=[0,0,0,.1,0];const out=qualifyAndroidVideoCalibration(input,current);
  const value=projectCameraRay(out,[1,0,1])!;close(value[0],(820.3-21.5)/3);close(value[1],86.5);
});
const unsupported: Array<[string,(value:ReturnType<typeof fixture>)=>void]> = [
  ["ACTIVE/PRE mismatch",v=>v.characteristics.activeArray=[0,0,638,478]],
  ["nonzero sensor rectangle origin has no implicit local/absolute bridge",v=>{v.characteristics.activeArray=[2,2,642,482];v.characteristics.preCorrectionActiveArray=[2,2,642,482];}],
  ["default identity is not supplied mapping",v=>v.image.sensorToBufferProvenance="default-interface-matrix"],
  ["FAST correction cannot be equated to raw intrinsics",v=>v.result.distortionCorrectionMode="FAST"],
  ["digital crop",v=>v.result.cropRegion=[20,20,620,460]],
  ["zoom",v=>v.result.zoomRatio=2], ["maximum pixel mode",v=>v.result.pixelMode="MAXIMUM_RESOLUTION"],
  ["rotate-and-crop",v=>v.result.rotateAndCrop="AUTO"], ["EIS",v=>v.result.videoStabilization="ON"],
  ["OIS",v=>v.result.opticalStabilization="ON"], ["extension",v=>v.result.extensionMode="HDR"],
  ["already rotated buffer",v=>v.image.rotationAppliedToPixels=true], ["unknown source mirror",v=>(v.image as unknown as Record<string,unknown>).mirroringAppliedToPixels=null],
  ["projective matrix",v=>v.image.sensorToBuffer[6]=.1], ["implicit sensor reflection",v=>v.image.sensorToBuffer[0]=-1],
  ["noninteger nearest raster",v=>v.sampling.width=199], ["unknown resampler",v=>v.sampling.kind="bilinear-assumed"],
  ["physical optical mismatch",v=>v.characteristics.opticalEpoch="old"],
  ["result timestamp mismatch",v=>v.result.sensorTimestampNs="1234567890123456788"],
  ["result frame mismatch",v=>v.result.scope.frameEpoch="1"]
];
for(const [name,change]of unsupported)test(name+" remains unknown",()=>{
  const input=fixture();change(input);const out=qualifyAndroidVideoCalibration(input,current);assert.equal(out.status,"unknown");assert.equal(out.geometry,null);neutral(out);
});
test("missing current lifecycle and legacy current capture events stay unknown",()=>{
  assert.equal(qualifyAndroidVideoCalibration({protocol:"walkthu-android-capture-v1",intrinsics:null},current).status,"unknown");
  const input=fixture();const old=structuredClone(current);old.sessionEpoch="retired";
  assert.equal(qualifyAndroidVideoCalibration(input,old).status,"unknown");
});
for(const reference of ["PRIMARY_CAMERA","UNDEFINED","AUTOMOTIVE","GYROSCOPE","unrecognised"])
  test(`lens pose reference${reference} cannot authorize camera-IMU extrinsics`,()=>{
    const input=fixture();input.characteristics.lensPoseReference=reference;const out=qualifyAndroidVideoCalibration(input,current);
    assert.equal(out.status,"candidate");neutral(out);
    if(reference==="UNDEFINED")assert.match(out.lensPoseInterpretation,/default/);
    if(reference==="PRIMARY_CAMERA")assert.match(out.lensPoseInterpretation,/not-imu/);
  });
test("supplied numeric native pose-reference enum stays raw and uninterpreted",()=>{
  const input=fixture();(input.characteristics as unknown as Record<string,unknown>).lensPoseReference=0;
  const out=qualifyAndroidVideoCalibration(input,current);assert.equal(out.status,"candidate");
  assert.equal((out.raw!.lensPose as {reference:unknown}).reference,0);assert.match(out.lensPoseInterpretation,/unknown-reference/);neutral(out);
});
const malformed: Array<[string,(value:ReturnType<typeof fixture>)=>void]> = [
  ["nonfinite focal",v=>v.result.intrinsics[0]=NaN], ["negative focal",v=>v.result.intrinsics[1]=-1],
  ["invalid source ns",v=>v.scope.sourceClock.value="1.5"], ["short K",v=>v.result.intrinsics=[1,2]],
  ["empty crop",v=>v.image.cropRect=[0,0,0,10]], ["oversized dimension",v=>v.image.width=1e12],
  ["overflow projection",v=>{v.result.intrinsics[0]=1e308;}],
  ["non-data mode",v=>(v.result as unknown as Record<string,unknown>).distortionCorrectionMode={cyclic:null}],
  ["getter metadata",v=>Object.defineProperty(v.image,"width",{get(){throw new Error("must-not-execute");}})]
];
for(const[name,change]of malformed)test(name+" fails closed",()=>{const input=fixture();change(input);const out=qualifyAndroidVideoCalibration(input,current);assert.equal(out.status,"failed");assert.equal(out.geometry,null);neutral(out);});
test("caller mutation and cyclic extras cannot change frozen owned provenance",()=>{
  const input=fixture();(input as unknown as Record<string,unknown>).extra=input;const out=qualifyAndroidVideoCalibration(input,current);
  input.result.intrinsics[0]=99;input.scope.sourceClock.value="0";assert.equal((out.raw!.intrinsics as number[])[0],500);
  assert.equal((out.raw!.scope as typeof current).sourceClock.value,current.sourceClock.value);
  assert.throws(()=>{out.geometry!.distortion[0]=9;},TypeError);assert.doesNotThrow(()=>JSON.stringify(out));
});
test("nonfinite ray/pixel or projective overflow cannot yield plausible geometry",()=>{
  const out=qualifyAndroidVideoCalibration(fixture(),current);
  for(const ray of [[0,0,0],[0,0,-1],[NaN,0,1],[1e308,1e308,1e-308]])assert.equal(projectCameraRay(out,ray),null);
  assert.equal(zeroDistortionCameraRay(out,[Infinity,1]),null);
});

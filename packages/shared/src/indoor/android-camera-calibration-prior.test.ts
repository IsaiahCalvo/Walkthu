import { describe, expect, it } from "vitest";
import { deriveDeclaredCamera2CalibrationPrior } from "./android-camera-calibration-prior";
import type { DeclaredCamera2Calibration } from "./android-camera-calibration-prior";
import type { AndroidCaptureOwner } from "./android-capture-qualification";

// Authored API-shaped inputs, not phone observations or backend execution proof.
function current(): AndroidCaptureOwner {
  return { sessionEpoch:"session",cameraBindingEpoch:"camera",frameId:"image",frameEpoch:"1",opticalFrameId:"logical-output",opticalEpoch:"1",
    sourceClock:{id:"android-camera-imageinfo",epoch:"session",value:"1000000000123456789",unit:"ns",semantics:"api-image-timestamp"},
    sensorRegistrationEpoch:"sensors",accelerometerRegistrationId:"accel",gyroscopeRegistrationId:"gyro" };
}
function declared(): DeclaredCamera2Calibration {
  const c=current();return {kind:"experimental-camera2-logical-calibration-prior/v1",declarationId:"authored-explicit-opt-in",
    sessionEpoch:c.sessionEpoch,cameraBindingEpoch:c.cameraBindingEpoch,opticalFrameId:c.opticalFrameId,opticalEpoch:c.opticalEpoch,
    model:"pinhole-approximation",cropCoordinates:"selected-array-local",assumeLogicalIntrinsicsApplyToCurrentOpticalOutput:true,
    assumeReportedCropAndCenteredStreamScaling:true,assumeNoUnreportedMirrorOrWarp:true,acceptUnmeasuredProcessingResiduals:true,
    allowNonintegerNearestGridApproximation:false};
}
function fixture() {
  const c=current();return {protocol:"walkthu-android-capture-v1",kind:"camera-frame-candidate",...c,observationOrdinal:100,
    sourceClock:{...c.sourceClock,timestampSource:"api-reported-realtime"},
    receiptClock:{id:"android-elapsed-realtime",epoch:c.sessionEpoch,value:"1000000000124456789",unit:"ns",semantics:"receipt-only"},
    sensorMetadata:{registrationEpoch:"sensors",sensors:[
      {registrationId:"accel",registrationEpoch:"sensors",typeRaw:1,registered:true,registrationState:"requested",observationState:"unknown",vectorFrame:"android-sensor-device",clockFamily:"android-elapsed-realtime-ns"},
      {registrationId:"gyro",registrationEpoch:"sensors",typeRaw:4,registered:true,registrationState:"requested",observationState:"unknown",vectorFrame:"android-sensor-device",clockFamily:"android-elapsed-realtime-ns"}]},
    rawCameraCharacteristics:{source:"Camera2CameraInfo.getCameraCharacteristic-at-logical-camera-bind",scope:"logical-camera-info;physical-lens-characteristics-binding-unknown",
      activeArrayRect:[0,0,640,480],preCorrectionActiveArrayRect:[0,0,640,480],timestampSourceRaw:1,lensPoseReferenceRaw:1,
      physicalCharacteristicsMatch:null,readBeforeElapsedRealtimeNs:"10",readAfterElapsedRealtimeNs:"11",readClockSemantics:"native-processing-bracket-not-acquisition"},
    captureResultMatched:true,captureResultFrameNumber:"42",captureResult:{sensorTimestampNs:c.sourceClock.value,
      androidLensIntrinsicCalibration:[500,510,320,240,0],androidLensDistortion:[0,0,0,0,0] as number[]|null,cropRegion:[0,0,640,480],
      poseSource:"capture-result",poseRotationXyzw:[0,0,0,1],poseTranslationMetersDeviceAxes:[0,0,0],
      distortionCorrectionModeRaw:0 as number|null,sensorPixelModeRaw:0 as number|null,zoomRatioRaw:1 as number|null,
      rotateAndCropModeRaw:0 as number|null,videoStabilizationModeRaw:0 as number|null,opticalStabilizationModeRaw:0 as number|null,
      extensionModeRaw:null,extensionRequestedByModule:false},
    sourceDimensions:[640,480],cropRect:[0,0,640,480],sourceRowStride:640,sourcePixelStride:1,rotationDegreesToUpright:90,
    rotationAppliedToPixels:false,mirroring:"unknown",outputWidth:160,outputHeight:120,outputRowStride:160,format:"gray8",
    pixelTransform:"sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation",
    sensorToBufferTransformMatrix:[1,0,0,0,1,0,0,0,1],matrixPopulationEvidence:null};
}
const derive=(f=fixture(),d=declared())=>deriveDeclaredCamera2CalibrationPrior(f,current(),d);

describe("explicit logical Camera2 calibration priors",()=>{
  it("returns a usable real pinhole model while strict qualification remains unknown",()=>{
    const o=derive();expect(o.status).toBe("experimental-prior");expect(o.calibration?.camera).toEqual({camera_type:"pinhole",intrinsics:{fx:125,fy:127.5,cx:79.375,cy:59.375}});
    expect(o.strictCapture.geometry?.geometry).toBeNull();expect(o.qualifiedIntrinsics).toBeNull();
    expect(o.automaticFallback).toBe(false);expect(o.estimatorAdmission).toBe(false);expect(o.sourceQualifiedHardware).toBe(false);
    for(const v of [o.cameraToImu,o.clockMappingErrorNs,o.sourceToSessionMapping,o.physicalProjectionErrorPx,o.nativeHardwareQualification,o.metricPose,o.walkingHeadingRad])expect(v).toBeNull();
  });
  it("does not select a declared prior automatically or create one from absent opt-in",()=>{
    const o=deriveDeclaredCamera2CalibrationPrior(fixture(),current(),null);expect(o.status).toBe("unknown");expect(o.calibration).toBeNull();
  });
  for(const key of ["assumeLogicalIntrinsicsApplyToCurrentOpticalOutput","assumeReportedCropAndCenteredStreamScaling","assumeNoUnreportedMirrorOrWarp","acceptUnmeasuredProcessingResiduals"] as const)
    it(`requires explicit ${key}`,()=>{
      const d=declared();Object.defineProperty(d,key,{value:false});expect(derive(fixture(),d).status).toBe("unknown");
    });
  it("uses same-frame reported digital crop before actual stream scaling",()=>{
    const f=fixture();f.captureResult.cropRegion=[100,60,500,360];const o=derive(f);
    expect(o.calibration?.camera.intrinsics).toEqual({fx:200,fy:204,cx:87.375,cy:71.375});expect(o.derivation?.streamScale).toBe(1.6);
  });
  it("adds the stream aspect-ratio center crop, not an invented CameraX identity",()=>{
    const f=fixture();f.sourceDimensions=[320,180];f.sourceRowStride=320;f.cropRect=[0,0,320,180];f.outputWidth=80;f.outputHeight=45;f.outputRowStride=80;
    const o=derive(f);expect(o.derivation?.assumedStreamCrop).toEqual([0,60,640,420]);
    expect(o.calibration?.camera.intrinsics).toEqual({fx:62.5,fy:63.75,cx:39.375,cy:21.875});
    expect(o.derivation?.rawSensorToBufferMatrixUsed).toBe(false);expect(o.strictCapture.geometry?.status).toBe("unknown");
  });
  it("composes ImageProxy crop and the exact even-factor floor-nearest centers",()=>{
    const f=fixture();f.cropRect=[20,30,620,450];f.outputWidth=150;f.outputHeight=105;f.outputRowStride=150;
    const o=derive(f);expect(o.derivation?.sourceEdgeAtOutputZero).toEqual([22.5,32.5]);
    expect(o.calibration?.camera.intrinsics.cx).toBe(74.375);expect(o.calibration?.camera.intrinsics.cy).toBe(51.875);
  });
  it("retains exact odd-factor centers and ignores upright metadata for unrotated pixels",()=>{
    const f=fixture();f.sourceDimensions=[480,360];f.sourceRowStride=480;f.cropRect=[0,0,480,360];
    const o=derive(f);expect(o.calibration?.camera.intrinsics.cx).toBe(79.5);expect(o.calibration?.camera.intrinsics.cy).toBe(59.5);
    f.rotationDegreesToUpright=0;expect(derive(f).calibration).toEqual(o.calibration);
  });
  it("declares both nonzero-origin crop conventions rather than silently selecting one",()=>{
    const f=fixture();f.rawCameraCharacteristics.preCorrectionActiveArrayRect=[10,20,650,500];f.rawCameraCharacteristics.activeArrayRect=[10,20,650,500];
    const local=derive(f);const d=declared();d.cropCoordinates="pixel-array-absolute";f.captureResult.cropRegion=[10,20,650,500];
    expect(derive(f,d).calibration?.camera).toEqual(local.calibration?.camera);
    expect(derive(f,d).derivation?.preToCropOffset).toEqual([10,20]);
  });
  it("shows PRE-to-ACTIVE origin adjustment only as part of the declared processed model",()=>{
    const f=fixture();f.captureResult.distortionCorrectionModeRaw=1;f.rawCameraCharacteristics.activeArrayRect=[10,20,630,460];f.captureResult.cropRegion=[0,0,620,440];
    const o=derive(f);expect(o.status).toBe("experimental-prior");expect(o.derivation?.preToCropOffset).toEqual([-10,-20]);
    expect(o.unresolvedAssumptions).toContain("logical-result-intrinsics-apply-to-current-physical-lens-unverified");
  });
  it("does not derive the prior from an unverified raw sensor-to-buffer matrix",()=>{
    const f=fixture(),a=derive(f);f.sensorToBufferTransformMatrix=[2,0,50,0,2,60,0,0,1];
    expect(derive(f).calibration).toEqual(a.calibration);expect(derive(f).strictCapture.raw?.sensorToBufferTransformMatrix).toEqual(f.sensorToBufferTransformMatrix);
  });
  it("keeps observed stabilization and missing mode values as unmeasured residuals",()=>{
    const f=fixture();f.captureResult.distortionCorrectionModeRaw=null;f.captureResult.zoomRatioRaw=null;f.captureResult.sensorPixelModeRaw=null;
    f.captureResult.opticalStabilizationModeRaw=1;f.captureResult.videoStabilizationModeRaw=1;
    const o=derive(f);expect(o.status).toBe("experimental-prior");expect(o.derivation?.observedProcessing.opticalStabilizationModeRaw).toBe(1);
    expect(o.unresolvedAssumptions).toContain("stabilization-extensions-focus-and-processing-residual-errors-unmeasured");expect(o.physicalProjectionErrorPx).toBeNull();
  });
  it("never promotes ignored distortion in a declared pinhole approximation",()=>{
    const f=fixture();f.captureResult.androidLensDistortion=[.1,.2,.3,.04,.05];const o=derive(f);
    expect(o.calibration?.camera.camera_type).toBe("pinhole");expect(o.derivation?.rawDistortion).toEqual([.1,.2,.3,.04,.05]);
    expect(o.unresolvedAssumptions).toContain("pinhole-distortion-residual-unmeasured-even-when-raw-coefficients-exist");expect(o.strictCapture.geometry?.geometry).toBeNull();
  });
  it("maps Android Brown coefficient order into the real Basalt rational radtan8 subset",()=>{
    const f=fixture(),d=declared();d.model="brown-conrady-off";f.captureResult.androidLensDistortion=[.1,.2,.3,.04,.05];
    const o=derive(f,d),c=o.calibration!.camera;expect(c.camera_type).toBe("pinhole-radtan8");
    expect(c.intrinsics).toEqual({fx:125,fy:127.5,cx:79.375,cy:59.375,k1:.1,k2:.2,p1:.04,p2:.05,k3:.3,k4:0,k5:0,k6:0,rpmax:-1});
    // Independent numeric evaluation at x=.2,y=-.1 of the cited Android/Basalt formulas.
    const p=c.intrinsics,x=.2,y=-.1,r2=x*x+y*y;
    const radial=1+p.k1!*r2+p.k2!*r2*r2+p.k3!*r2*r2*r2;
    const u=p.fx*(x*radial+2*p.p1!*x*y+p.p2!*(r2+2*x*x))+p.cx;
    const v=p.fy*(y*radial+2*p.p2!*x*y+p.p1!*(r2+2*y*y))+p.cy;
    expect(u).toBeCloseTo(105.1259375,10);expect(v).toBeCloseTo(46.656396875,10);
  });
  it("uses genuine pinhole for the zero-distortion OFF subset, never double-sphere",()=>{
    const d=declared();d.model="brown-conrady-off";expect(derive(fixture(),d).calibration?.camera.camera_type).toBe("pinhole");
  });
  for(const correction of [1,2,null])it(`does not apply raw Brown correction twice for mode ${correction}`,()=>{
    const f=fixture(),d=declared();d.model="brown-conrady-off";f.captureResult.distortionCorrectionModeRaw=correction;
    expect(derive(f,d).reason).toBe("brown-conrady-requires-observed-OFF-mode");
  });
  it("requires raw coefficients for the OFF Brown model",()=>{
    const f=fixture(),d=declared();d.model="brown-conrady-off";f.captureResult.androidLensDistortion=null;
    expect(derive(f,d).status).toBe("unknown");
  });
  it("requires an explicit noninteger sampling approximation and preserves the exact other axis",()=>{
    const f=fixture();f.cropRect=[0,0,639,480];expect(derive(f).reason).toBe("nonuniform-nearest-grid-needs-explicit-approximation");
    const d=declared();d.allowNonintegerNearestGridApproximation=true;const o=derive(f,d);
    expect(o.status).toBe("experimental-prior");expect(o.derivation?.samplingModel).toBe("declared-continuous-grid-approximation");
    expect(o.derivation?.sourceEdgeAtOutputZero).toEqual([639/160/2,2.5]);expect(o.calibration?.camera.intrinsics.cy).toBe(59.375);
  });
  it("provides an owned immutable opt-in identity and a restart key that changes with calibration",()=>{
    const f=fixture(),d=declared(),a=derive(f,d);f.captureResult.androidLensIntrinsicCalibration[0]=600;d.declarationId="another";
    expect(a.calibration?.camera.intrinsics.fx).toBe(125);expect(a.declaration?.declarationId).toBe("authored-explicit-opt-in");
    expect(derive(f,d).calibration?.restartKey).not.toBe(a.calibration?.restartKey);expect(Object.isFrozen(a.calibration?.camera.intrinsics)).toBe(true);
  });
});

describe("prior abstention and malformed contracts",()=>{
  it("never drops a nonzero skew unsupported by the actual Basalt models",()=>{
    const f=fixture();f.captureResult.androidLensIntrinsicCalibration[4]=.001;expect(derive(f).reason).toBe("basalt-pinhole-models-do-not-support-skew");
  });
  for(const mode of ["zoom","pixel-mode","rotate-crop"] as const)it(`abstains from known unsupported ${mode}`,()=>{
    const f=fixture();if(mode==="zoom")f.captureResult.zoomRatioRaw=2;if(mode==="pixel-mode")f.captureResult.sensorPixelModeRaw=1;if(mode==="rotate-crop")f.captureResult.rotateAndCropModeRaw=1;
    expect(derive(f).status).toBe("unknown");expect(derive(f).calibration).toBeNull();
  });
  it("does not replace missing K using dimensions, a generic FOV or another seed",()=>{
    const f=fixture();Reflect.deleteProperty(f.captureResult,"androidLensIntrinsicCalibration");expect(derive(f).status).toBe("unknown");expect(derive(f).calibration).toBeNull();
  });
  it("requires current exact matched frame and scoped opt-in",()=>{
    const f=fixture();f.captureResult.sensorTimestampNs="1000000000123456790";expect(derive(f).status).toBe("failed");
    const d=declared();d.opticalEpoch="old";expect(derive(fixture(),d).reason).toBe("declaration-not-current-optical-scope");
  });
  it("rejects an out-of-basis crop rather than guessing its convention",()=>{
    const f=fixture();f.captureResult.cropRegion=[0,0,650,480];expect(derive(f).reason).toBe("reported-crop-outside-declared-array-basis");
  });
  it("rejects an upsampling contradiction with the actual native sampler",()=>{
    const f=fixture();f.cropRect=[0,0,100,100];expect(derive(f).reason).toBe("native-nearest-sampler-does-not-upsample");
  });
  it("rejects nonfinite derived model arithmetic",()=>{
    const f=fixture();f.captureResult.androidLensIntrinsicCalibration[0]=Number.MIN_VALUE;expect(derive(f).status).toBe("failed");
  });
  it("does not invoke a declaration accessor",()=>{
    const d=declared();let reads=0;Object.defineProperty(d,"declarationId",{get(){reads++;throw new Error("must not execute");}});
    expect(derive(fixture(),d).status).toBe("failed");expect(reads).toBe(0);
  });
});

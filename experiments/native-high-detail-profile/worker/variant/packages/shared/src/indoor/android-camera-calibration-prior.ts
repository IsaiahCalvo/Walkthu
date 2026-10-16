/** Original MIT; see android-camera-calibration-prior.LICENSE. An opted-in model, never qualified K. */
import { qualifyAndroidCaptureFrame } from "./android-capture-qualification";
import type { AndroidCaptureOwner, AndroidCaptureQualification } from "./android-capture-qualification";

export type DeclaredCamera2Calibration = {
  kind: "experimental-camera2-logical-calibration-prior/v1";
  declarationId: string;
  sessionEpoch: string; cameraBindingEpoch: string; opticalFrameId: string; opticalEpoch: string;
  model: "pinhole-approximation" | "brown-conrady-off";
  /** Camera2 crop coordinates must be declared explicitly when array origins differ. */
  cropCoordinates: "selected-array-local" | "pixel-array-absolute";
  assumeLogicalIntrinsicsApplyToCurrentOpticalOutput: true;
  assumeReportedCropAndCenteredStreamScaling: true;
  assumeNoUnreportedMirrorOrWarp: true;
  acceptUnmeasuredProcessingResiduals: true;
  allowNonintegerNearestGridApproximation: boolean;
};
export type DeclaredBasaltCamera = {
  camera_type: "pinhole" | "pinhole-radtan8";
  intrinsics: { fx: number; fy: number; cx: number; cy: number;
    k1?: number; k2?: number; p1?: number; p2?: number; k3?: number; k4?: number; k5?: number; k6?: number; rpmax?: number };
};
export type DeclaredCamera2CalibrationPrior = {
  status: "experimental-prior" | "unknown" | "failed"; reason: string;
  declaration: DeclaredCamera2Calibration | null;
  scope: AndroidCaptureOwner | null;
  strictCapture: AndroidCaptureQualification;
  calibration: { camera: DeclaredBasaltCamera; resolution: readonly [number,number];
    pixelConvention: "integer-output-pixel-centers"; restartKey: string;
    requiresRestartOnCalibrationChange: true } | null;
  derivation: { reportedCrop: readonly number[]; assumedStreamCrop: readonly number[];
    streamScale: number; preToCropOffset: readonly [number,number]; sourceBufferCrop: readonly number[];
    nearestFactors: readonly [number,number]; sourceEdgeAtOutputZero: readonly [number,number];
    samplingModel: "exact-integer-floor-nearest" | "declared-continuous-grid-approximation";
    rawSensorToBufferMatrixUsed: false; rawDistortion: readonly number[] | null;
    observedProcessing: Record<string,unknown> } | null;
  unresolvedAssumptions: readonly string[];
  automaticFallback: false; qualifiedIntrinsics: null; cameraToImu: null;
  sourceToSessionMapping: null; clockMappingErrorNs: null; physicalProjectionErrorPx: null;
  nativeHardwareQualification: null; estimatorAdmission: false; sourceQualifiedHardware: false;
  metricPose: null; walkingHeadingRad: null;
};
class Invalid extends Error {}
class Missing extends Error {}
type Data = Record<string,unknown>;
function object(value: unknown): Data {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype,null].includes(Object.getPrototypeOf(value))) throw new Invalid("non-data-declaration");
  return value as Data;
}
function own(value: unknown, key: string): unknown {
  const p = Object.getOwnPropertyDescriptor(object(value),key);
  if (p && !("value" in p)) throw new Invalid("accessor-declaration");
  return p?.value ?? null;
}
function text(value: unknown): string {
  if (typeof value !== "string" || value.length < 1 || value.length > 256) throw new Invalid("declaration-string-bound");
  return value;
}
function finite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Invalid("nonfinite-prior-arithmetic");
  return value;
}
function tuple(value: unknown, length: number): number[] {
  if (value === null) throw new Missing("raw-calibration-field-unavailable");
  if (!Array.isArray(value) || value.length !== length) throw new Invalid("raw-calibration-tuple");
  return Array.from({length},(_,i) => {
    const p = Object.getOwnPropertyDescriptor(value,String(i));
    if (!p || !("value" in p)) throw new Invalid("non-data-calibration-array");
    return finite(p.value);
  });
}
function rect(value: unknown): number[] {
  const a = tuple(value,4);
  if (!a.every(Number.isSafeInteger) || a.some(n=>n<0 || n>65536) || a[2]<=a[0] || a[3]<=a[1]) throw new Invalid("invalid-calibration-rectangle");
  return a;
}
function freeze<T>(value:T):T {
  if (value !== null && typeof value === "object") { for (const v of Object.values(value)) freeze(v); Object.freeze(value); }
  return value;
}
function declaration(value: unknown): DeclaredCamera2Calibration {
  if (value === null || value === undefined) throw new Missing("explicit-declaration-required");
  if (own(value,"kind")!=="experimental-camera2-logical-calibration-prior/v1") throw new Missing("unsupported-prior-declaration");
  const model=own(value,"model"), cropCoordinates=own(value,"cropCoordinates");
  if (!["pinhole-approximation","brown-conrady-off"].includes(model as string) ||
      !["selected-array-local","pixel-array-absolute"].includes(cropCoordinates as string)) throw new Missing("unsupported-declared-camera-model");
  for (const key of ["assumeLogicalIntrinsicsApplyToCurrentOpticalOutput","assumeReportedCropAndCenteredStreamScaling",
    "assumeNoUnreportedMirrorOrWarp","acceptUnmeasuredProcessingResiduals"]) {
    if (own(value,key)!==true) throw new Missing("explicit-assumption-required:"+key);
  }
  const approximate=own(value,"allowNonintegerNearestGridApproximation");
  if (typeof approximate!=="boolean") throw new Invalid("grid-approximation-policy-required");
  return { kind:"experimental-camera2-logical-calibration-prior/v1",declarationId:text(own(value,"declarationId")),
    sessionEpoch:text(own(value,"sessionEpoch")),cameraBindingEpoch:text(own(value,"cameraBindingEpoch")),
    opticalFrameId:text(own(value,"opticalFrameId")),opticalEpoch:text(own(value,"opticalEpoch")),
    model:model as DeclaredCamera2Calibration["model"],cropCoordinates:cropCoordinates as DeclaredCamera2Calibration["cropCoordinates"],
    assumeLogicalIntrinsicsApplyToCurrentOpticalOutput:true,assumeReportedCropAndCenteredStreamScaling:true,
    assumeNoUnreportedMirrorOrWarp:true,acceptUnmeasuredProcessingResiduals:true,allowNonintegerNearestGridApproximation:approximate };
}

/** Returns a usable camera model only after explicit experimental opt-in.
 * Same-frame metadata supplies numbers; logical-lens/processing correspondence remains an assumption.
 * Nothing here supplies camera–IMU extrinsics, a clock mapping, or estimator/physical authority.
 */
export function deriveDeclaredCamera2CalibrationPrior(event: unknown, current: unknown, declared: unknown): DeclaredCamera2CalibrationPrior {
  const capture=qualifyAndroidCaptureFrame(event,current);
  const out:DeclaredCamera2CalibrationPrior={status:"unknown",reason:"explicit-declaration-required",declaration:null,scope:capture.scope,
    strictCapture:capture,calibration:null,derivation:null,unresolvedAssumptions:[],automaticFallback:false,qualifiedIntrinsics:null,
    cameraToImu:null,sourceToSessionMapping:null,clockMappingErrorNs:null,physicalProjectionErrorPx:null,nativeHardwareQualification:null,
    estimatorAdmission:false,sourceQualifiedHardware:false,metricPose:null,walkingHeadingRad:null};
  try {
    const d=declaration(declared);out.declaration=d;
    if (capture.status==="failed") throw new Invalid("invalid-native-capture:"+capture.reason);
    if (!capture.scope || !capture.binding || !capture.raw) throw new Missing("owned-matched-frame-metadata-unavailable");
    const scope=capture.scope;
    for (const key of ["sessionEpoch","cameraBindingEpoch","opticalFrameId","opticalEpoch"] as const) {
      if(d[key]!==scope[key]) throw new Missing("declaration-not-current-optical-scope");
    }
    const raw=capture.raw,result=object(raw.captureResult),characteristics=raw.rawCameraCharacteristics===null?null:object(raw.rawCameraCharacteristics);
    if (!characteristics) throw new Missing("logical-array-metadata-unavailable");
    const pre=rect(characteristics.preCorrectionActiveArrayRect),active=rect(characteristics.activeArrayRect);
    const [fx,fy,cx,cy,skew]=tuple(result.androidLensIntrinsicCalibration,5);
    if(fx<=0 || fy<=0) throw new Invalid("nonpositive-prior-focal-length");
    if(skew!==0) throw new Missing("basalt-pinhole-models-do-not-support-skew");
    // Known incompatible modes are not overridden by the experimental declaration.
    if(result.sensorPixelModeRaw!==null && result.sensorPixelModeRaw!==0) throw new Missing("maximum-resolution-array-bridge-unavailable");
    if(result.rotateAndCropModeRaw!==null && result.rotateAndCropModeRaw!==0) throw new Missing("rotate-and-crop-model-unsupported");
    if(result.zoomRatioRaw!==null && result.zoomRatioRaw!==1) throw new Missing("nonunit-zoom-ratio-coordinate-model-unsupported");
    if(raw.mirroring!=="unknown" && raw.mirroring!=="unmirrored") throw new Missing("reported-mirror-operation-unsupported");
    const correction=result.distortionCorrectionModeRaw;
    if(correction!==null && ![0,1,2].includes(correction as number)) throw new Missing("unsupported-distortion-correction-mode");
    if(d.model==="brown-conrady-off" && correction!==0) throw new Missing("brown-conrady-requires-observed-OFF-mode");
    const distortion=result.androidLensDistortion===null?null:tuple(result.androidLensDistortion,5);
    if(d.model==="brown-conrady-off" && distortion===null) throw new Missing("OFF-distortion-coefficients-unavailable");
    // OFF crop is PRE-local; processed crop is ACTIVE-local. Unknown mode is explicitly
    // treated as processed by the opt-in pinhole approximation, never source-qualified.
    const selected=correction===0?pre:active;
    const reported=rect(result.cropRegion),cw=reported[2]-reported[0],ch=reported[3]-reported[1];
    const left=d.cropCoordinates==="pixel-array-absolute"?selected[0]:0;
    const top=d.cropCoordinates==="pixel-array-absolute"?selected[1]:0;
    if(reported[0]<left || reported[1]<top || reported[2]>left+selected[2]-selected[0] || reported[3]>top+selected[3]-selected[1]) throw new Invalid("reported-crop-outside-declared-array-basis");
    const [width,height]=tuple(raw.sourceDimensions,2), crop=rect(raw.cropRect);
    const scale=finite(Math.max(width/cw,height/ch));
    const usedWidth=finite(width/scale),usedHeight=finite(height/scale);
    const streamLeft=finite(reported[0]+(cw-usedWidth)/2),streamTop=finite(reported[1]+(ch-usedHeight)/2);
    const stream=[streamLeft,streamTop,finite(streamLeft+usedWidth),finite(streamTop+usedHeight)];
    // K is PRE-local pixel-edge coordinates. Translate into the explicitly declared crop basis.
    const dx=d.cropCoordinates==="pixel-array-absolute"?pre[0]:pre[0]-selected[0];
    const dy=d.cropCoordinates==="pixel-array-absolute"?pre[1]:pre[1]-selected[1];
    const ow=finite(raw.outputWidth),oh=finite(raw.outputHeight),qx=finite((crop[2]-crop[0])/ow),qy=finite((crop[3]-crop[1])/oh);
    if(qx<1 || qy<1) throw new Invalid("native-nearest-sampler-does-not-upsample");
    const integerX=Number.isInteger(qx),integerY=Number.isInteger(qy),exact=integerX&&integerY;
    if(!exact && !d.allowNonintegerNearestGridApproximation) throw new Missing("nonuniform-nearest-grid-needs-explicit-approximation");
    const zeroX=finite(crop[0]+(integerX?Math.floor(qx/2)+.5:qx/2));
    const zeroY=finite(crop[1]+(integerY?Math.floor(qy/2)+.5:qy/2));
    const intrinsics:DeclaredBasaltCamera["intrinsics"]={fx:finite(scale*fx/qx),fy:finite(scale*fy/qy),
      cx:finite((scale*(cx+dx-streamLeft)-zeroX)/qx),cy:finite((scale*(cy+dy-streamTop)-zeroY)/qy)};
    if(intrinsics.fx<=0 || intrinsics.fy<=0) throw new Invalid("underflowed-prior-focal-length");
    finite(1/intrinsics.fx);finite(1/intrinsics.fy);finite(intrinsics.cx/intrinsics.fx);finite(intrinsics.cy/intrinsics.fy);
    const camera:DeclaredBasaltCamera={camera_type:"pinhole",intrinsics};
    if(d.model==="brown-conrady-off" && distortion!.some(n=>n!==0)) {
      camera.camera_type="pinhole-radtan8";
      const [k1,k2,k3,p1,p2]=distortion!;
      Object.assign(intrinsics,{k1,k2,p1,p2,k3,k4:0,k5:0,k6:0,
        // The actual backend computes its numerical projection domain; no physical domain is certified here.
        rpmax:-1});
    }
    const observedProcessing:Data={distortionCorrectionModeRaw:correction,sensorPixelModeRaw:result.sensorPixelModeRaw,
      zoomRatioRaw:result.zoomRatioRaw,rotateAndCropModeRaw:result.rotateAndCropModeRaw,
      videoStabilizationModeRaw:result.videoStabilizationModeRaw,opticalStabilizationModeRaw:result.opticalStabilizationModeRaw,
      extensionModeRaw:result.extensionModeRaw,extensionRequestedByModule:result.extensionRequestedByModule,
      mirroring:raw.mirroring,matrixPopulationEvidence:raw.matrixPopulationEvidence,physicalCharacteristicsMatch:characteristics.physicalCharacteristicsMatch};
    out.derivation={reportedCrop:reported,assumedStreamCrop:stream,streamScale:scale,preToCropOffset:[dx,dy],sourceBufferCrop:crop,
      nearestFactors:[qx,qy],sourceEdgeAtOutputZero:[zeroX,zeroY],samplingModel:exact?"exact-integer-floor-nearest":"declared-continuous-grid-approximation",
      rawSensorToBufferMatrixUsed:false,rawDistortion:distortion,observedProcessing};
    out.unresolvedAssumptions=["logical-result-intrinsics-apply-to-current-physical-lens-unverified",
      "declared-crop-coordinate-basis-and-centered-stream-scaling-not-observed-per-stream",
      "no-unreported-mirror-warp-or-hardware-crop-rounding-modelled",
      "stabilization-extensions-focus-and-processing-residual-errors-unmeasured",
      "missing-mode-values-are-declared-default-model-assumptions-not-observed-defaults",
      ...(d.model==="pinhole-approximation"?["pinhole-distortion-residual-unmeasured-even-when-raw-coefficients-exist"]:[]),
      ...(!exact?["noninteger-floor-nearest-raster-is-not-an-exact-affine-grid"]:[])];
    const restartKey=JSON.stringify([d.declarationId,d.sessionEpoch,d.cameraBindingEpoch,d.opticalFrameId,d.opticalEpoch,
      camera,ow,oh,stream,crop,observedProcessing]);
    out.calibration={camera,resolution:[ow,oh],pixelConvention:"integer-output-pixel-centers",restartKey,requiresRestartOnCalibrationChange:true};
    out.status="experimental-prior";out.reason="explicit-opt-in-only-logical-camera2-calibration-model";
  } catch(error) {
    out.status=error instanceof Missing?"unknown":"failed";
    out.reason=error instanceof Error?error.message:"unreadable-prior-input";
  }
  return freeze(out);
}

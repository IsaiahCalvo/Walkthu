import { describe, expect, it } from "vitest";
import { deriveFactoryCameraRotation, deriveBoundFactoryCameraRotation, ownFactoryCameraBinding } from "./android-factory-camera-rotation";
import type { FactoryRotationFrame } from "./android-factory-camera-rotation";

function fixture() {
  const current: FactoryRotationFrame = { sessionEpoch: "s", cameraBindingEpoch: "b", opticalFrameId: "o", opticalEpoch: "1",
    frameId: "f", frameEpoch: "2", observationOrdinal: 1, imageTimestampNs: "100", captureResultFrameNumber: "0", cameraToken: "0" };
  const event = {
    protocol: "walkthu-android-capture-v1", kind: "camera-frame-candidate",
    sessionEpoch: "s", cameraBindingEpoch: "b", opticalFrameId: "o", opticalEpoch: "1", frameId: "f", frameEpoch: "2", observationOrdinal: 1,
    captureResultFrameNumber: "0", captureResultMatched: true, opticalContextMatched: true,
    sourceClock: { id: "android-camera-imageinfo", epoch: "s", value: "100", unit: "ns", semantics: "api-image-timestamp" },
    receiptClock: { id: "android-elapsed-realtime", epoch: "s", value: "200", unit: "ns", semantics: "receipt-only" },
    factoryCameraIdentity: { protocol: "walkthu-single-camera-identity/v1", sessionEpoch: "s", cameraBindingEpoch: "b", androidApi: 35,
      availableCapabilitiesRaw: [0, 1], activePhysicalCameraToken: null as string | null, boundCameraToken: "0", characteristicsCameraToken: "0",
      captureSessionDeviceCameraToken: "0", poseReferenceCameraToken: "0", poseResultCameraToken: "0",
      characteristicsSource: "Camera2CameraInfo.getCameraCharacteristic", resultSource: "CameraCaptureSession.device.id+TotalCaptureResult" },
    rawCameraCharacteristics: { lensPoseReferenceSource: "CameraCharacteristics.LENS_POSE_REFERENCE", lensPoseReferenceRaw: 1,
      readBeforeElapsedRealtimeNs: "10", readAfterElapsedRealtimeNs: "20", readClockSemantics: "native-processing-bracket-not-acquisition" },
    captureResult: { sensorTimestampNs: "100", poseSource: "capture-result", poseReference: null,
      poseRotationXyzw: [0, 0, Math.SQRT1_2, Math.SQRT1_2], videoStabilizationModeRaw: 0, opticalStabilizationModeRaw: 0, rotateAndCropModeRaw: 0 },
    rotationAppliedToPixels: false,
    pixelTransform: "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation",
  };
  return { current, event };
}
describe("single-camera factory rotation component", () => {
  it("inverts an asymmetric native-camera rotation and preserves ID/frame zero", () => {
    const { current, event } = fixture(), out = deriveFactoryCameraRotation(event, current);
    expect(out.status).toBe("candidate");
    expect(out.scope?.cameraToken).toBe("0");
    expect(out.scope?.captureResultFrameNumber).toBe("0");
    expect(out.rotation?.cameraToDeviceAxesXyzw[2]).toBeCloseTo(-Math.SQRT1_2, 14);
    expect(out.rotation?.cameraToDeviceAxesXyzw[3]).toBeCloseTo(Math.SQRT1_2, 14);
    expect(out.rotation?.rawDeviceToCameraXyzw).toEqual(event.captureResult.poseRotationXyzw);
  });
  it("owns immutable coefficients independently of callback mutations", () => {
    const { current, event } = fixture(), out = deriveFactoryCameraRotation({ nativeEvent: event }, current);
    event.captureResult.poseRotationXyzw[2] = 7;
    event.factoryCameraIdentity.boundCameraToken = "different";
    expect(out.rotation?.rawDeviceToCameraXyzw[2]).toBe(Math.SQRT1_2);
    expect(out.scope?.cameraToken).toBe("0");
    expect(Object.isFrozen(out.rotation?.rawDeviceToCameraXyzw)).toBe(true);
    expect(Object.isFrozen(out)).toBe(true);
  });
  it("leaves selected-sensor translation, raster axes, time accuracy and physical authority unknown", () => {
    const { current, event } = fixture(), out = deriveFactoryCameraRotation(event, current);
    expect(out).toMatchObject({ status: "candidate", cameraToSelectedImu: null, cameraPositionInBodyM: null, rasterOpticalAxes: null,
      measuredSynchronizationErrorNs: null, physicalUp: null, walkingHeadingRad: null, estimatorAdmission: false, sourceQualifiedHardware: false });
    expect(out.rotation?.physicalErrorBoundRad).toBeNull();
  });
  it("keeps old producers unknown", () => {
    const { current, event } = fixture();
    const { factoryCameraIdentity: omitted, ...old } = event;
    expect(omitted.protocol).toBe("walkthu-single-camera-identity/v1");
    expect(deriveFactoryCameraRotation(old, current)).toMatchObject({ status: "unknown", rotation: null });
  });
  it.each(["sessionEpoch", "cameraBindingEpoch", "opticalFrameId", "opticalEpoch", "frameId", "frameEpoch"] as const)("rejects foreign current %s", key => {
    const { current, event } = fixture();
    expect(deriveFactoryCameraRotation(event, { ...current, [key]: "foreign" }).status).toBe("failed");
  });
  it.each(["characteristicsCameraToken", "captureSessionDeviceCameraToken", "poseReferenceCameraToken", "poseResultCameraToken"] as const)("rejects substituted %s", key => {
    const { current, event } = fixture(); event.factoryCameraIdentity[key] = "foreign";
    expect(deriveFactoryCameraRotation(event, current).status).toBe("failed");
  });
  it.each([0, 2, 3])("does not substitute pose reference %s for GYROSCOPE", reference => {
    const { current, event } = fixture(); event.rawCameraCharacteristics.lensPoseReferenceRaw = reference;
    expect(deriveFactoryCameraRotation(event, current)).toMatchObject({ status: "unknown", rotation: null });
  });
  it("rejects an explicitly logical camera", () => {
    const { current, event } = fixture(); event.factoryCameraIdentity.availableCapabilitiesRaw.push(11);
    expect(deriveFactoryCameraRotation(event, current).reason).toBe("logical-multicamera-unsupported");
  });
  it("does not infer nonlogical from missing capabilities", () => {
    const { current, event } = fixture(); Object.defineProperty(event.factoryCameraIdentity, "availableCapabilitiesRaw", { value: null });
    expect(deriveFactoryCameraRotation(event, current).status).toBe("unknown");
  });
  it("rejects physical-output substitution on the single-camera path", () => {
    const { current, event } = fixture(); event.factoryCameraIdentity.activePhysicalCameraToken = "physical";
    expect(deriveFactoryCameraRotation(event, current).status).toBe("failed");
  });
  it("rejects stale result timestamps without rounding exact integers", () => {
    const { current, event } = fixture(); event.captureResult.sensorTimestampNs = "101";
    expect(deriveFactoryCameraRotation(event, current).reason).toBe("capture-result-timestamp-conflict");
  });
  it("rejects a future characteristics read bracket", () => {
    const { current, event } = fixture(); event.rawCameraCharacteristics.readAfterElapsedRealtimeNs = "201";
    expect(deriveFactoryCameraRotation(event, current).status).toBe("failed");
  });
  it("does not use receipt-only time as acquisition time", () => {
    const { current, event } = fixture(); event.sourceClock.semantics = "receipt-only";
    expect(deriveFactoryCameraRotation(event, current).status).toBe("failed");
  });
  it("refuses unavailable API metadata", () => {
    const { current, event } = fixture(); event.factoryCameraIdentity.androidApi = 27;
    expect(deriveFactoryCameraRotation(event, current).status).toBe("unknown");
  });
  it.each(["videoStabilizationModeRaw", "opticalStabilizationModeRaw", "rotateAndCropModeRaw"] as const)("does not ignore processing %s", key => {
    const { current, event } = fixture(); event.captureResult[key] = 1;
    expect(deriveFactoryCameraRotation(event, current).status).toBe("unknown");
  });
  it.each([[0, 0, 0, 0], [0, 0, 0, 2], [NaN, 0, 0, 1], [0, 0, Infinity, 1], [0, 0, 1]])("rejects malformed quaternion %j", quaternion => {
    const { current, event } = fixture(); event.captureResult.poseRotationXyzw = quaternion;
    expect(deriveFactoryCameraRotation(event, current)).toMatchObject({ status: "failed", rotation: null });
  });
  it("accepts only binary32-sized norm roundoff without turning it into a quality bound", () => {
    const { current, event } = fixture(); event.captureResult.poseRotationXyzw = [0, 0, 0, 1 + 2 ** -23];
    const out = deriveFactoryCameraRotation(event, current);
    expect(out.status).toBe("candidate"); expect(out.rotation?.cameraToDeviceAxesXyzw[3]).toBe(1);
    expect(out.rotation?.physicalErrorBoundRad).toBeNull();
  });
  it("never invokes a metadata accessor", () => {
    const { current, event } = fixture(); let invoked = false;
    Object.defineProperty(event.factoryCameraIdentity, "boundCameraToken", { get() { invoked = true; return "0"; } });
    expect(deriveFactoryCameraRotation(event, current).status).toBe("failed"); expect(invoked).toBe(false);
  });
});

describe("independent factory bind snapshot", () => {
  function bound() {
    const f = fixture();
    const identity = { ...f.event.factoryCameraIdentity, characteristicsReadBeforeElapsedRealtimeNs: "10", characteristicsReadAfterElapsedRealtimeNs: "20",
      lensPoseReferenceRaw: 1, lensPoseReferenceSource: "CameraCharacteristics.LENS_POSE_REFERENCE" };
    const event = { ...f.event, factoryCameraIdentity: identity };
    return { ...f, event, identity, binding: ownFactoryCameraBinding(identity, { ...f.current, receiptElapsedRealtimeNs: "50" }) };
  }
  it("joins the owned bind snapshot without treating a frame as its own bind authority", () => {
    const f = bound();
    expect(deriveBoundFactoryCameraRotation(f.event, f.current, f.binding).status).toBe("candidate");
    expect(deriveBoundFactoryCameraRotation(f.event, f.current, null)).toMatchObject({ status: "unknown", rotation: null });
  });
  it("cannot replace a logical bind with a consistently nonlogical per-frame claim", () => {
    const f = bound(), logical = ownFactoryCameraBinding({ ...f.identity, availableCapabilitiesRaw: [0, 11] }, f.current);
    expect(deriveBoundFactoryCameraRotation(f.event, f.current, logical)).toMatchObject({ status: "failed", rotation: null });
  });
  it.each(["androidApi", "lensPoseReferenceRaw", "characteristicsReadAfterElapsedRealtimeNs"] as const)("rejects changed frame binding field %s", key => {
    const f = bound();
    const event = { ...f.event, factoryCameraIdentity: { ...f.identity, [key]: key === "characteristicsReadAfterElapsedRealtimeNs" ? "21" : 2 } };
    expect(deriveBoundFactoryCameraRotation(event, f.current, f.binding).status).toBe("failed");
  });
  it("rejects substituted characteristics even when its per-frame pose is otherwise valid", () => {
    const f = bound(); f.event.rawCameraCharacteristics.readBeforeElapsedRealtimeNs = "11";
    expect(deriveBoundFactoryCameraRotation(f.event, f.current, f.binding).reason).toBe("factory-characteristics-bind-snapshot-conflict");
  });
  it("owns capabilities independently of the original status object", () => {
    const f = bound(); f.identity.availableCapabilitiesRaw.push(11);
    expect(f.binding.availableCapabilitiesRaw).toEqual([0, 1]);
    expect(Object.isFrozen(f.binding.availableCapabilitiesRaw)).toBe(true);
  });
  it("does not reactivate a retired binding with a valid current packet", () => {
    const f = bound();
    expect(deriveBoundFactoryCameraRotation(f.event, f.current, f.binding, true)).toMatchObject({ status: "failed", reason: "factory-camera-binding-retired", rotation: null });
  });
  it("rejects a read bracket that ends after the actual bound-status receipt", () => {
    const f = bound();
    expect(() => ownFactoryCameraBinding(f.identity, { ...f.current, receiptElapsedRealtimeNs: "19" })).toThrow("camera-binding-read-after-status");
  });
});

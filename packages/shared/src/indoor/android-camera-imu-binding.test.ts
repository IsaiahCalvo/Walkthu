import { describe, expect, it } from "vitest";
import { deriveCameraImuBinding } from "./android-camera-imu-binding";
import type { AndroidBindingSensor, AndroidCameraImuBindingDecision, AndroidCameraImuScope, AndroidCameraImuSnapshot } from "./android-camera-imu-binding";

type Mutable<T> = T extends readonly (infer V)[] ? Mutable<V>[] : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
const scope = (): AndroidCameraImuScope => ({ sessionEpoch: "authored-session", cameraBindingEpoch: "camera-binding-1",
  opticalFrameId: "opaque-optical-slot", opticalEpoch: "optical-1", frameId: "image-1", frameEpoch: "frames-1",
  imageTimestampNs: "1000000000123456789", observationOrdinal: 100, sensorRegistrationEpoch: "imu-1",
  accelerometerRegistrationId: "accel-slot", gyroscopeRegistrationId: "gyro-slot" });
function sensor(registrationId: string, type: number, positionMm: [number, number, number]): Mutable<AndroidBindingSensor> {
  return { registrationId, registrationEpoch: "imu-1", registered: true, id: 0, type, stringType: null, name: null, vendor: null,
    version: 1, wakeUp: false, dynamic: false, composite: false, physicalSourceEvidence: "authored-physical-sensor-source",
    vectorFrame: "android-sensor-device", clockFamily: "android-elapsed-realtime-ns", additionalInfoSupported: true,
    lastVector: [2,3,4], estimatedBias: null, placement: { registrationId, registrationEpoch: "imu-1", deviceFrameId: "android-sensor-device",
      frames: [
        { type: 0, serial: 5, callbackOrdinal: 10, receiptElapsedRealtimeNs: "100", floatValues: null, intValues: null },
        { type: 0x10003, serial: 17, callbackOrdinal: 11, receiptElapsedRealtimeNs: "101",
          floatValues: [1,0,0,positionMm[0],0,1,0,positionMm[1],0,0,1,positionMm[2]], intValues: null },
        { type: 1, serial: 6, callbackOrdinal: 12, receiptElapsedRealtimeNs: "102", floatValues: null, intValues: null },
      ] } };
}
function fixture(): Mutable<AndroidCameraImuSnapshot> {
  return { protocol: "walkthu-android-camera-imu-binding/v1", scope: scope(),
    camera: { scope: scope(), resultTimestampNs: "1000000000123456789", resultFrameNumber: "42", poseSource: "capture-result",
      poseReference: 1, poseRotation: [0,0,0,1], poseTranslation: [.04,-.01,.02], timestampSource: 1,
      opticalAxes: "native-optical-axes-confirmed", rigidity: "device-source-static-rigid" },
    accelerometer: sensor("accel-slot", 1, [-2,3,4]), gyroscope: sensor("gyro-slot", 4, [10,20,30]),
    primaryGyroscopeBinding: null, declaredPrior: null };
}
function bind(input: Mutable<AndroidCameraImuSnapshot>): void {
  input.primaryGyroscopeBinding = { kind: "device-oem-primary-gyroscope-binding", evidenceId: "authored-oem-binding-not-phone-evidence",
    sessionEpoch: "authored-session", registrationId: "gyro-slot", registrationEpoch: "imu-1" };
}
const derive = (input: Mutable<AndroidCameraImuSnapshot>) => deriveCameraImuBinding(input, { ...input.scope });
function noAuthority(out: AndroidCameraImuBindingDecision): void {
  expect(out.estimatorAdmission).toBe(false); expect(out.sourceQualifiedHardware).toBe(false);
  expect(out.nativeHardwareQualification).toBeNull(); expect(out.clockMappingErrorNs).toBeNull();
  expect(out.physicalRotationErrorRad).toBeNull(); expect(out.physicalTranslationErrorM).toBeNull();
  expect(out.positionM).toBeNull(); expect(out.walkingHeadingRad).toBeNull(); expect(out.sourceToSessionMapping).toBeNull();
}

describe("conditional API components and explicit origin composition", () => {
  it("keeps rotation, primary-gyro-relative position and common API timebase separate from an unknown selected-IMU origin", () => {
    const out = derive(fixture());
    expect(out.deviceToCameraRotation.value).toEqual([1,0,0,0,1,0,0,0,1]);
    expect(out.cameraPositionRelativeToPrimaryGyroscopeM.value).toEqual([.04,-.01,.02]);
    expect(out.cameraToBody.status).toBe("unknown"); expect(out.cameraToBody.value).toBeNull();
    expect(out.clockFamily.value).toBe("android-elapsed-realtime-ns");
    expect(out.timestampReference).toBe("first-active-array-row-exposure-start"); noAuthority(out);
  });

  it("inverts the device-to-camera quaternion operation for a camera-to-body point transform", () => {
    const input = fixture(); bind(input); input.camera.poseRotation = [0,0,Math.SQRT1_2,Math.SQRT1_2];
    const out = derive(input), r = out.cameraToBody.value!.rotationCameraToBody;
    expect(r[0]).toBeCloseTo(0, 14); expect(r[1]).toBeCloseTo(1, 14); expect(r[3]).toBeCloseTo(-1, 14);
    expect(r[4]).toBeCloseTo(0, 14); expect(r[8]).toBeCloseTo(1, 14);
    const t = out.cameraToBody.value!.cameraPositionInBodyM;
    expect(t[0]).toBeCloseTo(.052, 14); expect(t[1]).toBeCloseTo(.007, 14); expect(t[2]).toBeCloseTo(.046, 14);
    expect(out.cameraToBody.value!.bodyOrigin).toBe("selected-accelerometer-center"); noAuthority(out);
  });

  it("treats quaternion sign as the same rotation and preserves accepted Float rounding in raw metadata", () => {
    const input = fixture(), opposite = fixture(); opposite.camera.poseRotation = [0,0,0,-1];
    expect(derive(input).deviceToCameraRotation.value).toEqual(derive(opposite).deviceToCameraRotation.value);
    input.camera.poseRotation = [0,0,0,1 + 2 ** -24];
    const out = derive(input); expect(out.raw.camera!.poseRotation![3]).toBe(1 + 2 ** -24);
    expect(out.deviceToCameraRotation.value).toEqual([1,0,0,0,1,0,0,0,1]); noAuthority(out);
  });

  it("uses placement translation indices3/7/11 in mm and never reapplies its device-to-local rotation to event vectors", () => {
    const input = fixture(); bind(input);
    input.gyroscope!.placement!.frames[1].floatValues = [0,1,0,0,-1,0,0,10,0,0,1,-2.5];
    const out = derive(input);
    expect(out.sensorPositionsInDeviceM.gyroscope.value).toEqual([0,.01,-.0025]);
    expect(out.raw.gyroscope!.lastVector).toEqual([2,3,4]);
    expect(out.eventVectorOperation).toBe("preserve-android-device-axis-values-no-placement-rotation");
    expect(out.cameraToBody.value!.cameraPositionInBodyM[0]).toBeCloseTo(.042, 14); noAuthority(out);
  });

  it("accepts explicit characteristics fallback only in the exact current optical scope", () => {
    const input = fixture(); input.camera.poseSource = "camera-characteristics-explicit-fallback";
    expect(derive(input).deviceToCameraRotation.status).toBe("candidate");
    input.camera.scope.opticalEpoch = "old";
    const out = derive(input); expect(out.status).toBe("unknown"); expect(out.deviceToCameraRotation.value).toBeNull();
  });
});

describe("unknowns are not repaired with identities, priors or receipt proximity", () => {
  it("rejects undefined default-facing pose even when its zero translation/quaternion look plausible", () => {
    const input = fixture(); bind(input); input.camera.poseReference = 2; input.camera.poseTranslation = [0,0,0];
    const out = derive(input); expect(out.deviceToCameraRotation.status).toBe("unknown");
    expect(out.cameraToBody.value).toBeNull(); expect(out.raw.camera!.poseReference).toBe(2); noAuthority(out);
  });

  it("does not substitute a primary-camera optical origin for an IMU origin", () => {
    const input = fixture(); bind(input); input.camera.poseReference = "PRIMARY_CAMERA";
    const out = derive(input); expect(out.deviceToCameraRotation.status).toBe("candidate");
    expect(out.cameraPositionRelativeToPrimaryGyroscopeM.value).toBeNull(); expect(out.cameraToBody.value).toBeNull();
  });

  it("preserves unknown numeric enums without interpreting them as GYROSCOPE or REALTIME", () => {
    const input = fixture(); input.camera.poseReference = 99; input.camera.timestampSource = 7;
    const out = derive(input); expect(out.raw.camera!.poseReference).toBe(99); expect(out.raw.camera!.timestampSource).toBe(7);
    expect(out.deviceToCameraRotation.value).toBeNull(); expect(out.clockFamily.value).toBeNull();
  });

  it("retains UNKNOWN camera timebase despite nearby receipt clocks, without erasing independently known rotation", () => {
    const input = fixture(); input.camera.timestampSource = 0;
    const out = derive(input); expect(out.clockFamily.status).toBe("unknown");
    expect(out.timestampReference).toBe("first-active-array-row-exposure-start");
    expect(out.deviceToCameraRotation.status).toBe("candidate"); noAuthority(out);
  });

  it.each(["sessionEpoch", "cameraBindingEpoch", "opticalEpoch", "frameEpoch"] as const)("rejects a saved or different current %s", key => {
    const input = fixture(), current = { ...input.scope, [key]: "different-owner" };
    const out = deriveCameraImuBinding(input, current);
    expect(out.reason).toBe("not-current-owned-camera-frame"); expect(out.cameraToBody.value).toBeNull();
    expect(out.deviceToCameraRotation.value).toBeNull(); noAuthority(out);
  });

  it("requires exact image/result ns rather than matching rounded JS numbers", () => {
    const input = fixture(); input.camera.resultTimestampNs = "1000000000123456790";
    expect(derive(input).reason).toBe("not-current-owned-camera-frame");
    input.camera.resultTimestampNs = "01000000000123456789";
    expect(derive(input).status).toBe("failed");
  });

  it("requires exact primary-gyro registration evidence, not a label or a stale sensor", () => {
    const input = fixture(); bind(input); input.primaryGyroscopeBinding!.registrationId = "different-gyro";
    expect(derive(input).cameraToBody.value).toBeNull();
    input.primaryGyroscopeBinding!.registrationId = "gyro-slot"; input.primaryGyroscopeBinding!.kind = "default-sensor-assumption";
    expect(derive(input).cameraToBody.value).toBeNull();
  });

  it("does not turn unsupported getId0, -1 or matching vendor names into physical-origin evidence", () => {
    const input = fixture(); input.gyroscope!.id = -1; input.gyroscope!.name = "authored-same-name";
    input.accelerometer!.name = "authored-same-name";
    const out = derive(input); expect(out.raw.accelerometer!.id).toBe(0); expect(out.raw.gyroscope!.id).toBe(-1);
    expect(out.cameraToBody.value).toBeNull();
  });

  it("keeps composite, unknown physical provenance and dynamic sensors diagnostic", () => {
    for (const change of ["composite", "provenance", "dynamic"] as const) {
      const input = fixture(); bind(input);
      if (change === "composite") input.gyroscope!.composite = true;
      else if (change === "provenance") input.gyroscope!.physicalSourceEvidence = null;
      else input.gyroscope!.dynamic = true;
      const out = derive(input); expect(out.cameraToBody.value).toBeNull(); expect(out.deviceToCameraRotation.status).toBe("candidate"); noAuthority(out);
    }
  });

  it("does not replace absent accelerometer or unsupported rotation-vector types", () => {
    const input = fixture(); bind(input); input.accelerometer = null;
    expect(derive(input).cameraToBody.value).toBeNull(); expect(derive(input).clockFamily.value).toBeNull();
    input.accelerometer = sensor("accel-slot", 11, [0,0,0]);
    expect(derive(input).cameraToBody.value).toBeNull();
  });

  it("preserves uncalibrated type, bias estimates and vector without subtracting or rotating either", () => {
    const input = fixture(); input.accelerometer!.type = 35; input.gyroscope!.type = 16;
    input.gyroscope!.estimatedBias = [.1,.2,.3];
    const out = derive(input); expect(out.raw.gyroscope!.estimatedBias).toEqual([.1,.2,.3]);
    expect(out.raw.gyroscope!.lastVector).toEqual([2,3,4]); expect(out.raw.accelerometer!.type).toBe(35); noAuthority(out);
  });

  it("separates explicit experimental priors and never uses them to fill unknown source-derived transforms", () => {
    const input = fixture(); input.camera.poseReference = "UNDEFINED";
    input.declaredPrior = { kind: "experimental-declared-prior", declarationId: "authored-explicit-opt-in", rotationCameraToBodyXyzw: [0,0,0,1], translationCameraInBodyM: [0,0,0] };
    const out = derive(input); expect(out.experimentalPrior.status).toBe("candidate");
    expect(out.experimentalPrior.value!.selectedAutomatically).toBe(false);
    expect(out.cameraToBody.value).toBeNull(); expect(out.deviceToCameraRotation.value).toBeNull(); noAuthority(out);
  });
});

describe("bounded current metadata and arithmetic failures", () => {
  it("requires complete unique placement batch markers while preserving raw per-type serials", () => {
    const input = fixture(); bind(input);
    expect(derive(input).cameraToBody.status).toBe("candidate");
    input.gyroscope!.placement!.frames.pop();
    const out = derive(input); expect(out.cameraToBody.value).toBeNull(); expect(out.raw.gyroscope!.placement!.frames[1].serial).toBe(17);
  });

  it("does not borrow placement for another sensor or a later callback", () => {
    const input = fixture(); bind(input); input.gyroscope!.placement!.registrationId = "other";
    expect(derive(input).sensorPositionsInDeviceM.gyroscope.value).toBeNull();
    input.gyroscope!.placement!.registrationId = "gyro-slot"; input.gyroscope!.placement!.frames[2].callbackOrdinal = 101;
    expect(derive(input).cameraToBody.value).toBeNull();
  });

  it("rejects duplicate placement packets and out-of-order observation callbacks", () => {
    const input = fixture(); bind(input); const frames = input.gyroscope!.placement!.frames;
    frames.splice(2,0,{ ...frames[1], callbackOrdinal: 12 }); frames[3].callbackOrdinal = 13;
    expect(derive(input).cameraToBody.value).toBeNull();
    frames.splice(2,1); frames[1].callbackOrdinal = 9;
    expect(derive(input).cameraToBody.value).toBeNull();
  });

  it("retains missing placement without inferring colocation", () => {
    const input = fixture(); bind(input); input.accelerometer!.placement = null; input.accelerometer!.additionalInfoSupported = false;
    const out = derive(input); expect(out.cameraToBody.value).toBeNull(); expect(out.sensorPositionsInDeviceM.accelerometer.status).toBe("unknown");
  });

  it("fails reflected/nonrigid placement matrices rather than treating them as rigid transforms", () => {
    const input = fixture(); bind(input); input.gyroscope!.placement!.frames[1].floatValues![0] = -1;
    const out = derive(input); expect(out.status).toBe("failed");
    expect(out.sensorPositionsInDeviceM.gyroscope.status).toBe("failed"); expect(out.cameraToBody.value).toBeNull(); noAuthority(out);
  });

  it("fails invalid quaternion lengths, norms and nonfinite metadata without returning nonfinite JSON", () => {
    for (const q of [[0,0,1],[0,0,0,0],[0,0,0,2],[0,NaN,0,1]]) {
      const input = fixture(); input.camera.poseRotation = q;
      const out = derive(input); expect(out.status).toBe("failed"); expect(out.cameraToBody.value).toBeNull();
      expect(() => JSON.stringify(out)).not.toThrow(); noAuthority(out);
    }
  });

  it("rejects finite inputs whose translated origin overflows", () => {
    const input = fixture(); bind(input); input.gyroscope!.placement!.frames[1].floatValues![3] = Number.MAX_VALUE;
    input.camera.poseTranslation![0] = Number.MAX_VALUE;
    const out = derive(input); expect(out.cameraToBody.status).toBe("failed"); expect(out.cameraToBody.value).toBeNull(); noAuthority(out);
  });

  it("bounds additional-info frames and payload arrays without traversing arbitrary extras", () => {
    const input = fixture(); const first = input.gyroscope!.placement!.frames[0];
    input.gyroscope!.placement!.frames = Array.from({ length: 17 }, () => ({ ...first }));
    expect(derive(input).status).toBe("failed");
    const payload = fixture(); payload.gyroscope!.placement!.frames[1].floatValues = Array(65).fill(0);
    expect(derive(payload).status).toBe("failed");
  });

  it("never invokes recognized metadata getters or traverses cyclic unrelated fields", () => {
    const input = fixture(); let called = 0;
    Object.defineProperty(input.camera, "poseRotation", { get() { called++; throw Error("must not execute"); } });
    expect(derive(input).status).toBe("failed"); expect(called).toBe(0);
    const extra = fixture() as Mutable<AndroidCameraImuSnapshot> & { ignored?: unknown }; const cycle: { self?: unknown } = {}; cycle.self = cycle;
    extra.ignored = cycle; Object.defineProperty(extra, "unusedGetter", { get() { throw Error("ignored"); } });
    expect(derive(extra).status).toBe("candidate"); expect(() => JSON.stringify(derive(extra))).not.toThrow();
  });

  it("owns immutable copies without mutating or freezing caller arrays", () => {
    const input = fixture(), out = derive(input);
    expect(Object.isFrozen(input.camera.poseRotation)).toBe(false);
    expect(Object.isFrozen(out.raw.camera!.poseRotation)).toBe(true); expect(Object.isFrozen(out.raw.gyroscope!.placement!.frames)).toBe(true);
    input.camera.poseRotation![3] = 0; input.gyroscope!.lastVector![0] = 99;
    expect(out.raw.camera!.poseRotation![3]).toBe(1); expect(out.raw.gyroscope!.lastVector![0]).toBe(2);
  });

  it("requires an independently supplied live owner instead of restoring a saved binding", () => {
    const out = deriveCameraImuBinding(fixture(), null);
    expect(out.status).toBe("unknown"); expect(out.reason).toBe("active-capture-owner-unavailable");
    expect(out.cameraToBody.value).toBeNull(); expect(out.deviceToCameraRotation.value).toBeNull(); noAuthority(out);
  });
});

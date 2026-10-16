import { describe, expect, it } from "vitest";
import { IndoorTrackingEngine } from "./engine";
import { PhoneLabAdapter } from "./phone-lab";

// Authored fixtures reproduce App.js/appendEvent shapes, not private recordings.
const device = { os: "ios", sdk: 57, sensorPackageVersion: "57.0.3", available: { acceleration: true },
  units: { acceleration: "g", gyroscope: "rad/s", magnetometer: "microtesla", pressure: "hPa",
    motionAcceleration: "m/s^2", motionRotation: "rad", motionRotationRate: "deg/s",
    location: "WGS84 degrees and metres; OS-fused position with accuracy" } };
const adapter = (changes = {}) => new PhoneLabAdapter({ sessionId: "fixture-session", epoch: "fixture-recording", platform: "ios", device, ...changes });
const event = (type: string, data: unknown, elapsedMs = 10) => ({ elapsedMs, type, data });
const acceleration = (timestamp: unknown = 251.5) => event("acceleration", { x: 0.1, y: -0.2, z: 1, timestamp });

describe("phone-lab raw event adapter", () => {
  it("requires explicit session, epoch and platform without discovering identities from dates", () => {
    for (const options of [{}, { sessionId: "a", epoch: "", platform: "ios" },
      { sessionId: "a", epoch: "b", platform: "windows" }]) {
      expect(() => new PhoneLabAdapter(options as never)).toThrow(TypeError);
    }
  });

  it("normalizes actual accelerometer g while preserving distinct native seconds and receipt milliseconds", () => {
    const result = adapter().accept(acceleration(), 3);
    expect(result.accepted).toBe(true);
    const observation = result.observations[0];
    expect(observation).toMatchObject({ sourceUnit: "g", unit: "m/s2", gravityIncluded: true,
      frameId: "ios-core-motion-device", receivedSessionMs: 10,
      measurement: { x: 0.980665, y: -1.96133, z: 9.80665 },
      clock: { value: 251.5, unit: "s", semantics: "acquisition", mappedSessionMs: null, mappingErrorMs: null },
      receiptClock: { value: 10, unit: "ms", semantics: "receipt-only", mappedSessionMs: null },
      nativeBuildId: null, qualification: "conditional-api-profile",
      reportedMetadata: { os: "ios", sdk: 57, sensorPackageVersion: "57.0.3", unit: "g" } });
    expect(observation.clock.id).not.toBe(observation.receiptClock.id);
    expect(result.activityInput).toMatchObject({ timestamp_ms: 251500, sample_index: 0,
      acceleration_g: [0.1, -0.2, 1], gravity_included: true, acceleration_unit: "g" });
    expect(result.activityStatus.status).toBe("cadence-unqualified");
    expect(result.trackingEvents.every(item => item.kind === "signal-status")).toBe(true);
  });

  it("preserves absent native timestamps as receipt-only candidates and no activity input", () => {
    const result = adapter().accept(event("acceleration", { x: 0, y: 0, z: 1 }), 0);
    expect(result.observations[0].clock).toMatchObject({ value: 10, semantics: "receipt-only", unit: "ms", mappedSessionMs: null });
    expect(result.activityInput).toBeNull();
    expect(result.activityStatus).toEqual({ status: "unknown", reason: "missing-native-acquisition-time" });
  });

  it("converts pressure to Pa but the core cannot acquire a receipt-only pressure baseline", () => {
    const source = adapter();
    const result = source.accept(event("barometer", { pressure: 1013.25, relativeAltitude: null }), 0);
    const pressure = result.trackingEvents.find(item => item.kind === "pressure")!;
    expect(pressure).toMatchObject({ pressurePa: 101325, clock: { semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null } });
    const engine = new IndoorTrackingEngine("fixture-session");
    for (const item of result.trackingEvents) expect(engine.accept(item).accepted).toBe(true);
    expect(engine.accept({ kind: "confirm-location", eventId: "fixture-fix", receivedSessionMs: 11,
      clock: { ...pressure.clock, value: 11 }, physicalFloorId: "fixture-floor",
      page: { documentId: "fixture-document", assetId: "fixture-plan", pageIndex: 0,
        xPct: 0.5, yPct: 0.5, width: 1000, height: 800 } }).accepted).toBe(true);
    const changed = source.accept(event("barometer", { pressure: 980, relativeAltitude: 100 }, 12), 1);
    for (const item of changed.trackingEvents) expect(engine.accept(item).accepted).toBe(true);
    expect(engine.snapshot(12).pressureHint).toBeNull();
    expect(engine.snapshot(12).physicalFloorId).toBe("fixture-floor");
    expect(result.observations[0].measurement.relativeAltitudeM).toBeNull();
  });

  it("retains pressure native seconds when supplied without presuming common origin with performance.now", () => {
    const result = adapter().accept(event("barometer", { pressure: 1000, relativeAltitude: 2, timestamp: 123 }), 0);
    expect(result.observations[0]).toMatchObject({ sourceUnit: "hPa", unit: "Pa", measurement: { pressurePa: 100000, relativeAltitudeM: 2 },
      clock: { value: 123, unit: "s", semantics: "acquisition", mappedSessionMs: null } });
  });

  it("retains gyro and magnetic candidates, sharing correlation identity rather than multiplying independent evidence", () => {
    const subject = adapter();
    const gyro = subject.accept(event("gyroscope", { x: 1, y: 2, z: 3, timestamp: 100 }), 0).observations[0];
    const calibrated = subject.accept(event("magnetometer", { x: 20, y: 30, z: 40, timestamp: 101 }, 20), 1).observations[0];
    const raw = subject.accept(event("magnetometerUncalibrated", { x: 21, y: 31, z: 41, timestamp: 101 }, 21), 2).observations[0];
    expect(gyro.measurement).toEqual({ x: 1, y: 2, z: 3 });
    expect(calibrated.measurement.x).toBeCloseTo(20e-6, 14);
    expect(calibrated.sourceUnit).toBe("microtesla");
    expect(calibrated.unit).toBe("T");
    expect(raw.correlationGroups.some(group => calibrated.correlationGroups.includes(group))).toBe(true);
    expect(calibrated.providerId).not.toBe(raw.providerId);
  });

  it("keeps location Unix time/coordinates/unknown accuracy as a candidate, never a plan position fix", () => {
    const result = adapter().accept(event("location", { timestamp: 1700000000000,
      coords: { latitude: 12, longitude: 34, altitude: 5, accuracy: -1, altitudeAccuracy: null, heading: -1, speed: -1 } }), 0);
    expect(result.observations[0]).toMatchObject({ frameId: "WGS84", clock: { value: 1700000000000, unit: "unix-ms", mappedSessionMs: null },
      measurement: { latitude: 12, longitude: 34, altitudeM: 5, accuracyM: null, headingDeg: null, speedMps: null } });
    expect(result.trackingEvents.every(item => item.kind === "signal-status")).toBe(true);
  });

  it("retains cumulative steps as receipt-only OS evidence without inventing sample acquisition time", () => {
    const result = adapter().accept(event("steps", { steps: 4 }), 0);
    expect(result.observations[0]).toMatchObject({ measurement: { cumulativeSteps: 4 }, clock: { semantics: "receipt-only" } });
    expect(result.activityInput).toBeNull();
  });

  it("splits actual DeviceMotion nested clocks and handles the documented iOS rotationRate axis order", () => {
    const result = adapter().accept(event("motion", { timestamp: 999, interval: 0.05,
      acceleration: { x: 1, y: 2, z: 3, timestamp: 10 },
      rotationRate: { alpha: 180, beta: 90, gamma: 45, timestamp: 11 },
      rotation: { alpha: 1, beta: 2, gamma: 3 } }), 0);
    expect(result.observations.map(item => item.clock.value)).toEqual([10, 10, 11]);
    expect(result.observations[0].gravityIncluded).toBe(false);
    const rotation = result.observations.find(item => item.channel === "motion:rotation")!;
    expect(rotation.clock.semantics).toBe("receipt-only");
    const rate = result.observations.find(item => item.channel === "motion:rotationRate")!;
    expect(rate.measurement.x).toBeCloseTo(Math.PI / 4);
    expect(rate.measurement.y).toBeCloseTo(Math.PI / 2);
    expect(rate.measurement.z).toBeCloseTo(Math.PI);
    expect(rate.sourceUnit).toBe("deg/s");
    expect(result.activityInput).toBeNull();
    const standalone = adapter().accept(acceleration(), 0).observations[0];
    expect(standalone.correlationGroups.some(group => result.observations[0].correlationGroups.includes(group))).toBe(true);
    expect(result.trackingEvents.some(item => item.kind === "provider-pose")).toBe(false);
  });

  it("quarantines Android motion gravity channel and retains valid other components with distinct clocks", () => {
    const result = adapter({ platform: "android", device: { ...device, os: "android" } }).accept(event("motion", {
      accelerationIncludingGravity: { x: 0, y: 0, z: 9.8, timestamp: 20 },
      acceleration: { x: 0, y: 0, z: 1, timestamp: 21 },
      rotationRate: { alpha: 180, beta: 90, gamma: 45, timestamp: 22 } }), 0);
    expect(result.observations.map(item => item.channel)).toEqual(["motion:acceleration", "motion:rotationRate"]);
    expect(result.observations[1].measurement.x).toBeCloseTo(Math.PI);
    expect(result.trackingEvents).toContainEqual(expect.objectContaining({ status: "unknown",
      reason: "android-motion-gravity-channel-requires-independent-frame-sign-qualification" }));
  });

  it("does not infer reported SDK/package identity from platform", () => {
    const result = adapter({ device: undefined }).accept(acceleration(), 0);
    expect(result.observations[0].reportedMetadata).toEqual({ os: null, sdk: null, sensorPackageVersion: null, unit: null });
    expect(result.observations[0].nativeBuildId).toBeNull();
  });

  it("rejects explicitly conflicting source metadata instead of silently changing units/platform", () => {
    expect(adapter({ device: { os: "android" } }).accept(acceleration(), 0).reason).toBe("reported-platform-conflict");
    const result = adapter({ device: { ...device, units: { acceleration: "m/s2" } } }).accept(acceleration(), 0);
    expect(result.observations).toEqual([]);
    expect(result.trackingEvents).toContainEqual(expect.objectContaining({ status: "unknown", reason: "reported-unit-conflict" }));
  });

  it.each([null, [], {}, acceleration(NaN), acceleration(Infinity), acceleration(-1), acceleration(1e308),
    event("acceleration", { x: NaN, y: 0, z: 1 }), event("acceleration", { x: 1e308, y: 0, z: 1 }),
    event("barometer", { pressure: Infinity }), event("barometer", { pressure: 0 }),
    event("barometer", { pressure: 1e308 }), event("barometer", { pressure: 1000, relativeAltitude: NaN }),
    event("location", { coords: { latitude: 91, longitude: 0 } }), event("steps", { steps: 1.5 }),
    event("motion", { acceleration: { x: NaN, y: 0, z: 0 } })])("fails malformed/nonfinite samples without emitting measurements: %j", input => {
    const result = adapter().accept(input, 0);
    expect(result.accepted).toBe(false);
    expect(result.observations).toEqual([]);
    expect(result.activityInput).toBeNull();
    expect(JSON.stringify(result)).not.toMatch(/NaN|Infinity/);
  });

  it("rejects invalid receipt/index clocks, duplicate native time and source rewind without creating a mapping", () => {
    for (const [input, index] of [[event("acceleration", {}, -1), 0], [acceleration(), 1.5],
      [event("acceleration", {}, Infinity), 0]] as const) expect(adapter().accept(input, index).accepted).toBe(false);
    const subject = adapter();
    expect(subject.accept(acceleration(30), 0).accepted).toBe(true);
    expect(subject.accept(event("acceleration", { x: 0, y: 0, z: 1, timestamp: 30 }, 11), 1).accepted).toBe(false);
    expect(subject.accept(event("acceleration", { x: 0, y: 0, z: 1, timestamp: 29 }, 12), 2).accepted).toBe(false);
    expect(subject.accept(event("acceleration", { x: 0, y: 0, z: 1, timestamp: 31 }, 13), 3).accepted).toBe(true);
    expect(subject.accept(event("steps", { steps: 2 }, 12), 4).reason).toBe("out-of-order-recording-envelope");
    expect(subject.accept(event("steps", { steps: 2 }, 14), 3).reason).toBe("out-of-order-recording-envelope");
  });

  it("uses an acceleration stream ordinal across interleaved events, including invalid acceleration gaps", () => {
    const subject = adapter();
    expect(subject.accept(acceleration(30), 0).activityInput?.sample_index).toBe(0);
    subject.accept(event("gyroscope", { x: 0, y: 0, z: 0, timestamp: 30 }, 11), 1);
    subject.accept(event("acceleration", { x: NaN, y: 0, z: 0, timestamp: 31 }, 12), 2);
    expect(subject.accept(event("acceleration", { x: 0, y: 0, z: 1, timestamp: 32 }, 13), 3).activityInput?.sample_index).toBe(2);
  });

  it("keeps denied, failed and unknown states distinct; granted permission is not a received sample", () => {
    expect(adapter().accept(event("location-permission", { status: "denied" }), 0).trackingEvents[0])
      .toMatchObject({ signal: "location", status: "denied" });
    expect(adapter().accept(event("location-permission", { status: "granted" }), 0).trackingEvents[0])
      .toMatchObject({ signal: "location", status: "unknown", reason: "permission-granted-awaiting-samples" });
    expect(adapter().accept(event("sensor-error", { sensor: "barometer", message: "fixture" }), 0).trackingEvents[0])
      .toMatchObject({ signal: "pressure", status: "failed" });
    expect(adapter().accept(event("acceleration", null), 0).trackingEvents[0]).toMatchObject({ status: "failed" });
    expect(adapter().accept(event("sensor-error", { sensor: "acceleration" }), 0).activityStatus)
      .toEqual({ status: "unknown", reason: "phone-lab-sensor-error" });
    expect(adapter().accept(event("motion", {}), 0).trackingEvents[0])
      .toMatchObject({ status: "unknown", reason: "missing-sensor-components" });
  });

  it("ignores walking/turn/backstart/page labels without producing core controls, fixes or a signed heading", () => {
    for (const type of ["walking-state", "checkpoint", "app-state", "stop", "page", "annotation"]) {
      const result = adapter().accept(event(type, { state: "walking", label: "back-at-start", yaw: 1, xM: 10 }), 0);
      expect(result.observations).toEqual([]);
      expect(result.trackingEvents).toEqual([]);
      expect(result.activityInput).toBeNull();
    }
  });

  it("does not retain mutable raw data or device metadata and preserves causal prefix snapshots", () => {
    const metadata = structuredClone(device);
    const subject = adapter({ device: metadata });
    const raw = acceleration();
    const first = subject.accept(raw, 0);
    const saved = structuredClone(first);
    (raw.data as { x: number }).x = 999;
    metadata.os = "android";
    metadata.units.acceleration = "bad";
    subject.accept(event("acceleration", { x: 1, y: 0, z: 0, timestamp: 300 }, 20), 1);
    expect(first).toEqual(saved);
    expect(first.activityInput?.acceleration_g).toEqual([0.1, -0.2, 1]);
    const next = subject.accept(event("acceleration", { x: 1, y: 0, z: 0, timestamp: 301 }, 21), 2);
    expect(next.accepted).toBe(true);
    expect(next.observations[0].reportedMetadata.os).toBe("ios");
  });

  it("makes epoch changes explicit through a new adapter rather than reinterpreting a source clock restart", () => {
    const subject = adapter();
    subject.accept(acceleration(300), 0);
    expect(subject.accept(event("acceleration", { x: 0, y: 0, z: 1, timestamp: 1 }, 11), 1).accepted).toBe(false);
    const restarted = adapter({ epoch: "new-recording" }).accept(acceleration(1), 0);
    expect(restarted.accepted).toBe(true);
    expect(restarted.observations[0].clock.epoch).toBe("new-recording");
  });

  it("camera status interleaving leaves existing IMU candidates and acceleration ordinals unchanged", () => {
    const a = adapter();
    const first = a.accept(acceleration(1), 0);
    const camera = a.accept(event("camera-status", { kind: "camera-status", status: "warming", reason: "permission-granted",
      sessionKey: "authored-session", state: "unknown", receivedSessionMs: 10,
      receiptClock: { id: "expo-js-performance", epoch: "authored-session:camera-status", value: 100, unit: "ms",
        semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null, acquisitionQualified: false },
      captureTimestamp: null, nativeFrameId: null, acquisitionQualification: "unknown", metricPose: null, walkingHeadingRad: null }), 1);
    const second = a.accept(event("acceleration", { x: 0.1, y: -0.2, z: 1, timestamp: 2 }, 11), 2);
    expect(first.cameraCandidate).toBeNull(); expect(second.cameraCandidate).toBeNull();
    expect(camera.accepted).toBe(true); expect(camera.observations).toEqual([]); expect(camera.activityInput).toBeNull();
    expect(camera.trackingEvents).toHaveLength(1); expect(camera.trackingEvents[0]).toMatchObject({ signal: "camera", status: "unknown" });
    expect(first.activityInput?.sample_index).toBe(0); expect(second.activityInput?.sample_index).toBe(1);
    expect(first.observations[0].measurement).toEqual(second.observations[0].measurement);
    expect(first.observations[0].clock.value).toBe(1); expect(second.observations[0].clock.value).toBe(2);
  });
});

import type { IndoorActivitySample } from "./activity";
import type { ActivityTimeBinInput } from "./activity-time-bin";
import { phoneLabExactActivityInput } from "./phone-lab-activity-time-bin";
import { PhoneLabCameraAdapter } from "./phone-lab-camera";
import type { PhoneLabCameraCandidate } from "./phone-lab-camera";
import type { IndoorClock, IndoorSignal, IndoorTrackingEvent } from "./types";

type ObjectValue = Record<string, unknown>;
type Status = "available" | "unknown" | "denied" | "failed" | "unsupported";
const object = (value: unknown): value is ObjectValue => !!value && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const id = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const vector = (value: ObjectValue, keys = ["x", "y", "z"], scale = 1) => {
  const values = keys.map(key => value[key]);
  if (!values.every(finite)) return null;
  const xyz = values.map(value => value * scale);
  return xyz.every(finite) ? { x: xyz[0], y: xyz[1], z: xyz[2] } : null;
};
const SIGNAL: Record<string, IndoorSignal> = { acceleration: "acceleration", gyroscope: "gyroscope",
  motion: "acceleration", magnetometer: "magnetic", magnetometerUncalibrated: "magnetic",
  barometer: "pressure", location: "location", steps: "steps", "camera-observation": "camera", "camera-status": "camera" };

export type PhoneLabObservation = {
  eventId: string;
  recordingEventIndex: number;
  channel: string;
  signal: IndoorSignal;
  providerId: string;
  receivedSessionMs: number;
  receiptClock: IndoorClock;
  clock: IndoorClock;
  frameId: string;
  sourceUnit: string;
  unit: string;
  gravityIncluded: boolean | null;
  measurement: Readonly<Record<string, number | null>>;
  correlationGroups: readonly string[];
  qualification: "conditional-api-profile";
  nativeBuildId: null;
  reportedMetadata: { os: string | null; sdk: number | null; sensorPackageVersion: string | null; unit: string | null };
};

export type PhoneLabAdapterResult = {
  accepted: boolean;
  reason: string;
  observations: PhoneLabObservation[];
  trackingEvents: IndoorTrackingEvent[];
  cameraCandidate: PhoneLabCameraCandidate | null;
  /** Native-clock contract candidate only. Do not feed the fixed 50 Hz rule until cadence is qualified. */
  activityInput: IndoorActivitySample | null;
  /** Original binary64 native seconds and original g values; not cadence or movement qualification. */
  activityTimeBinInput: ActivityTimeBinInput | null;
  activityStatus: { status: "not-applicable" | "unknown" | "cadence-unqualified"; reason: string };
};

export type PhoneLabAdapterOptions = {
  sessionId: string;
  /** Caller-supplied recording epoch, never derived from wall time or claimed as hardware identity. */
  epoch: string;
  /** Selects the documented API hypothesis, not verification of the installed native binary. */
  platform: "ios" | "android";
  device?: unknown;
};

/** Adapts appendEvent's actual { elapsedMs, type, data } format. Retain the untouched raw recording separately. */
export class PhoneLabAdapter {
  private readonly metadata: PhoneLabObservation["reportedMetadata"];
  private readonly units: Record<string, string> = {};
  private lastIndex = -1;
  private lastReceipt = -1;
  private accelerationOrdinal = -1;
  private readonly nativeWatermarks = new Map<string, number>();
  private readonly camera = new PhoneLabCameraAdapter();
  private readonly sessionId: string;
  private readonly epoch: string;
  private readonly platform: "ios" | "android";

  constructor(options: PhoneLabAdapterOptions) {
    if (!options || !id(options.sessionId) || !id(options.epoch) || !["ios", "android"].includes(options.platform)) {
      throw new TypeError("Explicit session, epoch and documented phone API platform are required");
    }
    this.sessionId = options.sessionId;
    this.epoch = options.epoch;
    this.platform = options.platform;
    const device = object(options.device) ? options.device : {};
    this.metadata = { os: id(device.os) ? device.os : null, sdk: finite(device.sdk) ? device.sdk : null,
      sensorPackageVersion: id(device.sensorPackageVersion) ? device.sensorPackageVersion : null, unit: null };
    if (object(device.units)) {
      for (const [key, value] of Object.entries(device.units)) if (id(value)) this.units[key] = value;
    }
  }

  private clock(channel: string, value: number | null, unit: IndoorClock["unit"], semantics: IndoorClock["semantics"]): IndoorClock {
    return { id: JSON.stringify([this.sessionId, "phone-lab", channel]), epoch: this.epoch,
      value, unit, semantics, mappedSessionMs: null, mappingErrorMs: null };
  }

  accept(input: unknown, eventIndex: number): PhoneLabAdapterResult {
    const result: PhoneLabAdapterResult = { accepted: false, reason: "invalid-event-envelope", observations: [],
      trackingEvents: [], cameraCandidate: null, activityInput: null, activityTimeBinInput: null,
      activityStatus: { status: "not-applicable", reason: "not-acceleration" } };
    if (!object(input) || !id(input.type) || !finite(input.elapsedMs) || input.elapsedMs < 0 ||
        !Number.isSafeInteger(eventIndex) || eventIndex < 0) return result;
    const type = input.type;
    const received = input.elapsedMs;
    const signal = SIGNAL[type];
    const receiptClock = this.clock("elapsed-performance-receipt", received, "ms", "receipt-only");
    const eventId = JSON.stringify([this.sessionId, this.epoch, eventIndex]);
    const status = (target: IndoorSignal, state: Status, reason: string, suffix = type) => {
      result.trackingEvents.push({ kind: "signal-status", eventId: `${eventId}:${suffix}:status`,
        receivedSessionMs: received, clock: { ...receiptClock }, signal: target, status: state, reason });
    };
    const fail = (reason: string, state: Status = "unknown") => {
      result.reason = reason;
      if (signal) status(signal, state, reason);
      if (type === "acceleration") result.activityStatus = { status: "unknown", reason };
      return result;
    };
    if (eventIndex <= this.lastIndex || received < this.lastReceipt) return fail("out-of-order-recording-envelope");
    this.lastIndex = eventIndex;
    this.lastReceipt = received;
    if (type === "acceleration") this.accelerationOrdinal++;
    if (!object(input.data)) return fail("invalid-event-data", "failed");
    const data = input.data;
    if (type === "sensor-error") {
      const target = id(data.sensor) ? SIGNAL[data.sensor] : undefined;
      if (!target) return fail("unknown-error-sensor");
      status(target, "failed", "phone-lab-sensor-error", String(data.sensor));
      if (data.sensor === "acceleration") result.activityStatus = { status: "unknown", reason: "phone-lab-sensor-error" };
      result.accepted = true;
      result.reason = "sensor-failure-recorded";
      return result;
    }
    if (type === "location-permission") {
      const state = data.status === "denied" ? "denied" : "unknown";
      status("location", state, data.status === "granted" ? "permission-granted-awaiting-samples" :
        data.status === "denied" ? "location-permission-denied" : "location-permission-unknown");
      result.accepted = true;
      result.reason = "permission-state-recorded";
      return result;
    }
    // User walking/turn/back-at-start labels and note/page events are not sensor observations or fixes.
    if (!signal) { result.reason = "non-sensor-event-ignored"; return result; }
    if (this.metadata.os !== null && this.metadata.os !== this.platform) return fail("reported-platform-conflict");
    if (type === "camera-observation" || type === "camera-status") {
      const camera = this.camera.accept(type, data, { eventId, recordingEventIndex: eventIndex,
        receivedSessionMs: received, receiptClock });
      result.cameraCandidate = camera.candidate;
      result.accepted = camera.candidate !== null;
      result.reason = camera.reason;
      status("camera", camera.status, camera.reason);
      return result;
    }

    const observe = (channel: string, target: IndoorSignal, value: ObjectValue,
      measurement: Record<string, number | null>, sourceUnit: string, unit: string,
      unitKey: string, frame: string, gravityIncluded: boolean | null, groups: string[],
      timestampUnit: "s" | "unix-ms" | null = "s") => {
      if (this.units[unitKey] !== undefined && this.units[unitKey] !== sourceUnit) {
        status(target, "unknown", "reported-unit-conflict", channel); return null;
      }
      const hasNative = timestampUnit !== null && value.timestamp !== undefined && value.timestamp !== null;
      if (hasNative && (!finite(value.timestamp) || value.timestamp < 0)) {
        status(target, "failed", "invalid-native-timestamp", channel); return null;
      }
      const native = hasNative ? value.timestamp as number : null;
      // Seconds are converted only for the source-domain activity interface; never aligned with elapsedMs.
      if (native !== null && !finite(native * (timestampUnit === "s" ? 1000 : 1))) {
        status(target, "failed", "native-time-overflow", channel); return null;
      }
      if (native !== null) {
        const prior = this.nativeWatermarks.get(channel);
        if (prior !== undefined && native <= prior) {
          status(target, "unknown", "nonincreasing-native-time", channel); return null;
        }
        this.nativeWatermarks.set(channel, native);
      }
      const observation: PhoneLabObservation = { eventId: `${eventId}:${channel}`, recordingEventIndex: eventIndex,
        channel, signal: target, providerId: `phone-lab:${channel}`, receivedSessionMs: received,
        receiptClock: { ...receiptClock }, clock: native === null ? { ...receiptClock } :
          this.clock(channel, native, timestampUnit!, "acquisition"), frameId: frame,
        sourceUnit, unit, gravityIncluded, measurement: { ...measurement },
        correlationGroups: groups.map(group => JSON.stringify([this.sessionId, this.epoch, group])),
        qualification: "conditional-api-profile", nativeBuildId: null,
        reportedMetadata: { ...this.metadata, unit: this.units[unitKey] ?? null } };
      result.observations.push(observation);
      status(target, "available", native === null ? "receipt-only-candidate-no-native-time" :
        "native-clock-candidate-unmapped", channel);
      return observation;
    };
    const frame = this.platform === "ios" ? "ios-core-motion-device" : "android-sensor-device";
    if (["acceleration", "gyroscope", "magnetometer", "magnetometerUncalibrated"].includes(type)) {
      const magnetic = type.startsWith("magnetometer");
      const scale = type === "acceleration" ? 9.80665 : magnetic ? 1e-6 : 1;
      const xyz = vector(data, undefined, scale);
      if (!xyz) return fail("invalid-vector-or-conversion-overflow", "failed");
      const sourceUnit = type === "acceleration" ? "g" : magnetic ? "microtesla" : "rad/s";
      const observation = observe(type, signal, data, xyz, sourceUnit,
        type === "acceleration" ? "m/s2" : magnetic ? "T" : "rad/s",
        magnetic ? "magnetometer" : type, frame, type === "acceleration" ? true : null,
        magnetic ? ["magnetometer", ...(type === "magnetometer" && this.platform === "ios" ? ["device-motion-fusion"] : [])] : [type === "acceleration" ? "accelerometer" : type]);
      if (type === "acceleration") {
        if (observation && observation.clock.semantics === "acquisition") {
          result.activityInput = { acceleration_g: [data.x as number, data.y as number, data.z as number],
            acceleration_unit: "g", gravity_included: true, timestamp_ms: (data.timestamp as number) * 1000,
            source_clock: observation.clock.id, frame_id: frame, epoch: this.epoch,
            sample_index: this.accelerationOrdinal };
          result.activityTimeBinInput = phoneLabExactActivityInput(observation,
            result.activityInput.acceleration_g, this.accelerationOrdinal, this.epoch);
          result.activityStatus = { status: "cadence-unqualified", reason: "native-contract-candidate-not-qualified-for-fixed-50hz-body-mounted-rule" };
        } else result.activityStatus = { status: "unknown", reason: observation ? "missing-native-acquisition-time" : "unavailable-acceleration-contract" };
      }
    } else if (type === "barometer") {
      if (!finite(data.pressure) || data.pressure <= 0 || !finite(data.pressure * 100) ||
          (data.relativeAltitude != null && !finite(data.relativeAltitude))) return fail("invalid-pressure-or-conversion-overflow", "failed");
      const observation = observe(type, "pressure", data, { pressurePa: data.pressure * 100,
        relativeAltitudeM: finite(data.relativeAltitude) ? data.relativeAltitude : null }, "hPa", "Pa", "pressure", "scalar", null, ["barometer"]);
      if (observation) result.trackingEvents.push({ kind: "pressure", eventId: observation.eventId,
        receivedSessionMs: received, clock: { ...observation.clock }, pressurePa: data.pressure * 100, providerId: observation.providerId });
    } else if (type === "steps") {
      if (!Number.isSafeInteger(data.steps) || (data.steps as number) < 0) return fail("invalid-step-count", "failed");
      observe(type, "steps", data, { cumulativeSteps: data.steps as number }, "steps", "steps", "steps", "scalar", null,
        ["pedometer-os-fusion"], null);
    } else if (type === "location") {
      if (!object(data.coords)) return fail("missing-location-coordinates", "failed");
      const coords = data.coords;
      if (!finite(coords.latitude) || Math.abs(coords.latitude) > 90 || !finite(coords.longitude) ||
          Math.abs(coords.longitude) > 180) return fail("invalid-location-coordinates", "failed");
      for (const key of ["altitude", "accuracy", "altitudeAccuracy", "heading", "speed"]) {
        if (coords[key] != null && !finite(coords[key])) return fail("nonfinite-location-field", "failed");
      }
      // OS negative accuracy/speed/heading sentinels remain unknown, never zero/error-free.
      observe(type, "location", data, { latitude: coords.latitude, longitude: coords.longitude,
        altitudeM: finite(coords.altitude) ? coords.altitude : null,
        accuracyM: finite(coords.accuracy) && coords.accuracy >= 0 ? coords.accuracy : null,
        altitudeAccuracyM: finite(coords.altitudeAccuracy) && coords.altitudeAccuracy >= 0 ? coords.altitudeAccuracy : null,
        headingDeg: finite(coords.heading) && coords.heading >= 0 ? coords.heading : null,
        speedMps: finite(coords.speed) && coords.speed >= 0 ? coords.speed : null },
        "WGS84 degrees and metres; OS-fused position with accuracy", "WGS84-degrees/metres", "location", "WGS84", null, ["os-location-fusion"], "unix-ms");
    } else if (type === "motion") {
      for (const channel of ["acceleration", "accelerationIncludingGravity", "rotation", "rotationRate"]) {
        if (data[channel] == null) continue;
        if (channel === "accelerationIncludingGravity" && this.platform === "android") {
          status("acceleration", "unknown", "android-motion-gravity-channel-requires-independent-frame-sign-qualification", channel); continue;
        }
        if (!object(data[channel])) { status(signal, "failed", "invalid-motion-component", channel); continue; }
        const value = data[channel] as ObjectValue;
        const angular = channel.startsWith("rotation");
        const keys = angular ? (channel === "rotationRate" && this.platform === "ios" ? ["gamma", "beta", "alpha"] : ["alpha", "beta", "gamma"]) : undefined;
        const xyz = vector(value, keys, channel === "rotationRate" ? Math.PI / 180 : 1);
        if (!xyz) { status(angular ? "gyroscope" : "acceleration", "failed", "invalid-motion-vector", channel); continue; }
        observe(`motion:${channel}`, angular ? "gyroscope" : "acceleration", value, xyz,
          channel === "rotationRate" ? "deg/s" : angular ? "rad" : "m/s^2",
          channel === "rotationRate" ? "rad/s" : angular ? "rad" : "m/s2",
          channel === "rotationRate" ? "motionRotationRate" : angular ? "motionRotation" : "motionAcceleration",
          angular && channel === "rotation" ? `${frame}:euler-alpha-beta-gamma-not-walking-heading` : frame,
          angular ? null : channel === "accelerationIncludingGravity", [angular ? "gyroscope" : "accelerometer", "device-motion-fusion"]);
      }
    }
    if (!result.observations.length && !result.trackingEvents.length) status(signal, "unknown", "missing-sensor-components");
    result.accepted = result.observations.length > 0;
    result.reason = result.accepted ? "conditional-source-candidates" : "no-valid-observation";
    return result;
  }
}

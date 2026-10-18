// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { activityDoubleBits, exactActivitySourceTime, IndoorActivityTimeBinCandidate } from "./activity-time-bin";
import type { ActivityTimeBinCue, ActivityTimeBinInput } from "./activity-time-bin";
import { IndoorTrackingEngine } from "./engine";
import { PhoneLabAdapter } from "./phone-lab";
import type { PhoneLabAdapterResult } from "./phone-lab";
import { phoneLabExactActivityInput } from "./phone-lab-activity-time-bin";

// Authored API envelopes only. No private trace, labels, physical truth or native runtime.
const adapter = (changes = {}) => new PhoneLabAdapter({ sessionId: "authored-session", epoch: "authored-recording",
  platform: "ios", device: { os: "ios", units: { acceleration: "g" } }, ...changes });
const event = (timestamp: unknown = .3, elapsedMs = 9000, vector = [.1, -.2, 1]) => ({
  type: "acceleration", elapsedMs, data: { x: vector[0], y: vector[1], z: vector[2], timestamp },
});
const input = (index: number, sourceHz = 20, jitter = false) =>
  event(index / sourceHz + (jitter && index % 2 ? .005 : 0), index * 50 + index % 3 * 4, [0, 0, 1]);
const noAuthority = (cue: ActivityTimeBinCue) => {
  expect([cue.walking_heading_rad, cue.position_m, cue.floor, cue.physical_stationary_proof,
    cue.native_hardware_qualification, cue.source_to_session_mapping]).toEqual([null, null, null, null, null, null]);
};

describe("PhoneLabAdapter exact time-bin candidate input", () => {
  it("exposes original native seconds and g bits while keeping the legacy milliseconds unchanged", () => {
    const raw = event(.3, 9876.125, [.10000000000000002, -0, 1]);
    const result = adapter().accept(raw, 0), exact = result.activityTimeBinInput!;
    expect(result.activityInput?.timestamp_ms).toBe(300);
    expect(exact.source_time).toEqual({ kind: "binary64", unit: "s", value: .3,
      semantics: "acquisition", qualification: "conditional-api-profile" });
    expect(activityDoubleBits((exact.source_time as { value: number }).value)).toBe(activityDoubleBits(raw.data.timestamp as number));
    exact.acceleration_g.forEach((value, axis) => expect(activityDoubleBits(value)).toBe(activityDoubleBits([raw.data.x, raw.data.y, raw.data.z][axis])));
    expect(exact.source_clock).toBe(result.observations[0].clock.id);
    expect(exact.frame_id).toBe(result.observations[0].frameId);
    expect(exact.epoch).toBe(result.observations[0].clock.epoch);
    expect(exact.sample_index).toBe(0);
    expect(exact.source_domain_available_time).toBeNull();
    expect(exact.source_to_session_mapping).toBeNull();
    expect(result.observations[0].receiptClock.value).toBe(9876.125);
    expect(exactActivitySourceTime(exact.source_time).coordinate).toEqual({
      numerator: "5404319552844595", denominator: "18014398509481984", unit: "source-seconds" });
    expect(exactActivitySourceTime({ kind: "binary64", unit: "ms", value: 300,
      semantics: "acquisition", qualification: "conditional-api-profile" }).coordinate).toEqual({
      numerator: "3", denominator: "10", unit: "source-seconds" });
  });

  it("preserves negative-zero and subnormal native clock encodings without manufacturing ns", () => {
    for (const stamp of [-0, Number.MIN_VALUE]) {
      const result = adapter().accept(event(stamp), 0);
      const source = result.activityTimeBinInput!.source_time;
      expect(activityDoubleBits((source as { value: number }).value)).toBe(activityDoubleBits(stamp));
      expect(source.kind).toBe("binary64");
      expect(source.unit).toBe("s");
    }
  });

  it("passes legitimate variable 20 Hz callbacks through the actual adapter and unchanged candidate", () => {
    const phone = adapter(), candidate = new IndoorActivityTimeBinCandidate(20);
    const completed: ActivityTimeBinCue[] = [];
    for (let index = 0; index <= 180; index++) {
      const result = phone.accept(input(index, 20, true), index);
      expect(result.activityStatus.status).toBe("cadence-unqualified");
      const cue = candidate.accept(result.activityTimeBinInput);
      if (cue?.window_end) completed.push(cue);
    }
    expect(completed.length).toBeGreaterThan(20);
    expect(completed.every(cue => cue.state === "stationary_candidate")).toBe(true);
    completed.forEach(noAuthority);
  });

  it("keeps 20 and 50 Hz profiles distinct rather than changing source timing or thresholds", () => {
    for (const [sourceHz, profileHz] of [[20, 20], [20, 50], [50, 20], [50, 50]] as const) {
      const phone = adapter(), candidate = new IndoorActivityTimeBinCandidate(profileHz);
      let completed = 0;
      for (let index = 0; index <= sourceHz * 6; index++) {
        const cue = candidate.accept(phone.accept(input(index, sourceHz), index).activityTimeBinInput);
        if (cue) { noAuthority(cue); if (cue.window_end) completed++; }
      }
      expect(completed > 0).toBe(sourceHz === profileHz);
      if (sourceHz !== profileHz) expect(candidate.estimate().state).toBe("unknown");
    }
  });

  it("closes the exact native .3 second bin only when its real source representation reaches the edge", () => {
    const phone = adapter(), candidate = new IndoorActivityTimeBinCandidate(20);
    for (let index = 0; index < 6; index++) candidate.accept(phone.accept(input(index), index).activityTimeBinInput);
    expect(candidate.accept(phone.accept(input(6), 6).activityTimeBinInput)).toBeNull();
    expect(candidate.accept(phone.accept(input(7), 7).activityTimeBinInput)?.query_bin_end).toEqual({
      numerator: "3", denominator: "10", unit: "source-seconds" });
  });

  it("returns explicit null on missing, failed, rollback, unit-conflict and platform-conflict acceleration", () => {
    const missing = event();
    delete (missing.data as { timestamp?: unknown }).timestamp;
    for (const raw of [missing, event(null), event(NaN), event(-1),
      { ...event(), data: null }, { ...event(), elapsedMs: NaN }]) {
      expect(adapter().accept(raw, 0).activityTimeBinInput).toBeNull();
    }
    expect(adapter({ device: { os: "ios", units: { acceleration: "m/s2" } } }).accept(event(), 0).activityTimeBinInput).toBeNull();
    expect(adapter({ device: { os: "android" } }).accept(event(), 0).activityTimeBinInput).toBeNull();
    const phone = adapter();
    expect(phone.accept(event(2), 0).activityTimeBinInput).not.toBeNull();
    expect(phone.accept(event(1, 9001), 1).activityTimeBinInput).toBeNull();
    expect(phone.accept(event(3, 8999), 2).activityTimeBinInput).toBeNull();
  });

  it("keeps every unrelated/error return explicit without treating other sensors or labels as acceleration", () => {
    for (const [type, data] of [["gyroscope", { x: 1, y: 2, z: 3, timestamp: 1 }],
      ["magnetometer", { x: 1, y: 2, z: 3, timestamp: 1 }], ["barometer", { pressure: 1000, timestamp: 1 }],
      ["steps", { steps: 1 }], ["sensor-error", { sensor: "acceleration" }],
      ["location-permission", { status: "granted" }], ["camera-status", {}], ["walking-state", { state: "walking" }]] as const) {
      const result = adapter().accept({ type, data, elapsedMs: 1 }, 0);
      expect(result.activityTimeBinInput).toBeNull();
      expect(result.trackingEvents.some(value => value.kind === "provider-pose")).toBe(false);
    }
    expect(adapter().accept(null, 0).activityTimeBinInput).toBeNull();
  });

  it("does not alias mutable raw vectors, legacy activity vectors or returned source clock objects", () => {
    const raw = event(), result = adapter().accept(raw, 0), exact = result.activityTimeBinInput!;
    raw.data.x = 99; (result.activityInput!.acceleration_g as [number, number, number])[1] = 99;
    result.observations[0].clock.value = 99;
    expect(exact.acceleration_g).toEqual([.1, -.2, 1]);
    expect((exact.source_time as { value: number }).value).toBe(.3);
    (exact.acceleration_g as number[])[2] = 99;
    expect(result.activityInput!.acceleration_g[2]).toBe(1);
  });

  it("rejects incompatible source contracts and never promotes receipt time or mapped-session aliases", () => {
    const source = adapter().accept(event(), 0).observations[0];
    for (const changes of [{ clock: { ...source.clock, semantics: "receipt-only" as const } },
      { clock: { ...source.clock, unit: "ms" as const } }, { clock: { ...source.clock, mappedSessionMs: 9000 } },
      { clock: { ...source.clock, mappingErrorMs: 0 } }, { gravityIncluded: false }, { sourceUnit: "m/s2" },
      { channel: "gyroscope" }, { nativeBuildId: "unqualified-reported-build" }, { frameId: "" }]) {
      expect(phoneLabExactActivityInput({ ...source, ...changes }, [0, 0, 1], 0, "adapter")).toBeNull();
    }
    expect(phoneLabExactActivityInput(source, [0, 0, NaN], 0, "adapter")).toBeNull();
    expect(phoneLabExactActivityInput(source, [0, 0, 1], -1, "adapter")).toBeNull();
    expect(phoneLabExactActivityInput(source, [0, 0, 1], 0, "")).toBeNull();
    source.receiptClock.value = 1e12;
    expect(phoneLabExactActivityInput(source, [0, 0, 1], 0, "adapter")?.source_time).toMatchObject({ value: .3, unit: "s" });
  });

  it("does not give a periodic or low-variation cue movement, floor or tracking-loss authority", () => {
    const phone = adapter(), candidate = new IndoorActivityTimeBinCandidate(20), engine = new IndoorTrackingEngine("authored-engine");
    let cue: ActivityTimeBinCue | null = null;
    for (let index = 0; index <= 180; index++) {
      const result = phone.accept(input(index), index);
      for (const status of result.trackingEvents) engine.accept(status);
      cue = candidate.accept(result.activityTimeBinInput) ?? cue;
    }
    expect(cue!.state).toBe("stationary_candidate"); noAuthority(cue!);
    const snapshot = engine.snapshot(10_000);
    expect(snapshot.localPose).toBeNull(); expect(snapshot.physicalFloorId).toBeNull();
    expect(snapshot.pageEstimate).toBeNull(); expect(snapshot.pressureHint).toBeNull();
    expect(snapshot.registrationProgress).toBe("source-unavailable");
  });

  it("preserves a mixed-sensor candidate across gyro callbacks and withdraws it on acceleration failure", () => {
    // Consumer recipe: unrelated null is not a gap. Relevant failure explicitly
    // resets the existing candidate, whose raw-source watermarks remain intact.
    const consume = (candidate: IndoorActivityTimeBinCandidate, result: PhoneLabAdapterResult) => {
      if (["invalid-event-envelope", "out-of-order-recording-envelope"].includes(result.reason))
        return candidate.resetExternal("invalid-phone-envelope");
      if (result.activityStatus.status === "not-applicable") return null;
      return result.activityTimeBinInput ? candidate.accept(result.activityTimeBinInput) :
        candidate.resetExternal("missing-or-unqualified-phone-lab-source");
    };
    const pure = adapter(), mixed = adapter();
    const a = new IndoorActivityTimeBinCandidate(20), b = new IndoorActivityTimeBinCandidate(20);
    for (let index = 0; index <= 180; index++) {
      expect(consume(b, mixed.accept(input(index, 20, true), index * 2))).toEqual(
        consume(a, pure.accept(input(index, 20, true), index)));
      const before = b.estimate();
      const gyro = mixed.accept({ type: "gyroscope", elapsedMs: index * 50 + index % 3 * 4 + 10,
        data: { x: 0, y: 0, z: .5, timestamp: 1000 + index / 20 } }, index * 2 + 1);
      expect(gyro.accepted).toBe(true); expect(gyro.activityTimeBinInput).toBeNull();
      expect(consume(b, gyro)).toBeNull(); expect(b.estimate()).toEqual(before);
    }
    expect(b.estimate().state).toBe("stationary_candidate");
    const failed = mixed.accept({ type: "sensor-error", elapsedMs: 9020, data: { sensor: "acceleration" } }, 362);
    expect(consume(b, failed)).toMatchObject({ state: "unknown", query_kind: "reset", window_end: null,
      reason: "missing-or-unqualified-phone-lab-source" });
    noAuthority(b.estimate());
    const fresh = mixed.accept(event(9.05, 9050, [0, 0, 1]), 363);
    expect(consume(b, fresh)).toMatchObject({ state: "unknown", window_end: null });
  });

  it("keeps the existing candidate's past-prefix results unchanged after future callbacks", () => {
    const run = (end: number) => {
      const phone = adapter(), candidate = new IndoorActivityTimeBinCandidate(20);
      const prefix: Array<ActivityTimeBinCue | null> = [];
      for (let index = 0; index <= end; index++) {
        const sample: ActivityTimeBinInput | null = phone.accept(input(index, 20, true), index).activityTimeBinInput;
        const cue = candidate.accept(sample);
        if (index <= 100) prefix.push(cue);
      }
      return prefix;
    };
    expect(run(180)).toEqual(run(100));
  });
});

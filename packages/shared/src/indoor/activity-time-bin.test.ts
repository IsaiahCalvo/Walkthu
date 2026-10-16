import { describe, expect, it } from "vitest";
import { activityDoubleBits, exactActivitySourceTime, IndoorActivityTimeBinCandidate } from "./activity-time-bin";
import type { ActivityTimeBinCue, ActivityTimeBinInput } from "./activity-time-bin";

const sample = (index: number, rate = 20, changes: Partial<ActivityTimeBinInput> = {}): ActivityTimeBinInput => ({
  source_clock: "authored-source", frame_id: "authored-device-frame", epoch: "authored-epoch",
  adapter_epoch: "identity", clock_kind: "distributed-recording", sample_index: index,
  source_time: { kind: "integer-ns", unit: "ns", value: (BigInt(index) * (1_000_000_000n / BigInt(rate))).toString() },
  acceleration_g: [0, 0, 1], acceleration_unit: "g", gravity_included: true,
  source_to_session_mapping: null, ...changes,
});
const native = (index: number, time = index / 20): ActivityTimeBinInput => sample(index, 20, {
  clock_kind: "native-source",
  source_time: { kind: "binary64", unit: "s", value: time, semantics: "acquisition", qualification: "conditional-api-profile" },
});
const windows = (rate: 20 | 50, transform = (event: ActivityTimeBinInput) => event) => {
  const candidate = new IndoorActivityTimeBinCandidate(rate);
  const output: ActivityTimeBinCue[] = [];
  for (let index = 0; index <= rate * 12; index++) {
    const cue = candidate.accept(transform(sample(index, rate)));
    if (cue?.window_end) output.push(cue);
  }
  return output;
};
const withoutAuthority = (cue: ActivityTimeBinCue) => {
  expect(cue.walking_heading_rad).toBeNull(); expect(cue.position_m).toBeNull(); expect(cue.floor).toBeNull();
  expect(cue.physical_stationary_proof).toBeNull(); expect(cue.native_hardware_qualification).toBeNull();
  expect(cue.source_to_session_mapping).toBeNull();
};

describe("source representation and exact rational comparisons", () => {
  it("preserves original Double bits and the exact fraction rather than rounding to nominal nanoseconds", () => {
    const source = exactActivitySourceTime(native(6, .3).source_time);
    expect(source.binary64_bits).toBe("3fd3333333333333");
    expect(source.raw).toMatchObject({ value: .3, unit: "s", semantics: "acquisition" });
    expect(source.coordinate).toEqual({ numerator: "5404319552844595", denominator: "18014398509481984", unit: "source-seconds" });
  });

  it("retains negative zero bits and subnormal source values", () => {
    const zero = exactActivitySourceTime(native(0, -0).source_time);
    expect(Object.is(zero.raw.value, -0)).toBe(true); expect(zero.binary64_bits).toBe("8000000000000000");
    const tiny = exactActivitySourceTime(native(0, Number.MIN_VALUE).source_time);
    expect(tiny.binary64_bits).toBe("0000000000000001"); expect(tiny.coordinate.numerator).toBe("1");
    expect(BigInt(tiny.coordinate.denominator)).toBe(1n << 1074n);
  });

  it("converts units by exact rational arithmetic while keeping the original value/unit", () => {
    const source = exactActivitySourceTime({ kind: "binary64", unit: "ms", value: 1,
      semantics: "acquisition", qualification: "conditional-api-profile" });
    expect(source.coordinate).toEqual({ numerator: "1", denominator: "1000", unit: "source-seconds" });
    expect(source.raw.value).toBe(1); expect(source.raw.unit).toBe("ms");
    expect(source.derivation).toBe("exact-rational-unit-conversion-not-acquisition-precision");
  });

  it("rejects unknown/receipt/nominal clock semantics and nonfinite/negative/oversized values", () => {
    for (const value of [NaN, Infinity, -1, Number.MAX_VALUE]) {
      expect(() => exactActivitySourceTime(native(0, value).source_time)).toThrow();
    }
    for (const semantics of ["receipt-only", "nominal-index", "unknown"]) {
      expect(() => exactActivitySourceTime({ ...native(0).source_time, semantics })).toThrow();
    }
    for (const value of ["-1", "01", "1.5", "9223372036854775808", "1".repeat(3000)]) {
      expect(() => exactActivitySourceTime({ kind: "integer-ns", unit: "ns", value })).toThrow();
    }
  });

  it("closes fractional native bins only after their actual exact edge", () => {
    const binary = new IndoorActivityTimeBinCandidate(20);
    const integer = new IndoorActivityTimeBinCandidate(20);
    for (let index = 0; index < 6; index++) { binary.accept(native(index)); integer.accept(sample(index)); }
    expect(binary.accept(native(6))).toBeNull();
    expect(integer.accept(sample(6))?.query_bin_end).toEqual({ numerator: "3", denominator: "10", unit: "source-seconds" });
    expect(binary.accept(native(7))?.query_bin_end).toEqual({ numerator: "3", denominator: "10", unit: "source-seconds" });
  });

  it("does not call recognized accessors or traverse arbitrary cyclic extras", () => {
    let called = false;
    const bad = sample(0);
    Object.defineProperty(bad, "source_time", { get() { called = true; throw new Error("untrusted"); } });
    const candidate = new IndoorActivityTimeBinCandidate(20);
    expect(candidate.accept(bad)?.state).toBe("unknown"); expect(called).toBe(false);
    const cycle: Record<string, unknown> = {}; cycle.self = cycle;
    expect(() => JSON.stringify(candidate.accept({ ...sample(1), extras: cycle }))).not.toThrow();
    expect(activityDoubleBits(1)).toBe("3ff0000000000000");
  });
});

describe("bounded causal activity cues", () => {
  it("retains the fixed four-second/sample-count window at both supported rates", () => {
    for (const rate of [20, 50] as const) {
      const cues = windows(rate); expect(cues).toHaveLength(81);
      expect(cues[0].window_start).toEqual({ numerator: "0", denominator: "1", unit: "source-seconds" });
      expect(cues[0].window_end).toEqual({ numerator: "4", denominator: "1", unit: "source-seconds" });
      expect(cues[0].window_samples).toBe(rate * 4);
      expect(cues.every(cue => cue.state === "stationary_candidate")).toBe(true);
      cues.forEach(withoutAuthority);
    }
  });

  it("supports conditional native20Hz without asserting native build/session mapping", () => {
    const candidate = new IndoorActivityTimeBinCandidate(20);
    let cue: ActivityTimeBinCue | null = null;
    for (let index = 0; index <= 80; index++) cue = candidate.accept(native(index));
    expect(cue?.state).toBe("stationary_candidate"); expect(cue?.window_samples).toBe(80);
    expect(cue?.query_source_provenance?.source_domain_available_time).toBeNull();
    expect(cue?.query_source_provenance?.source_time.raw).toMatchObject({ kind: "binary64", qualification: "conditional-api-profile" });
    withoutAuthority(cue!);
  });

  it("never changes the fixed50Hz profile into20Hz by configuration shorthand", () => {
    const candidate = new IndoorActivityTimeBinCandidate(50);
    let cue: ActivityTimeBinCue | null = null;
    for (let index = 0; index <= 100; index++) cue = candidate.accept(sample(index));
    expect(cue?.state).toBe("unknown"); expect(cue?.reason).toBe("source_gap");
    expect(() => new IndoorActivityTimeBinCandidate(25 as 20)).toThrow();
  });

  it("invalidates gap/rate/frame/epoch/encoding changes instead of padding history", () => {
    const candidate = new IndoorActivityTimeBinCandidate(20);
    for (let index = 0; index <= 80; index++) candidate.accept(sample(index));
    expect(candidate.accept(sample(81,20,{ source_time: { kind: "integer-ns", unit: "ns", value: "4200000000" } }))?.reason).toBe("source_gap");
    expect(candidate.accept(sample(82,20,{ frame_id: "new-frame" }))?.reason).toBe("new_source_context");
    expect(candidate.accept(sample(83,20,{ epoch: "new-epoch" }))?.reason).toBe("new_source_context");
    expect(candidate.accept(native(84))?.reason).toBe("new_source_context");
    expect(candidate.estimate().window_end).toBeNull();
  });

  it("retains raw watermarks across adapter epochs and external resets", () => {
    const candidate = new IndoorActivityTimeBinCandidate(20);
    candidate.accept(sample(10)); candidate.resetExternal("provider-unavailable");
    expect(candidate.accept(sample(9,20,{ adapter_epoch: "new-adapter" }))?.reason).toBe("nonincreasing_source_time_or_index");
    expect(candidate.accept(sample(11,20,{ adapter_epoch: "new-adapter" }))?.reason).toBe("new_source_context");
    expect(candidate.accept(sample(11,20,{ adapter_epoch: "another-adapter" }))?.reason).toBe("nonincreasing_source_time_or_index");
  });

  it("seals the ninth raw context and cannot revive an evicted replay", () => {
    const candidate = new IndoorActivityTimeBinCandidate(20);
    for (let context = 0; context < 9; context++) candidate.accept(sample(0,20,{ epoch: String(context) }));
    expect(candidate.estimate().reason).toBe("context_capacity_requires_fresh_candidate");
    expect(candidate.accept(sample(100,20,{ epoch: "0" }))?.reason).toBe("context_capacity_requires_fresh_candidate");
  });

  it("does not spend another raw context for each adapter window reset", () => {
    const candidate = new IndoorActivityTimeBinCandidate(20);
    for (let index = 0; index < 30; index++) {
      expect(candidate.accept(sample(index,20,{ adapter_epoch: String(index) }))?.reason).toBe("new_source_context");
    }
    expect(candidate.estimate().reason).not.toBe("context_capacity_requires_fresh_candidate");
  });

  it("rejects wrong units/gravity/mapping and preserves clocks through bad acceleration", () => {
    const candidate = new IndoorActivityTimeBinCandidate(20);
    expect(candidate.accept(sample(0,20,{ acceleration_unit: "m/s2" }))?.reason).toBe("unqualified_units_or_gravity");
    expect(candidate.accept(sample(0))?.reason).toBe("nonincreasing_source_time_or_index");
    expect(candidate.accept(sample(1,20,{ gravity_included: false }))?.reason).toBe("unqualified_units_or_gravity");
    expect(candidate.accept({ ...sample(2), source_to_session_mapping: { guessedOffset: 0 } })?.reason).toBe("unsupported_session_mapping");
    expect(candidate.accept(sample(3,20,{ acceleration_g: [NaN,0,1] }))?.state).toBe("unknown");
  });

  it("fails finite-derived overflow closed without losing the raw replay guard", () => {
    const candidate = new IndoorActivityTimeBinCandidate(20);
    for (let index = 0; index <= 2; index++) candidate.accept(sample(index,20,{ acceleration_g: [1e308,1e308,1e308] }));
    expect(candidate.estimate().reason).toBe("numeric_overflow");
    expect(() => JSON.stringify(candidate.estimate())).not.toThrow();
    expect(candidate.accept(sample(2))?.reason).toBe("nonincreasing_source_time_or_index");
  });

  it("returned nested metadata mutation cannot alter the retained candidate", () => {
    const candidate = new IndoorActivityTimeBinCandidate(20);
    for (let index = 0; index <= 80; index++) candidate.accept(native(index));
    const before = candidate.estimate(); const changed = candidate.estimate();
    changed.query_source_provenance!.source_time.raw.value = 999;
    changed.query_source_provenance!.source_time.coordinate.numerator = "999";
    changed.window_end!.numerator = "999";
    expect(candidate.estimate()).toEqual(before);
  });

  it("future source changes cannot rewrite any earlier result", () => {
    const run = (future: boolean) => {
      const candidate = new IndoorActivityTimeBinCandidate(20); const output = [];
      for (let index = 0; index <= 180; index++) output.push(candidate.accept(sample(index,20,{
        acceleration_g: [0,0,future && index > 120 ? 3 : 1 + .1*Math.sin(2*Math.PI*index/10)],
      })));
      return output;
    };
    expect(run(true).slice(0,121)).toEqual(run(false).slice(0,121));
  });

  it("retains hand/walk ambiguity, nonzero-axis turn invariance and no heading authority", () => {
    const signal = (turn: boolean) => windows(20,event => {
      const z = 1 + .1*Math.sin(2*Math.PI*event.sample_index/10);
      const rotated = turn && event.sample_index >= 120;
      return { ...event, acceleration_g: rotated ? [-.4,.3,z] : [.3,.4,z] };
    });
    const walking = signal(false); const hand = signal(false); const turning = signal(true);
    expect(hand).toEqual(walking); expect(turning).toEqual(walking);
    expect(walking.every(cue => cue.state === "locomotion_candidate")).toBe(true);
    turning.forEach(withoutAuthority);
  });

  it("keeps the DC-step and18Hz point-sampling failure controls visible", () => {
    const dc = windows(20,event => ({ ...event, acceleration_g: [0,0,event.sample_index < 120 ? 1 : 1.2] }));
    expect(dc.some(cue => cue.state === "locomotion_candidate")).toBe(true);
    const alias = windows(20,event => ({ ...event,
      acceleration_g: [0,0,1 + .1*Math.sin(2*Math.PI*18*event.sample_index/20)] }));
    expect(alias.every(cue => cue.state === "locomotion_candidate")).toBe(true);
    alias.forEach(withoutAuthority);
  });
});

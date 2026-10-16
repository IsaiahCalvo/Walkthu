/** Provisional source-time periodicity cue; never a walking, ZUPT, heading or pose authority. */
export type ActivitySourceTime =
  | { kind: "integer-ns"; unit: "ns"; value: string }
  | { kind: "binary64"; unit: "s" | "ms"; value: number;
      semantics: "acquisition"; qualification: "conditional-api-profile" };

export type ActivityTimeBinInput = {
  source_clock: string;
  frame_id: string;
  epoch: string;
  adapter_epoch: string;
  clock_kind: string;
  sample_index: number;
  source_time: ActivitySourceTime;
  source_domain_available_time?: ActivitySourceTime | null;
  acceleration_unit: string;
  gravity_included: boolean;
  acceleration_g: readonly number[];
  source_to_session_mapping?: null;
};

export type ActivityExactSourceCoordinate = {
  numerator: string;
  denominator: string;
  unit: "source-seconds";
};

export type ActivityTimeProvenance = {
  raw: ActivitySourceTime;
  binary64_bits: string | null;
  coordinate: ActivityExactSourceCoordinate;
  derivation: "exact-rational-unit-conversion-not-acquisition-precision";
};

export type ActivityTimeBinProvenance = {
  source_clock: string;
  frame_id: string;
  epoch: string;
  adapter_epoch: string;
  clock_kind: string;
  sample_index: number;
  source_time: ActivityTimeProvenance;
  source_domain_available_time: ActivityTimeProvenance | null;
  acceleration_unit: string | null;
  gravity_included: boolean | null;
  source_to_session_mapping: null;
};

export type ActivityTimeBinCue = {
  state: "unknown" | "stationary_candidate" | "locomotion_candidate";
  reason: string;
  deviation_g: number | null;
  periodicity: number | null;
  lag_bins: number | null;
  query_kind: "reset" | "completed_bin";
  query_source_provenance: ActivityTimeBinProvenance | null;
  first_used_source_provenance: ActivityTimeBinProvenance | null;
  last_used_source_provenance: ActivityTimeBinProvenance | null;
  query_bin_end: ActivityExactSourceCoordinate | null;
  window_start: ActivityExactSourceCoordinate | null;
  window_end: ActivityExactSourceCoordinate | null;
  window_samples: number;
  profile_rate_hz: 20 | 50;
  source_segment: number;
  protocol_id: "causal-time-bin-exact-source-v1";
  evidence_tier: "provisional-periodic-magnitude-not-locomotion-proof";
  walking_heading_rad: null;
  position_m: null;
  floor: null;
  physical_stationary_proof: null;
  native_hardware_qualification: null;
  source_to_session_mapping: null;
};

type Rational = { n: bigint; d: bigint };
type Block = { mean: number; samples: number; first: ActivityTimeBinProvenance; last: ActivityTimeBinProvenance };
const MAX_NS = (BigInt("1") << BigInt("63")) - BigInt("1");
const BIN: Rational = { n: BigInt("1"), d: BigInt("10") };
const WINDOW_BINS = 40;
const MAX_CONTEXTS = 8;
const PROFILE = {
  20: { low: 30, high: 70, gap: 100, samplesLow: 64, samplesHigh: 96 },
  50: { low: 12, high: 28, gap: 40, samplesLow: 160, samplesHigh: 240 },
} as const;
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const identifier = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim().length > 0;
const fail = (reason: string): never => { throw new TypeError(reason); };
const REASONS = new Set(["invalid_event", "invalid_source_timestamp", "invalid_binary64", "unqualified_source_clock",
  "source_coordinate_capacity", "invalid_source_scope", "invalid_source_index", "unsupported_session_mapping",
  "invalid_source_availability", "unqualified_units_or_gravity", "missing_acceleration", "numeric_overflow",
  "empty_or_skipped_time_bin", "bin_capacity"]);
const reasonOf = (error: unknown, fallback: string) =>
  error instanceof TypeError && REASONS.has(error.message) ? error.message : fallback;

function own(value: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (descriptor && !("value" in descriptor)) return fail("invalid_event");
  return descriptor?.value;
}

function rational(n: bigint, d: bigint): Rational {
  if (d <= BigInt("0")) return fail("invalid_source_timestamp");
  let a = n < BigInt("0") ? -n : n;
  let b = d;
  while (b !== BigInt("0")) [a, b] = [b, a % b];
  return { n: n / a, d: d / a };
}
const compare = (a: Rational, b: Rational) => {
  const delta = a.n * b.d - b.n * a.d;
  return delta < BigInt("0") ? -1 : delta > BigInt("0") ? 1 : 0;
};
const subtract = (a: Rational, b: Rational) => rational(a.n * b.d - b.n * a.d, a.d * b.d);
const addBins = (a: Rational, bins: number) => rational(a.n * BigInt("10") + BigInt(bins) * a.d, a.d * BigInt("10"));
const coordinate = (a: Rational): ActivityExactSourceCoordinate =>
  ({ numerator: a.n.toString(), denominator: a.d.toString(), unit: "source-seconds" });

/** Bits of the JSON-parsed Double; this does not attest the original native capture precision. */
export function activityDoubleBits(value: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return fail("invalid_binary64");
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value, false);
  return view.getUint32(0, false).toString(16).padStart(8, "0") +
    view.getUint32(4, false).toString(16).padStart(8, "0");
}

function parseTime(input: unknown): { value: Rational; provenance: ActivityTimeProvenance; encoding: string } {
  if (!record(input)) return fail("invalid_source_timestamp");
  const fields = ["kind", "unit", "value", "semantics", "qualification"];
  input = Object.fromEntries(fields.map(key => [key, own(input as object, key)]));
  const time = input as Record<string, unknown>;
  let raw: ActivitySourceTime;
  let value: Rational;
  let bits: string | null = null;
  let encoding: string;
  if (time.kind === "integer-ns" && time.unit === "ns") {
    if (typeof time.value !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(time.value)) return fail("invalid_source_timestamp");
    const ns = BigInt(time.value);
    if (ns > MAX_NS) return fail("invalid_source_timestamp");
    value = rational(ns, BigInt("1000000000"));
    raw = { kind: "integer-ns", unit: "ns", value: time.value };
    encoding = "integer-ns";
  } else if (time.kind === "binary64" && (time.unit === "s" || time.unit === "ms")) {
    if (typeof time.value !== "number" || !Number.isFinite(time.value) || time.value < 0) return fail("invalid_source_timestamp");
    if (time.semantics !== "acquisition" || time.qualification !== "conditional-api-profile") return fail("unqualified_source_clock");
    bits = activityDoubleBits(time.value);
    const word = BigInt(`0x${bits}`);
    const exponent = Number((word >> BigInt("52")) & BigInt("0x7ff"));
    const fraction = word & ((BigInt("1") << BigInt("52")) - BigInt("1"));
    let numerator = exponent === 0 ? fraction : fraction + (BigInt("1") << BigInt("52"));
    let denominator = BigInt("1");
    const power = exponent === 0 ? -1074 : exponent - 1023 - 52;
    if (power >= 0) numerator <<= BigInt(power);
    else denominator <<= BigInt(-power);
    if (time.unit === "ms") denominator *= BigInt("1000");
    value = rational(numerator, denominator);
    if (compare(value, { n: MAX_NS, d: BigInt("1000000000") }) > 0) return fail("source_coordinate_capacity");
    raw = { kind: "binary64", unit: time.unit, value: time.value,
      semantics: "acquisition", qualification: "conditional-api-profile" };
    encoding = `binary64:${time.unit}:conditional-api-profile`;
  } else return fail("invalid_source_timestamp");
  return { value, encoding, provenance: { raw, binary64_bits: bits, coordinate: coordinate(value),
    derivation: "exact-rational-unit-conversion-not-acquisition-precision" } };
}

/** Whitelisted, JSON-compatible source metadata; arbitrary caller extras never enter snapshots. */
export function exactActivitySourceTime(input: unknown): ActivityTimeProvenance {
  return parseTime(input).provenance;
}

const cloneTime = (time: ActivityTimeProvenance): ActivityTimeProvenance =>
  ({ ...time, raw: { ...time.raw }, coordinate: { ...time.coordinate } });
const cloneSource = (value: ActivityTimeBinProvenance | null): ActivityTimeBinProvenance | null => value && ({
  ...value, source_time: cloneTime(value.source_time),
  source_domain_available_time: value.source_domain_available_time && cloneTime(value.source_domain_available_time),
});
const cloneCue = (value: ActivityTimeBinCue): ActivityTimeBinCue => ({ ...value,
  query_source_provenance: cloneSource(value.query_source_provenance),
  first_used_source_provenance: cloneSource(value.first_used_source_provenance),
  last_used_source_provenance: cloneSource(value.last_used_source_provenance),
  query_bin_end: value.query_bin_end && { ...value.query_bin_end },
  window_start: value.window_start && { ...value.window_start },
  window_end: value.window_end && { ...value.window_end },
});

// Partial sums retain small contributions without allowing intermediate Infinity as evidence.
function sum(values: readonly number[]): number {
  const partials: number[] = [];
  for (const original of values) {
    let x = original;
    let size = 0;
    for (let y of partials) {
      if (Math.abs(x) < Math.abs(y)) [x, y] = [y, x];
      const high = x + y;
      const low = y - (high - x);
      if (!Number.isFinite(high) || !Number.isFinite(low)) return fail("numeric_overflow");
      if (low !== 0) partials[size++] = low;
      x = high;
    }
    partials.length = size;
    partials.push(x);
  }
  let total = 0;
  for (let index = partials.length - 1; index >= 0; index--) total += partials[index];
  if (!Number.isFinite(total)) return fail("numeric_overflow");
  return total;
}

function cleanInput(event: unknown) {
  if (!record(event)) return fail("invalid_event");
  const fields = ["source_clock", "frame_id", "epoch", "adapter_epoch", "clock_kind", "sample_index", "source_time",
    "source_domain_available_time", "acceleration_unit", "gravity_included", "acceleration_g", "source_to_session_mapping"];
  const input = Object.fromEntries(fields.map(key => [key, own(event, key)]));
  const keys = ["source_clock", "frame_id", "epoch", "adapter_epoch", "clock_kind"] as const;
  if (keys.some(key => !identifier(input[key]))) return fail("invalid_source_scope");
  if (!Number.isSafeInteger(input.sample_index) || (input.sample_index as number) < 0) return fail("invalid_source_index");
  if (input.source_to_session_mapping != null) return fail("unsupported_session_mapping");
  const source = parseTime(input.source_time);
  const available = input.source_domain_available_time == null ? null : parseTime(input.source_domain_available_time);
  if (available && (source.encoding !== available.encoding || compare(available.value, source.value) < 0)) return fail("invalid_source_availability");
  const clean: ActivityTimeBinProvenance = {
    source_clock: input.source_clock as string, frame_id: input.frame_id as string,
    epoch: input.epoch as string, adapter_epoch: input.adapter_epoch as string,
    clock_kind: input.clock_kind as string, sample_index: input.sample_index as number,
    source_time: source.provenance, source_domain_available_time: available?.provenance ?? null,
    acceleration_unit: typeof input.acceleration_unit === "string" && input.acceleration_unit.length <= 32 ? input.acceleration_unit : null,
    gravity_included: typeof input.gravity_included === "boolean" ? input.gravity_included : null,
    source_to_session_mapping: null,
  };
  const rawKey = JSON.stringify([clean.source_clock, clean.frame_id, clean.epoch, clean.clock_kind, source.encoding]);
  return { input, clean, stamp: source.value, rawKey, context: JSON.stringify([rawKey, clean.adapter_epoch]) };
}

function magnitude(input: Record<string, unknown>, clean: ActivityTimeBinProvenance): number {
  if (!["native-source", "distributed-recording"].includes(clean.clock_kind)) return fail("unqualified_source_clock");
  if (clean.acceleration_unit !== "g" || clean.gravity_included !== true) return fail("unqualified_units_or_gravity");
  const xyz = input.acceleration_g;
  if (!Array.isArray(xyz) || xyz.length !== 3) return fail("missing_acceleration");
  const values = [own(xyz, "0"), own(xyz, "1"), own(xyz, "2")];
  if (!values.every(value => typeof value === "number" && Number.isFinite(value))) return fail("missing_acceleration");
  const result = Math.hypot(values[0] as number, values[1] as number, values[2] as number);
  if (!Number.isFinite(result)) return fail("numeric_overflow");
  return result;
}

export class IndoorActivityTimeBinCandidate {
  private readonly watermarks = new Map<string, { stamp: Rational; index: number }>();
  private context: string | null = null;
  private sealed = false;
  private segment = 0;
  private blocks: Block[] = [];
  private pending: number[] = [];
  private first: ActivityTimeBinProvenance | null = null;
  private last: ActivityTimeBinProvenance | null = null;
  private anchor: Rational | null = null;
  private lastStamp: Rational | null = null;
  private binIndex = 0;
  private output: ActivityTimeBinCue;

  constructor(readonly rateHz: 20 | 50) {
    if (rateHz !== 20 && rateHz !== 50) throw new TypeError("Only frozen20/50Hz profiles are supported");
    this.output = this.unknown("startup");
  }

  private unknown(reason: string, source: ActivityTimeBinProvenance | null = null): ActivityTimeBinCue {
    return { state: "unknown", reason, deviation_g: null, periodicity: null, lag_bins: null,
      query_kind: "reset", query_source_provenance: cloneSource(source), first_used_source_provenance: null,
      last_used_source_provenance: null, query_bin_end: null, window_start: null, window_end: null,
      window_samples: 0, profile_rate_hz: this.rateHz, source_segment: this.segment,
      protocol_id: "causal-time-bin-exact-source-v1", evidence_tier: "provisional-periodic-magnitude-not-locomotion-proof",
      walking_heading_rad: null, position_m: null, floor: null, physical_stationary_proof: null,
      native_hardware_qualification: null, source_to_session_mapping: null };
  }

  private clear(reason: string, source: ActivityTimeBinProvenance | null = null) {
    this.blocks = []; this.pending = []; this.first = this.last = null;
    this.anchor = this.lastStamp = null;
    if (this.segment === Number.MAX_SAFE_INTEGER) { this.sealed = true; reason = "segment_counter_capacity"; }
    else this.segment++;
    this.output = this.unknown(reason, source);
  }

  resetExternal(reason = "external_reset"): ActivityTimeBinCue {
    this.clear(identifier(reason) ? reason : "external_reset");
    return this.estimate();
  }

  estimate(): ActivityTimeBinCue { return cloneCue(this.output); }

  private seed(clean: ActivityTimeBinProvenance, stamp: Rational, context: string, value: number) {
    this.context = context; this.anchor = this.lastStamp = stamp; this.binIndex = 0;
    this.pending = [value]; this.first = this.last = clean;
  }

  private evaluate(clean: ActivityTimeBinProvenance, edge: Rational): ActivityTimeBinCue {
    const result = this.unknown("insufficient_past_window", clean);
    const count = this.blocks.reduce((total, block) => total + block.samples, 0);
    Object.assign(result, { query_kind: "completed_bin", query_bin_end: coordinate(edge), window_samples: count,
      first_used_source_provenance: cloneSource(this.blocks[0].first),
      last_used_source_provenance: cloneSource(this.blocks[this.blocks.length - 1].last) });
    if (this.blocks.length < WINDOW_BINS) return result;
    result.window_start = coordinate(addBins(edge, -WINDOW_BINS)); result.window_end = coordinate(edge);
    const profile = PROFILE[this.rateHz];
    if (count < profile.samplesLow || count > profile.samplesHigh) {
      result.reason = "observed_window_cadence_mismatch"; return result;
    }
    const values = this.blocks.map(block => block.mean);
    const mean = sum(values) / WINDOW_BINS;
    const centered = values.map(value => value - mean);
    const deviation = Math.sqrt(sum(centered.map(value => value * value)) / WINDOW_BINS);
    let periodicity = -Infinity;
    let selectedLag = 3;
    for (let lag = 3; lag <= 10; lag++) {
      const a = centered.slice(lag); const b = centered.slice(0, -lag);
      const denominator = Math.sqrt(sum(a.map(value => value * value)) * sum(b.map(value => value * value)));
      const correlation = denominator ? sum(a.map((value, index) => value * b[index])) / denominator : 0;
      if (!Number.isFinite(denominator) || !Number.isFinite(correlation)) return fail("numeric_overflow");
      const bounded = Math.max(-1, Math.min(1, correlation));
      if (bounded > periodicity) { periodicity = bounded; selectedLag = lag; }
    }
    if (![mean, deviation, periodicity].every(Number.isFinite)) return fail("numeric_overflow");
    Object.assign(result, { deviation_g: deviation, periodicity, lag_bins: selectedLag, reason: "ambiguous_motion" });
    if (deviation <= .015) { result.state = "stationary_candidate"; result.reason = "low_magnitude_variation"; }
    else if (deviation >= .04 && periodicity >= .50) { result.state = "locomotion_candidate"; result.reason = "periodic_dynamic_magnitude"; }
    return result;
  }

  accept(event: unknown): ActivityTimeBinCue | null {
    let parsed: ReturnType<typeof cleanInput>;
    try { parsed = cleanInput(event); }
    catch (error) { this.clear(reasonOf(error, "invalid_event")); return this.estimate(); }
    const { input, clean, stamp, rawKey, context } = parsed;
    if (this.sealed) { this.clear("context_capacity_requires_fresh_candidate", clean); return this.estimate(); }
    const previous = this.watermarks.get(rawKey);
    if (previous && (compare(stamp, previous.stamp) <= 0 || clean.sample_index <= previous.index)) {
      this.clear("nonincreasing_source_time_or_index", clean); return this.estimate();
    }
    if (!previous && this.watermarks.size >= MAX_CONTEXTS) {
      this.sealed = true; this.clear("context_capacity_requires_fresh_candidate", clean); return this.estimate();
    }
    this.watermarks.set(rawKey, { stamp, index: clean.sample_index });
    let value: number;
    try { value = magnitude(input, clean); }
    catch (error) { this.clear(reasonOf(error, "invalid_acceleration"), clean); return this.estimate(); }
    if (context !== this.context || !this.anchor || !this.lastStamp) {
      this.clear(context !== this.context ? "new_source_context" : "fresh_window", clean);
      this.seed(clean, stamp, context, value); return this.estimate();
    }
    const profile = PROFILE[this.rateHz];
    const delta = subtract(stamp, this.lastStamp);
    const reason = compare(delta, { n: BigInt(profile.gap), d: BigInt("1000") }) > 0 ? "source_gap" :
      compare(delta, { n: BigInt(profile.low), d: BigInt("1000") }) < 0 || compare(delta, { n: BigInt(profile.high), d: BigInt("1000") }) > 0 ? "source_cadence_mismatch" : null;
    if (reason) { this.clear(reason, clean); this.seed(clean, stamp, context, value); return this.estimate(); }
    const relative = subtract(stamp, this.anchor);
    const current = relative.n * BIN.d / (relative.d * BIN.n);
    if (current > BigInt(this.binIndex) + BigInt("1") || current < BigInt(this.binIndex)) {
      this.clear("empty_or_skipped_time_bin", clean); this.seed(clean, stamp, context, value); return this.estimate();
    }
    let result: ActivityTimeBinCue | null = null;
    try {
      if (current === BigInt(this.binIndex) + BigInt("1")) {
        if (!this.pending.length || !this.first || !this.last) return fail("empty_or_skipped_time_bin");
        const mean = sum(this.pending) / this.pending.length;
        if (!Number.isFinite(mean)) return fail("numeric_overflow");
        this.blocks.push({ mean, samples: this.pending.length, first: this.first, last: this.last });
        if (this.blocks.length > WINDOW_BINS) this.blocks.shift();
        this.output = this.evaluate(clean, addBins(this.anchor, Number(current))); result = this.estimate();
        this.pending = []; this.first = null; this.binIndex = Number(current);
      }
      if (this.pending.length >= 10) return fail("bin_capacity");
      this.pending.push(value); this.first = this.first ?? clean; this.last = clean; this.lastStamp = stamp;
    } catch (error) {
      this.clear(reasonOf(error, "numeric_overflow"), clean);
      this.seed(clean, stamp, context, value); return this.estimate();
    }
    return result;
  }
}

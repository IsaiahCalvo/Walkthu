/** Frozen original HARTH pilot rule. Availability is not proof of walking or movement. */
export const INDOOR_ACTIVITY_CONFIG = Object.freeze({
  protocol_id: "harth-causal-eligibility-pilot-v1",
  samples_per_block: 5,
  window_blocks: 40,
  gap_limit_ms: 40,
  min_deviation_g: 0.04,
  stationary_max_deviation_g: 0.015,
  min_periodicity: 0.50,
  autocorrelation_lags: Object.freeze([3, 4, 5, 6, 7, 8, 9, 10]),
  nominal_rate_hz: 50,
} as const);

export type IndoorActivityProvenance = {
  source_clock: string;
  frame_id: string;
  epoch: string;
  sample_index: number;
  timestamp_ms: number;
  acceleration_unit: "g";
  gravity_included: true;
};

/** Source-clock time, not a fabricated session acquisition/receipt mapping. */
export type IndoorActivitySample = IndoorActivityProvenance & {
  acceleration_g: readonly [number, number, number];
};

export type IndoorActivityReason = "startup" | "invalid_event" | "invalid_source_contract" |
  "new_source_context" | "nonincreasing_source_time" | "source_gap" | "missing_acceleration" |
  "numeric_overflow" | "insufficient_past_window" | "ambiguous_motion" |
  "low_magnitude_variation" | "periodic_dynamic_magnitude";

/** A provisional magnitude cue; even locomotion_candidate must not authorize displacement. */
export type IndoorActivityCue = {
  state: "unknown" | "stationary_candidate" | "locomotion_candidate";
  reason: IndoorActivityReason;
  deviation_g: number | null;
  periodicity: number | null;
  lag_blocks: number | null;
  walking_heading_rad: null;
  position_m: null;
  source_provenance: IndoorActivityProvenance | null;
  source_segment: number;
  protocol_id: typeof INDOOR_ACTIVITY_CONFIG.protocol_id;
  evidence_tier: "body_mounted_periodic_motion_candidate";
};

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const id = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const provenance = (event: IndoorActivityProvenance): IndoorActivityProvenance => ({
  source_clock: event.source_clock, frame_id: event.frame_id, epoch: event.epoch,
  sample_index: event.sample_index, timestamp_ms: event.timestamp_ms,
  acceleration_unit: event.acceleration_unit, gravity_included: event.gravity_included,
});

// Compensated summation preserves small contributions without averaging away overflow.
// Python's math.fsum is the source reference; cross-runtime numeric parity is tolerance based.
function sum(values: readonly number[]): number {
  let total = 0;
  let correction = 0;
  for (const value of values) {
    const next = total + value;
    if (!finite(next)) throw new RangeError("Numeric overflow");
    correction += Math.abs(total) >= Math.abs(value) ? (total - next) + value : (value - next) + total;
    total = next;
  }
  const result = total + correction;
  if (!finite(result)) throw new RangeError("Numeric overflow");
  return result;
}

/** Past-only five-sample blocks and forty-block window, with no labels or yaw input. */
export class IndoorActivityEligibility {
  private readonly pending: number[] = [];
  private readonly blocks: number[] = [];
  private readonly watermarks = new Map<string, { timestamp: number; index: number }>();
  private context: string | null = null;
  private lastTimestamp: number | null = null;
  private lastIndex: number | null = null;
  private segment = 0;
  private output: IndoorActivityCue = this.unknown("startup");

  private unknown(reason: IndoorActivityReason, event?: IndoorActivityProvenance): IndoorActivityCue {
    return { state: "unknown", reason, deviation_g: null, periodicity: null, lag_blocks: null,
      walking_heading_rad: null, position_m: null,
      source_provenance: event ? provenance(event) : null, source_segment: this.segment,
      protocol_id: INDOOR_ACTIVITY_CONFIG.protocol_id,
      evidence_tier: "body_mounted_periodic_motion_candidate" };
  }

  private reset(reason: IndoorActivityReason, event?: IndoorActivityProvenance) {
    this.pending.length = 0;
    this.blocks.length = 0;
    this.lastTimestamp = null;
    this.lastIndex = null;
    this.segment += 1;
    this.output = this.unknown(reason, event);
  }

  estimate(): IndoorActivityCue {
    return { ...this.output,
      source_provenance: this.output.source_provenance ? provenance(this.output.source_provenance) : null };
  }

  /** Complete blocks emit snapshots; failures emit unknown immediately; partial blocks return null. */
  accept(input: unknown): IndoorActivityCue | null {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      this.reset("invalid_event");
      return this.estimate();
    }
    const event = input as IndoorActivitySample;
    if (![event.source_clock, event.frame_id, event.epoch].every(id) ||
        !finite(event.timestamp_ms) || !Number.isSafeInteger(event.sample_index) ||
        event.acceleration_unit !== "g" || event.gravity_included !== true) {
      // Python has arbitrary-size integer indices; JS must not silently round their identity.
      this.reset("invalid_source_contract");
      return this.estimate();
    }
    const context = JSON.stringify([event.source_clock, event.frame_id, event.epoch]);
    const timestamp = event.timestamp_ms;
    const index = event.sample_index;
    const watermark = this.watermarks.get(context);
    if (watermark && (timestamp <= watermark.timestamp || index <= watermark.index)) {
      this.reset("nonincreasing_source_time", event);
      return this.estimate();
    }
    // Malformed acceleration cannot rewind the already observed source clock/index.
    this.watermarks.set(context, { timestamp, index });
    if (this.context !== context) {
      this.reset("new_source_context", event);
      this.context = context;
    } else if (this.lastTimestamp !== null &&
        (timestamp - this.lastTimestamp > INDOOR_ACTIVITY_CONFIG.gap_limit_ms || index !== this.lastIndex! + 1)) {
      this.reset("source_gap", event);
    }
    const xyz = event.acceleration_g;
    if (!Array.isArray(xyz) || xyz.length !== 3 || !Array.from(xyz).every(finite)) {
      this.reset("missing_acceleration", event);
      return this.estimate();
    }
    const magnitude = Math.hypot(...xyz);
    if (!finite(magnitude)) {
      this.reset("numeric_overflow", event);
      return this.estimate();
    }
    this.lastTimestamp = timestamp;
    this.lastIndex = index;
    this.pending.push(magnitude);
    if (this.pending.length < INDOOR_ACTIVITY_CONFIG.samples_per_block) return null;
    let deviation: number;
    let periodicity = -Infinity;
    let lag = 0;
    try {
      const block = sum(this.pending) / this.pending.length;
      this.blocks.push(block);
      if (this.blocks.length > INDOOR_ACTIVITY_CONFIG.window_blocks) this.blocks.shift();
      this.pending.length = 0;
      if (this.blocks.length < INDOOR_ACTIVITY_CONFIG.window_blocks) {
        this.output = this.unknown("insufficient_past_window", event);
        return this.estimate();
      }
      const mean = sum(this.blocks) / this.blocks.length;
      const centered = this.blocks.map(value => value - mean);
      deviation = Math.sqrt(sum(centered.map(value => value * value)) / centered.length);
      if (!finite(deviation)) throw new RangeError("Numeric overflow");
      for (const candidateLag of INDOOR_ACTIVITY_CONFIG.autocorrelation_lags) {
        const a = centered.slice(candidateLag);
        const b = centered.slice(0, -candidateLag);
        const denominator = Math.sqrt(sum(a.map(value => value * value)) * sum(b.map(value => value * value)));
        if (!finite(denominator)) throw new RangeError("Numeric overflow");
        const correlation = denominator ? sum(a.map((value, i) => value * b[i])) / denominator : 0;
        if (!finite(correlation)) throw new RangeError("Numeric overflow");
        const bounded = Math.max(-1, Math.min(1, correlation));
        // Match Python max's first occurrence on exact ties.
        if (bounded > periodicity) { periodicity = bounded; lag = candidateLag; }
      }
    } catch {
      this.reset("numeric_overflow", event);
      return this.estimate();
    }
    this.output = { ...this.unknown("ambiguous_motion", event), deviation_g: deviation,
      periodicity, lag_blocks: lag };
    if (deviation <= INDOOR_ACTIVITY_CONFIG.stationary_max_deviation_g) {
      this.output.state = "stationary_candidate";
      this.output.reason = "low_magnitude_variation";
    } else if (deviation >= INDOOR_ACTIVITY_CONFIG.min_deviation_g && periodicity >= INDOOR_ACTIVITY_CONFIG.min_periodicity) {
      this.output.state = "locomotion_candidate";
      this.output.reason = "periodic_dynamic_magnitude";
    }
    return this.estimate();
  }
}

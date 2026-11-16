// Cross-checks the worn tracker against the phone or iPad Walkthru runs on.
// The tracker is strapped to the body, so it stays the main source. The phone moves around (hand,
// table, bag), so it is only a witness: do the two say the same thing, and if not, why not?
//
// Plain data in, verdicts out. No sensors are read here, so this runs the same on web, phone and
// in tests. No camera and no AR: this feature never uses them.
//
// Three rules hold everywhere below:
//  1. Compare changes only, never absolute values. The devices sit at different heights, face
//     different ways, and their barometers and compasses have different offsets.
//  2. The phone can lower trust in the path or explain a gap. It never moves a Node by itself.
//  3. Agreement on a Floor change is weaker proof than it looks. Both barometers sit in the same
//     air, so air handling, doors and weather move both together. Two matching height changes
//     prove both sensors work and both devices are together; they do not prove the walker changed
//     Floors. So a matched Floor change adds almost nothing to the confidence (see WEIGHT.floorBoth).
import type { ClockFit } from "./clock";
import { toAppMs } from "./clock";
import type { FloorTrack, MotionResult } from "./motion";
import type { MagSample } from "./protocol";

// ---------------------------------------------------------------- inputs

/** App time in ms (the same clock as Walkthru's audio, photos and Nodes). */
export type AppMs = number;
export type Span = { fromMs: AppMs; toMs: AppMs };

/** What the tracker saw, already in app time (use `trackerSideFromMotion` to build it). */
export type TrackerSide = {
  startMs: AppMs;
  endMs: AppMs;
  /** Time of each step (foot strike). */
  stepsMs: AppMs[];
  /** Stretches where the tracker was truly motionless. */
  still?: Span[];
  floorChanges?: TrackerFloorChange[];
  /** Heading over time, turning left is positive. Only changes are used. */
  yaw?: { ms: AppMs; rad: number }[];
  /** Strength of the magnetic field over time, in microtesla. */
  magUt?: { ms: AppMs; ut: number }[];
  /** Stretches with no tracker data at all (off, flat battery, out of range and no backlog yet). */
  gaps?: Span[];
  /** Length of the tracked path, for the whole-walk distance check. */
  pathLengthM?: number;
};
export type TrackerFloorChange = {
  /** When the new Floor was reached. */
  ms: AppMs;
  /** When the climb began, if known. */
  startedMs?: AppMs;
  direction: "up" | "down";
  /** How many Floors (default 1). */
  floors?: number;
  /** Height change in metres, if known (else floors x floorHeightM). */
  heightM?: number;
  kind?: "stairs" | "elevator";
};

export type PhoneActivityKind = "stationary" | "walking" | "running" | "automotive" | "cycling" | "unknown";

/**
 * What the phone saw. Every stream is optional; give what the device has.
 * All times are app time. One constant clock error across all streams is found and removed.
 */
export type PhoneSide = {
  /** Time of each step, from the app's own step detection on device motion, or Android TYPE_STEP_DETECTOR. Needed to line up the clocks. */
  stepTimesMs?: AppMs[];
  /** Apple CMPedometer history or live updates, as counts per time window. */
  pedometer?: PhonePedometerWindow[];
  /** Android TYPE_STEP_COUNTER: steps since boot, read now and then. Only the differences are used. */
  stepCounter?: { ms: AppMs; count: number }[];
  /** Apple CMMotionActivity or Android activity transitions. Each entry holds until the next one. */
  activity?: { ms: AppMs; kind: PhoneActivityKind; confidence?: "low" | "medium" | "high" }[];
  /** Apple CMAltimeter relative altitude, in metres. */
  altitude?: { ms: AppMs; relM: number }[];
  /** Android TYPE_PRESSURE (or any barometer), in hPa. Used when `altitude` is absent. */
  pressure?: { ms: AppMs; hPa: number }[];
  /** Device-motion turn rate about the vertical (rotation rate along gravity), in rad/s, left positive. */
  turnRate?: { ms: AppMs; radPerS: number }[];
  /** Heading about the vertical, in radians, left positive. Used instead of `turnRate` when given. May wrap. */
  yaw?: { ms: AppMs; rad: number }[];
  /** Strength of the calibrated magnetic field, in microtesla. */
  magUt?: { ms: AppMs; ut: number }[];
  /** Bluetooth signal strength of the tracker as the phone sees it, in dBm. */
  trackerRssi?: { ms: AppMs; dbm: number }[];
  /** Stretches where the Bluetooth link to the tracker was down. */
  linkLost?: Span[];
  /** Taps on the plan, Node drops, photos: proof the phone was in the walker's hand then. */
  inHandMs?: AppMs[];
  /** Stretches where the app was asleep, so live streams (`stepTimesMs`) have nothing. History streams still count. */
  liveGaps?: Span[];
};
export type PhonePedometerWindow = Span & {
  steps: number;
  distanceM?: number;
  floorsUp?: number;
  floorsDown?: number;
  /** Steps per minute, if the phone gives it. */
  cadenceSpm?: number;
};

export type CrossCheckOptions = {
  windowMs?: number;
  /** Assumed height of one Floor when the tracker gives none. */
  floorHeightM?: number;
  /** How far apart the clocks may be when searching for the offset. */
  maxClockLagMs?: number;
  /** How many of the worst windows the summary lists. */
  worstCount?: number;
  thresholds?: Partial<CrossCheckThresholds>;
};

export type CrossCheckThresholds = {
  /** One says moving, the other still, for this long. */
  movingMismatchS: number;
  /** Step counts differ by more than this many steps AND more than `stepsFraction`. */
  stepsAbs: number;
  stepsFraction: number;
  /** Steps per minute apart. */
  cadenceSpm: number;
  /** Whole-walk step totals apart. */
  totalStepsFraction: number;
  /** Whole-walk distance apart (phone distance is rough indoors). */
  totalDistanceFraction: number;
  /** Floor change times this far apart still count as the same event. */
  floorTimeMs: number;
  /** Height changes this far apart do not match. */
  floorHeightM: number;
  /** A turn of at least this much on one device... */
  turnMinDeg: number;
  /** ...where the other device differs by more than this. */
  turnDiffDeg: number;
  /** A device's field moves this far from its own walk median while the other stays steady. */
  magJumpUt: number;
  /** Below this the phone is far from the tracker. To be tuned on real devices. */
  rssiWeakDbm: number;
  /** A clock error above this is a fault worth noting. */
  clockBadMs: number;
  /** A path window below this confidence counts as low confidence. */
  lowConfidence: number;
};

export const CROSSCHECK_DEFAULTS: CrossCheckThresholds = Object.freeze({
  movingMismatchS: 10,
  stepsAbs: 5,
  stepsFraction: 0.15,
  cadenceSpm: 10,
  totalStepsFraction: 0.1,
  totalDistanceFraction: 0.2,
  floorTimeMs: 20_000,
  floorHeightM: 1.5,
  turnMinDeg: 45,
  turnDiffDeg: 25,
  magJumpUt: 15,
  rssiWeakDbm: -85,
  clockBadMs: 500,
  lowConfidence: 0.4,
});

// ---------------------------------------------------------------- outputs

export type Verdict = "agree" | "disagree" | "unknown";
export type SignalName = "moving" | "steps" | "cadence" | "floor" | "turn" | "magnetic";
/** `tracker` and `phone` are the compared numbers: seconds moving, steps, steps per minute, metres of height change, degrees of the biggest turn, microtesla away from the walk median. */
export type SignalCheck = { verdict: Verdict; tracker: number | null; phone: number | null };

export type CrossCheckCause =
  | "none"
  | "no-phone-data"
  | "phone-set-down"
  | "phone-left-behind"
  | "tracker-not-worn"
  | "tracker-silent"
  | "tracker-worn-loose"
  | "phone-in-hand"
  | "floor-change-tracker-only"
  | "floor-change-phone-only"
  | "magnetic-near-tracker"
  | "magnetic-near-phone"
  | "clocks-out-of-line";

/** Short plain sentences for the walk log and the after-walk summary. */
export const CROSSCHECK_CAUSE_TEXT: Record<CrossCheckCause, string> = Object.freeze({
  none: "The phone and the tracker agree.",
  "no-phone-data": "No phone data for this part.",
  "phone-set-down": "The phone was set down.",
  "phone-left-behind": "The phone was left behind.",
  "tracker-not-worn": "The tracker was not moving with you.",
  "tracker-silent": "The tracker sent no data.",
  "tracker-worn-loose": "The tracker counted extra steps. It may be worn loose.",
  "phone-in-hand": "The phone was moving in your hand.",
  "floor-change-tracker-only": "Only the tracker saw a Floor change.",
  "floor-change-phone-only": "Only the phone saw a Floor change.",
  "magnetic-near-tracker": "Something magnetic was near the tracker.",
  "magnetic-near-phone": "Something magnetic was near the phone.",
  "clocks-out-of-line": "The phone and tracker clocks do not line up.",
});

/** The only sentences this module ever asks the app to show the walker. */
export const CROSSCHECK_MESSAGES = Object.freeze({
  trackerOnYou: "Is your tracker on you?",
  clipCloser: "Clip the tracker closer to your body.",
  askFloor: "Did you change Floors?",
});

export type ReactionKind = "none" | "ignore-phone" | "warn-tracker-on-you" | "warn-once" | "ask-floor" | "drop-magnetic";
export type Reaction = {
  kind: ReactionKind;
  /** What to show the walker, when there is something to show. */
  message?: string;
  /** For drop-magnetic: whose magnetic data to drop for this window. */
  device?: "tracker" | "phone";
  /** True when the same message was already given (earlier in the walk for warn-once, in the window before for the others). Do not show it again. */
  repeat?: boolean;
};

export type WindowVerdict = Span & {
  index: number;
  signals: Record<SignalName, SignalCheck>;
  cause: CrossCheckCause;
  causeText: string;
  /** Which device to believe in this window. */
  trust: "tracker" | "phone" | "both" | "neither";
  reaction: Reaction;
  /** 0..1 trust in the path in this window. 0.5 means the phone could not help either way. */
  confidence: number;
  /** From the Bluetooth signal strength. */
  phoneNearTracker: "near" | "far" | "unknown";
};

export type ClockOffsetEstimate = {
  /** True when the step streams lined up clearly enough to trust the result. */
  estimated: boolean;
  /** Phone time minus tracker time, removed from every phone stream before judging. 0 when not estimated. */
  offsetMs: number;
  /** Best guess even when not trusted. */
  candidateMs: number | null;
  /** 0..1: how well the steps line up at the best offset. */
  score: number;
  /** True when the offset is larger than `clockBadMs`: a time sync fault worth a bug report. */
  outOfLine: boolean;
};

export type FloorFinding = {
  ms: AppMs;
  seenBy: "both" | "tracker-only" | "phone-only" | "height-mismatch" | "unchecked";
  trackerM: number | null;
  phoneM: number | null;
  /** "pedometer" is the weakest: Apple's Floor count, which lags and misses elevators. */
  phoneSource: "altimeter" | "pressure" | "pedometer" | null;
};

export type CrossCheckSummary = {
  windows: number;
  windowMs: number;
  clock: ClockOffsetEstimate;
  causes: Record<CrossCheckCause, number>;
  signals: Record<SignalName, { agree: number; disagree: number; unknown: number }>;
  totals: {
    trackerSteps: number;
    phoneSteps: number | null;
    steps: Verdict;
    trackerDistanceM: number | null;
    phoneDistanceM: number | null;
    distance: Verdict;
  };
  floorChanges: { both: number; trackerOnly: number; phoneOnly: number; heightMismatch: number; unchecked: number };
  meanConfidence: number;
  lowConfidenceMs: number;
  /** The windows with the lowest confidence that had a disagreement, worst first. */
  worst: WindowVerdict[];
  /** Plain sentences for the after-walk summary. */
  notes: string[];
};

export type CrossCheckResult = { clock: ClockOffsetEstimate; windows: WindowVerdict[]; floors: FloorFinding[]; summary: CrossCheckSummary };

// ---------------------------------------------------------------- confidence

// Confidence starts at NEUTRAL (the tracker alone, unchecked) and each agreeing signal adds a bit.
// A cause that blames the tracker caps it. A cause that blames the phone puts it back to NEUTRAL:
// the phone is ignored, so the path is neither better nor worse than with no phone at all.
const NEUTRAL = 0.5;
const WEIGHT = {
  moving: 0.1,
  steps: 0.15, // the strongest witness: two separate sensors on two parts of the body counting the same steps
  cadence: 0.05,
  turnSeen: 0.1, // both saw the same real turn
  turnNone: 0.03, // both saw no turn: weak
  floorBoth: 0.03, // both barometers share the same air (rule 3 at the top), so this proves little
  floorFlat: 0.02,
  magnetic: 0.02,
};
const CAP: Partial<Record<CrossCheckCause, number>> = {
  "tracker-not-worn": 0.1,
  "tracker-silent": 0.15,
  "floor-change-tracker-only": 0.3,
  "tracker-worn-loose": 0.35,
  "floor-change-phone-only": 0.4,
  "clocks-out-of-line": NEUTRAL,
  "magnetic-near-tracker": 0.7,
  "phone-in-hand": 0.75,
};

// ---------------------------------------------------------------- small helpers

const DEG = 180 / Math.PI;
const byMs = <T extends { ms: number }>(xs: T[] | undefined): T[] => (xs && xs.length ? [...xs].sort((a, b) => a.ms - b.ms) : []);
const sortedNums = (xs: number[] | undefined): number[] => (xs ? [...xs].filter(Number.isFinite).sort((a, b) => a - b) : []);

/** First index with xs[i] >= v. */
function lowerBound(xs: ArrayLike<number>, v: number): number {
  let lo = 0, hi = xs.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (xs[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}
const countBetween = (xs: number[], a: number, b: number) => lowerBound(xs, b) - lowerBound(xs, a);
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function overlapMs(spans: Span[], a: number, b: number): number {
  let t = 0;
  for (const s of spans) t += Math.max(0, Math.min(b, s.toMs) - Math.max(a, s.fromMs));
  return t;
}

// ---------------------------------------------------------------- clock offset

function lagScore(a: number[], b: number[], lag: number, kernel: number): number {
  let j = 0, sum = 0;
  for (let i = 0; i < a.length; i++) {
    const want = a[i] + lag;
    while (j < b.length - 1 && Math.abs(b[j + 1] - want) <= Math.abs(b[j] - want)) j++;
    const d = Math.abs(b[j] - want);
    if (d < kernel) sum += 1 - d / kernel;
  }
  return sum;
}
function scanLags(a: number[], b: number[], minLag: number, maxLag: number, kernel: number) {
  const step = 20;
  const lags: number[] = [], scores: number[] = [];
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag += step) {
    const s = lagScore(a, b, lag, kernel);
    lags.push(lag);
    scores.push(s);
    if (s > best) best = s;
  }
  // Steps repeat about twice a second, so offsets one step apart score nearly alike. When they tie,
  // take the smallest offset: the clocks are meant to be in line already.
  let bestLag = 0, bestAbs = Infinity, at0 = 0;
  for (let i = 0; i < lags.length; i++) {
    if (Math.abs(lags[i]) <= 100) at0 = Math.max(at0, scores[i]);
    if (scores[i] >= 0.97 * best && Math.abs(lags[i]) < bestAbs) {
      bestLag = lags[i];
      bestAbs = Math.abs(lags[i]);
    }
  }
  let runnerUp = 0;
  for (let i = 0; i < lags.length; i++) if (Math.abs(lags[i] - bestLag) > 200 && scores[i] > runnerUp) runnerUp = scores[i];
  return { bestLag, best, at0, runnerUp };
}

/**
 * Finds the constant clock error between two step streams by sliding one over the other
 * (cross-correlation of step times). Returns phone time minus tracker time.
 * Needs real step times on both sides; counts per window cannot do this.
 */
export function estimateStepClockOffset(trackerStepsMs: number[], phoneStepsMs: number[], opts: { maxLagMs?: number; clockBadMs?: number } = {}): ClockOffsetEstimate {
  const a = sortedNums(trackerStepsMs), b = sortedNums(phoneStepsMs);
  const none: ClockOffsetEstimate = { estimated: false, offsetMs: 0, candidateMs: null, score: 0, outOfLine: false };
  const n = Math.min(a.length, b.length);
  if (n < 20) return none;
  const maxLag = opts.maxLagMs ?? 10_000;
  const kernel = 80; // ms: step times from two devices on one body land within a few tens of ms
  const scan = scanLags(a, b, -maxLag, maxLag, kernel);
  // fine tune: the middle of the leftover differences of the matched pairs
  const left: number[] = [];
  let j = 0;
  for (const t of a) {
    const want = t + scan.bestLag;
    while (j < b.length - 1 && Math.abs(b[j + 1] - want) <= Math.abs(b[j] - want)) j++;
    if (Math.abs(b[j] - want) < kernel) left.push(b[j] - want);
  }
  const candidate = scan.bestLag + (left.length ? median(left) : 0);
  const score = scan.best / n;
  const clear = score >= 0.4 && (scan.best - scan.runnerUp) / n >= 0.05;
  if (!clear) return { ...none, candidateMs: candidate, score };
  return { estimated: true, offsetMs: candidate, candidateMs: candidate, score, outOfLine: Math.abs(candidate) > (opts.clockBadMs ?? CROSSCHECK_DEFAULTS.clockBadMs) };
}

// ---------------------------------------------------------------- series helpers

type Series = { t: number[]; v: number[] };
function unwrapYaw(samples: { ms: number; rad: number }[]): Series {
  const t: number[] = [], v: number[] = [];
  let add = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i) {
      const d = samples[i].rad - samples[i - 1].rad;
      if (d > Math.PI) add -= 2 * Math.PI;
      else if (d < -Math.PI) add += 2 * Math.PI;
    }
    t.push(samples[i].ms);
    v.push(samples[i].rad + add);
  }
  return { t, v };
}
function integrateTurnRate(samples: { ms: number; radPerS: number }[]): Series {
  const t: number[] = [], v: number[] = [];
  let yaw = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i) {
      const dt = (samples[i].ms - samples[i - 1].ms) / 1000;
      if (dt <= 1.5) yaw += 0.5 * (samples[i].radPerS + samples[i - 1].radPerS) * dt; // longer gaps are caught by changeOver()
    }
    t.push(samples[i].ms);
    v.push(yaw);
  }
  return { t, v };
}
/** Mean of the series within 1 s of `ms`: smooths out arm swing and step wobble. */
function smoothAt(s: Series, ms: number): number | null {
  const i0 = lowerBound(s.t, ms - 1000), i1 = lowerBound(s.t, ms + 1000);
  if (i1 <= i0) return null;
  let sum = 0;
  for (let i = i0; i < i1; i++) sum += s.v[i];
  return sum / (i1 - i0);
}
/** Change of the series from a to b, or null when the data has a hole there. */
function changeOver(s: Series, a: number, b: number): number | null {
  const va = smoothAt(s, a), vb = smoothAt(s, b);
  if (va === null || vb === null) return null;
  const i0 = lowerBound(s.t, a - 1000), i1 = lowerBound(s.t, b + 1000);
  for (let i = i0 + 1; i < i1; i++) if (s.t[i] - s.t[i - 1] > 2000) return null;
  return vb - va;
}
function windowMedian(s: Series, a: number, b: number): number | null {
  const i0 = lowerBound(s.t, a), i1 = lowerBound(s.t, b);
  return i1 - i0 >= 3 ? median(s.v.slice(i0, i1)) : null;
}

// ---------------------------------------------------------------- phone height changes

type HeightEvent = { fromMs: number; toMs: number; deltaM: number };

/** One height value per second (mean), then a 5 s median. Only changes matter, so the zero point is free. */
function heightSeries(phone: PhoneSide): { s: Series; source: "altimeter" | "pressure" } | null {
  let raw: { ms: number; m: number }[];
  let source: "altimeter" | "pressure";
  if (phone.altitude && phone.altitude.length) {
    raw = byMs(phone.altitude).map((a) => ({ ms: a.ms, m: a.relM }));
    source = "altimeter";
  } else if (phone.pressure && phone.pressure.length) {
    const p = byMs(phone.pressure);
    const p0 = p[0].hPa;
    raw = p.map((x) => ({ ms: x.ms, m: 44330 * (1 - Math.pow(x.hPa / p0, 1 / 5.255)) }));
    source = "pressure";
  } else return null;
  const t: number[] = [], m: number[] = [];
  let sec = NaN, sum = 0, n = 0, tsum = 0;
  const flush = () => {
    if (n) {
      t.push(tsum / n);
      m.push(sum / n);
    }
  };
  for (const r of raw) {
    if (!Number.isFinite(r.m)) continue;
    const s = Math.floor(r.ms / 1000);
    if (s !== sec) {
      flush();
      sec = s;
      sum = 0;
      n = 0;
      tsum = 0;
    }
    sum += r.m;
    tsum += r.ms;
    n++;
  }
  flush();
  const v = t.map((ti) => median(m.slice(lowerBound(t, ti - 2500), lowerBound(t, ti + 2500))));
  return { s: { t, v }, source };
}

const HEIGHT_GAP_MS = 10_000;
/** Finds stretches where the phone's height moved by most of a Floor and then settled. */
function phoneHeightEvents(s: Series, minRiseM: number): HeightEvent[] {
  const out: HeightEvent[] = [];
  let ref = 0, quiet = 0, i0 = 0;
  const close = (i: number) => {
    const rel = s.v[i] - ref;
    if (Math.abs(rel) >= minRiseM) out.push({ fromMs: s.t[quiet], toMs: s.t[i], deltaM: rel });
  };
  for (let i = 0; i < s.t.length; i++) {
    if (i === 0 || s.t[i] - s.t[i - 1] > HEIGHT_GAP_MS) {
      if (i) close(i - 1);
      // a hole in the data: height changes across it cannot be compared, so start again
      ref = s.v[i];
      quiet = i;
      i0 = i;
      continue;
    }
    const rel = s.v[i] - ref;
    if (Math.abs(rel) < 0.5) {
      // on one level: follow slow weather drift
      ref += rel * Math.min(1, (s.t[i] - s.t[i - 1]) / 60_000);
      quiet = i;
      continue;
    }
    const back = (ms: number) => Math.max(i0, quiet, lowerBound(s.t, s.t[i] - ms));
    if (Math.abs(rel) >= minRiseM) {
      // settled: the last 3 s sit level with the 3 s before them
      const k = back(6000), mid = lowerBound(s.t, s.t[i] - 3000);
      const mean = (x: number, y: number) => s.v.slice(x, y).reduce((p, c) => p + c, 0) / Math.max(1, y - x);
      if (s.t[i] - s.t[k] >= 5000 && mid > k && Math.abs(mean(mid, i + 1) - mean(k, mid)) < 0.35) {
        out.push({ fromMs: s.t[quiet], toMs: s.t[i], deltaM: rel });
        ref = s.v[i];
        quiet = i;
      }
    } else if (s.t[i] - s.t[quiet] > 60_000 && Math.abs(s.v[i] - s.v[back(20_000)]) < 0.3) {
      // drifted part of a Floor and stayed there for a minute: weather or air handling, not a Floor
      ref = s.v[i];
      quiet = i;
    }
  }
  if (s.t.length) close(s.t.length - 1);
  // one climb with a landing or a noisy barometer can come out in pieces: join them
  const joined: HeightEvent[] = [];
  for (const e of out) {
    const last = joined[joined.length - 1];
    if (last && Math.sign(last.deltaM) === Math.sign(e.deltaM) && e.fromMs - last.toMs < 15_000) {
      last.toMs = e.toMs;
      last.deltaM += e.deltaM;
    } else joined.push({ ...e });
  }
  return joined;
}
function heightCovered(s: Series, a: number, b: number): boolean {
  const i0 = lowerBound(s.t, a), i1 = lowerBound(s.t, b);
  if (i1 - i0 < 2) return false;
  if (s.t[i0] - a > HEIGHT_GAP_MS || b - s.t[i1 - 1] > HEIGHT_GAP_MS) return false;
  for (let i = i0 + 1; i < i1; i++) if (s.t[i] - s.t[i - 1] > HEIGHT_GAP_MS) return false;
  return true;
}

// ---------------------------------------------------------------- the cross-check

const STATE_UNKNOWN = -1, STATE_STILL = 0, STATE_MOVING = 1;

/**
 * Compares the tracker with the phone in fixed windows and says, per window, whether they agree,
 * the most likely reason when they do not, what the app should do, and how far to trust the path.
 */
export function crossCheck(tracker: TrackerSide, phoneIn?: PhoneSide | null, opts: CrossCheckOptions = {}): CrossCheckResult {
  const th: CrossCheckThresholds = { ...CROSSCHECK_DEFAULTS, ...opts.thresholds };
  const windowMs = Math.max(5000, opts.windowMs ?? 30_000);
  const floorH = opts.floorHeightM ?? 3;
  const start = tracker.startMs, end = Math.max(tracker.endMs, tracker.startMs);
  const tSteps = sortedNums(tracker.stepsMs);
  const tGaps = tracker.gaps ?? [];

  // --- line up the clocks, then shift every phone stream by the offset found
  const clock = estimateStepClockOffset(tSteps, phoneIn?.stepTimesMs ?? [], { maxLagMs: opts.maxClockLagMs, clockBadMs: th.clockBadMs });
  const off = clock.offsetMs;
  const sh = <T extends { ms: number }>(xs: T[] | undefined): T[] => byMs(xs).map((x) => ({ ...x, ms: x.ms - off }));
  const shSpan = <T extends Span>(xs: T[] | undefined): T[] => (xs ?? []).map((x) => ({ ...x, fromMs: x.fromMs - off, toMs: x.toMs - off })).sort((a, b) => a.fromMs - b.fromMs);
  const phone = phoneIn ?? {};
  const hasStepTimes = phone.stepTimesMs !== undefined;
  const pSteps = sortedNums(phone.stepTimesMs).map((t) => t - off);
  const liveGaps = shSpan(phone.liveGaps);
  const pedometer = shSpan(phone.pedometer);
  // step counts per stretch: Apple gives them as windows, Android as a running total
  const counts: (Span & { steps: number })[] = pedometer.map((w) => ({ fromMs: w.fromMs, toMs: w.toMs, steps: w.steps }));
  if (!counts.length) {
    const sc = sh(phone.stepCounter);
    for (let i = 1; i < sc.length; i++) {
      const d = sc[i].count - sc[i - 1].count;
      if (d >= 0 && sc[i].ms > sc[i - 1].ms) counts.push({ fromMs: sc[i - 1].ms, toMs: sc[i].ms, steps: d }); // a drop means the phone restarted
    }
  }
  const activity = sh(phone.activity);
  const activityMs = activity.map((a) => a.ms);
  const rssi = sh(phone.trackerRssi);
  const rssiS: Series = { t: rssi.map((r) => r.ms), v: rssi.map((r) => r.dbm) };
  const linkLost = shSpan(phone.linkLost);
  const inHand = sortedNums(phone.inHandMs).map((t) => t - off);
  const tYaw = tracker.yaw && tracker.yaw.length ? unwrapYaw(byMs(tracker.yaw)) : null;
  const pYaw = phone.yaw && phone.yaw.length ? unwrapYaw(sh(phone.yaw)) : phone.turnRate && phone.turnRate.length ? integrateTurnRate(sh(phone.turnRate)) : null;
  const toSeries = (xs: { ms: number; ut: number }[]): Series | null => (xs.length >= 3 ? { t: xs.map((x) => x.ms), v: xs.map((x) => x.ut) } : null);
  const tMag = toSeries(byMs(tracker.magUt)), pMag = toSeries(sh(phone.magUt));
  const tMagMid = tMag ? median(tMag.v) : 0, pMagMid = pMag ? median(pMag.v) : 0;

  /** Phone steps in [a, b), or null when the phone has nothing reliable for that stretch. */
  const phoneCount = (a: number, b: number): number | null => {
    if (hasStepTimes && overlapMs(liveGaps, a, b) <= 0.1 * (b - a)) return countBetween(pSteps, a, b);
    let covered = 0, n = 0;
    for (const c of counts) {
      const o = Math.max(0, Math.min(b, c.toMs) - Math.max(a, c.fromMs));
      if (o <= 0 || c.toMs <= c.fromMs) continue;
      covered += o;
      n += (c.steps * o) / (c.toMs - c.fromMs);
    }
    return covered >= 0.9 * (b - a) ? n : null;
  };

  // --- moving or still, second by second
  const nSec = Math.max(0, Math.ceil((end - start) / 1000));
  const tState = new Int8Array(nSec), pState = new Int8Array(nSec);
  const walkingAt = (steps: number[], t: number) => countBetween(steps, t - 2000, t + 3000) > 0;
  let ci = 0;
  for (let s = 0; s < nSec; s++) {
    const t = start + s * 1000, mid = t + 500;
    tState[s] = overlapMs(tGaps, t, t + 1000) > 500 ? STATE_UNKNOWN : walkingAt(tSteps, t) ? STATE_MOVING : STATE_STILL;
    let p = STATE_UNKNOWN;
    if (hasStepTimes && overlapMs(liveGaps, t, t + 1000) <= 500) p = walkingAt(pSteps, t) ? STATE_MOVING : STATE_STILL;
    if (p === STATE_UNKNOWN && counts.length) {
      while (ci < counts.length - 1 && counts[ci].toMs <= mid) ci++;
      const c = counts[ci];
      if (c.fromMs <= mid && mid < c.toMs) {
        // a long count window says little about one second, unless it is empty or busy all through
        if (c.steps === 0) p = STATE_STILL;
        else if (c.steps / ((c.toMs - c.fromMs) / 1000) >= 1) p = STATE_MOVING;
      }
    }
    if (p === STATE_UNKNOWN && activity.length) {
      const k = lowerBound(activityMs, mid + 1) - 1;
      if (k >= 0 && activity[k].confidence !== "low") {
        const kind = activity[k].kind;
        if (kind === "walking" || kind === "running") p = STATE_MOVING;
        else if (kind === "stationary") p = STATE_STILL;
      }
    }
    pState[s] = p;
  }
  // only mismatches that last count: starts and stops never line up to the second
  const mismatch = new Int8Array(nSec); // 1 = only the tracker moving, 2 = only the phone moving
  for (let s = 0; s < nSec; ) {
    const differs = (k: number) => tState[k] !== STATE_UNKNOWN && pState[k] !== STATE_UNKNOWN && tState[k] !== pState[k];
    if (!differs(s)) {
      s++;
      continue;
    }
    let e = s;
    while (e < nSec && differs(e) && tState[e] === tState[s]) e++;
    if (e - s >= th.movingMismatchS) for (let k = s; k < e; k++) mismatch[k] = tState[s] === STATE_MOVING ? 1 : 2;
    s = e;
  }

  // --- Floor changes
  const height = heightSeries({ altitude: sh(phone.altitude), pressure: sh(phone.pressure) });
  const pEvents = height ? phoneHeightEvents(height.s, 0.6 * floorH) : [];
  const tFloors = [...(tracker.floorChanges ?? [])].sort((a, b) => a.ms - b.ms).map((f) => ({
    ms: f.ms,
    startedMs: f.startedMs ?? f.ms - 15_000,
    m: (f.direction === "up" ? 1 : -1) * Math.abs(f.heightM ?? (f.floors ?? 1) * floorH),
    kind: f.kind,
    used: false,
  }));
  const floors: FloorFinding[] = [];
  for (const p of pEvents) {
    const hits = tFloors.filter((f) => !f.used && Math.sign(f.m) === Math.sign(p.deltaM) && f.startedMs <= p.toMs + th.floorTimeMs && f.ms >= p.fromMs - th.floorTimeMs);
    if (!hits.length) {
      floors.push({ ms: p.toMs, seenBy: "phone-only", trackerM: null, phoneM: p.deltaM, phoneSource: height!.source });
      continue;
    }
    let sum = 0;
    for (const f of hits) {
      f.used = true;
      sum += f.m;
    }
    const ok = Math.abs(sum - p.deltaM) <= Math.max(th.floorHeightM, 0.3 * Math.abs(sum));
    floors.push({ ms: hits[hits.length - 1].ms, seenBy: ok ? "both" : "height-mismatch", trackerM: sum, phoneM: p.deltaM, phoneSource: height!.source });
  }
  for (const f of tFloors) {
    if (f.used) continue;
    if (height && heightCovered(height.s, f.startedMs - 5000, f.ms + 5000)) {
      floors.push({ ms: f.ms, seenBy: "tracker-only", trackerM: f.m, phoneM: changeOver(height.s, f.startedMs - 5000, f.ms + 5000), phoneSource: height.source });
      continue;
    }
    // No live height from the phone (the app slept: the altimeter keeps no history). Apple's own
    // Floor count can back the tracker up, but it lags, needs about 3 m of stairs and misses
    // elevators, so a zero there proves nothing.
    let n = 0;
    for (const w of pedometer) if (w.toMs > f.startedMs - 10_000 && w.fromMs < f.ms + 60_000) n += (f.m > 0 ? w.floorsUp : w.floorsDown) ?? 0;
    floors.push(n > 0 ? { ms: f.ms, seenBy: "both", trackerM: f.m, phoneM: null, phoneSource: "pedometer" } : { ms: f.ms, seenBy: "unchecked", trackerM: f.m, phoneM: null, phoneSource: null });
  }
  floors.sort((a, b) => a.ms - b.ms);

  // --- windows
  const windows: WindowVerdict[] = [];
  const warnedOnce = new Set<string>();
  for (let a = start, index = 0; a < end; a += windowMs, index++) {
    const b = Math.min(end, a + windowMs);
    if (index > 0 && b - a < windowMs / 3) {
      windows[windows.length - 1].toMs = b; // a short tail joins the window before it
      break;
    }
    const s0 = Math.floor((a - start) / 1000), s1 = Math.min(nSec, Math.ceil((b - start) / 1000));
    let tMove = 0, pMove = 0, bothKnown = 0, onlyT = 0, onlyP = 0, pKnown = 0;
    for (let s = s0; s < s1; s++) {
      if (tState[s] === STATE_MOVING) tMove++;
      if (pState[s] === STATE_MOVING) pMove++;
      if (pState[s] !== STATE_UNKNOWN) pKnown++;
      if (tState[s] !== STATE_UNKNOWN && pState[s] !== STATE_UNKNOWN) bothKnown++;
      if (mismatch[s] === 1) onlyT++;
      else if (mismatch[s] === 2) onlyP++;
    }
    const unknown: SignalCheck = { verdict: "unknown", tracker: null, phone: null };
    const signals: Record<SignalName, SignalCheck> = { moving: unknown, steps: unknown, cadence: unknown, floor: unknown, turn: unknown, magnetic: unknown };

    // moving or still
    const movingBad = onlyT + onlyP >= th.movingMismatchS / 2;
    if (bothKnown >= Math.min(10, (b - a) / 2000)) signals.moving = { verdict: movingBad ? "disagree" : "agree", tracker: tMove, phone: pMove };

    // step count
    const nT = countBetween(tSteps, a, b);
    const nP = phoneCount(a, b);
    if (nP !== null) {
      const d = Math.abs(nT - nP);
      signals.steps = { verdict: d > th.stepsAbs && d > th.stepsFraction * Math.max(nT, nP) ? "disagree" : "agree", tracker: nT, phone: Math.round(nP) };
    }

    // cadence: from the usual gap between steps, so pauses inside the window do not matter
    const cadenceOf = (steps: number[]): number | null => {
      const i0 = lowerBound(steps, a), i1 = lowerBound(steps, b);
      const gaps: number[] = [];
      for (let i = i0 + 1; i < i1; i++) if (steps[i] - steps[i - 1] < 2000) gaps.push(steps[i] - steps[i - 1]);
      return gaps.length >= 8 ? 60_000 / median(gaps) : null;
    };
    const cT = cadenceOf(tSteps);
    let cP: number | null = hasStepTimes && overlapMs(liveGaps, a, b) <= 0.1 * (b - a) ? cadenceOf(pSteps) : null;
    if (cP === null) {
      let w = 0, sum = 0;
      for (const p of pedometer) {
        const o = Math.min(b, p.toMs) - Math.max(a, p.fromMs);
        if (o > 0 && p.cadenceSpm && p.cadenceSpm > 0) {
          w += o;
          sum += o * p.cadenceSpm;
        }
      }
      if (w >= 10_000) cP = sum / w;
    }
    if (cT !== null && cP !== null) signals.cadence = { verdict: Math.abs(cT - cP) > th.cadenceSpm ? "disagree" : "agree", tracker: Math.round(cT), phone: Math.round(cP) };

    // Floor change
    const here = floors.filter((f) => f.ms >= a && f.ms < b);
    const trackerOnly = here.some((f) => f.seenBy === "tracker-only" || (f.seenBy === "height-mismatch" && Math.abs(f.trackerM ?? 0) > Math.abs(f.phoneM ?? 0)));
    const phoneOnly = here.some((f) => f.seenBy === "phone-only" || (f.seenBy === "height-mismatch" && Math.abs(f.trackerM ?? 0) <= Math.abs(f.phoneM ?? 0)));
    const sumM = (k: "trackerM" | "phoneM") => here.reduce((s, f) => s + (f[k] ?? 0), 0);
    const floorBoth = here.some((f) => f.seenBy === "both");
    if (trackerOnly || phoneOnly) signals.floor = { verdict: "disagree", tracker: sumM("trackerM"), phone: sumM("phoneM") };
    else if (floorBoth) signals.floor = { verdict: "agree", tracker: sumM("trackerM"), phone: sumM("phoneM") };
    else if (height && heightCovered(height.s, a, b) && !here.length) signals.floor = { verdict: "agree", tracker: 0, phone: 0 };

    // turn angle, in 10 s slots
    let turnSeen = false;
    if (tYaw && pYaw) {
      let compared = 0, bad = false, bigT = 0, bigP = 0;
      for (let x = a; x + 5000 <= b; x += 10_000) {
        const y = Math.min(b, x + 10_000);
        const dT = changeOver(tYaw, x, y), dP = changeOver(pYaw, x, y);
        if (dT === null || dP === null) continue;
        compared++;
        const gT = dT * DEG, gP = dP * DEG;
        if (Math.abs(gT) > Math.abs(bigT)) bigT = gT;
        if (Math.abs(gP) > Math.abs(bigP)) bigP = gP;
        if (Math.max(Math.abs(gT), Math.abs(gP)) > th.turnMinDeg) {
          if (Math.abs(gT - gP) > th.turnDiffDeg) bad = true;
          else turnSeen = true;
        }
      }
      if (compared) signals.turn = { verdict: bad ? "disagree" : "agree", tracker: Math.round(bigT), phone: Math.round(bigP) };
    }

    // magnetic jump
    const mT = tMag ? windowMedian(tMag, a, b) : null, mP = pMag ? windowMedian(pMag, a, b) : null;
    let magBlame: "tracker" | "phone" | null = null;
    if (mT !== null && mP !== null) {
      const dT = Math.abs(mT - tMagMid), dP = Math.abs(mP - pMagMid);
      if (dT > th.magJumpUt && dP < th.magJumpUt / 2) magBlame = "tracker";
      else if (dP > th.magJumpUt && dT < th.magJumpUt / 2) magBlame = "phone";
      // both jumping together is agreement: they are near the same steel
      signals.magnetic = { verdict: magBlame ? "disagree" : "agree", tracker: Math.round(mT - tMagMid), phone: Math.round(mP - pMagMid) };
    }

    // is the phone near the tracker?
    const r = windowMedian(rssiS, a, b) ?? (lowerBound(rssiS.t, b) > lowerBound(rssiS.t, a) ? rssiS.v[lowerBound(rssiS.t, a)] : null);
    const lost = overlapMs(linkLost, a, b) > (b - a) / 2;
    const near: WindowVerdict["phoneNearTracker"] = lost ? "far" : r === null ? "unknown" : r < th.rssiWeakDbm ? "far" : "near";
    const tapped = countBetween(inHand, a, b) > 0;
    const stepsMatch = signals.steps.verdict === "agree" && nT >= 10;
    const phoneWithWalker = near === "near" || tapped || stepsMatch;

    // a clock error that shows up in this window only (tracker restart, time jump)
    let clockBad = false;
    const wT = tSteps.slice(lowerBound(tSteps, a), lowerBound(tSteps, b));
    const wP = pSteps.slice(lowerBound(pSteps, a - 3000), lowerBound(pSteps, b + 3000));
    if (wT.length >= 12 && countBetween(pSteps, a, b) >= 12) {
      const sc = scanLags(wT, wP, -3000, 3000, 80);
      clockBad = Math.abs(sc.bestLag) > th.clockBadMs && sc.best / wT.length >= 0.5 && (sc.best - sc.at0) / wT.length >= 0.25;
    }

    // --- the single most likely cause, most telling first
    const anyPhone = pKnown > 0 || nP !== null || signals.floor.verdict !== "unknown" || signals.turn.verdict !== "unknown" || mP !== null || r !== null || tapped;
    const trackerSilent = overlapMs(tGaps, a, b) > (b - a) / 2;
    let cause: CrossCheckCause = "none";
    let trust: WindowVerdict["trust"] = "both";
    let reaction: Reaction = { kind: "none" };
    let cap = 1;
    const stepsBad = signals.steps.verdict === "disagree" || signals.cadence.verdict === "disagree";
    const trackerHigher = signals.steps.verdict === "disagree" ? nT > (nP ?? 0) : (cT ?? 0) > (cP ?? 0);
    if (!anyPhone) {
      cause = "no-phone-data";
      trust = "tracker";
    } else if (trackerSilent) {
      cause = "tracker-silent";
      trust = "phone";
      cap = pMove >= th.movingMismatchS ? CAP["tracker-silent"]! : 0.4;
    } else if (clockBad) {
      cause = "clocks-out-of-line";
      trust = "neither";
    } else if (movingBad && onlyT >= onlyP) {
      // the tracker walks, the phone does not: the phone is on a table, in a cart or in another room
      cause = near === "far" && !tapped ? "phone-left-behind" : "phone-set-down";
      trust = "tracker";
      reaction = { kind: "ignore-phone" };
    } else if (movingBad) {
      cause = "tracker-not-worn";
      trust = "phone";
      // lying dead still on a desk is the clearest case; jiggling with no steps (in a bag, in a hand) is a little less sure
      if (overlapMs(tracker.still ?? [], a, b) < (b - a) / 2) cap = 0.2;
      reaction = { kind: "warn-tracker-on-you", message: CROSSCHECK_MESSAGES.trackerOnYou };
    } else if (phoneOnly) {
      cause = "floor-change-phone-only";
      // with the phone on the walker this is worth a question; otherwise the phone went somewhere alone
      if (phoneWithWalker) {
        trust = "neither";
        reaction = { kind: "ask-floor", message: CROSSCHECK_MESSAGES.askFloor };
      } else {
        trust = "tracker";
        reaction = { kind: "ignore-phone" };
      }
    } else if (trackerOnly) {
      cause = "floor-change-tracker-only";
      // stairs steps back the tracker up; a height change with no steps looks just like air handling
      const stairs = here.length > 0 && tFloors.some((f) => f.ms >= a && f.ms < b && f.kind === "stairs");
      trust = stairs ? "tracker" : "neither";
      cap = stairs ? 0.45 : CAP["floor-change-tracker-only"]!;
      if (!stairs) reaction = { kind: "ask-floor", message: CROSSCHECK_MESSAGES.askFloor };
    } else if (stepsBad && trackerHigher) {
      cause = "tracker-worn-loose";
      trust = "phone";
      reaction = { kind: "warn-once", message: CROSSCHECK_MESSAGES.clipCloser };
    } else if (stepsBad || signals.turn.verdict === "disagree") {
      // the phone counts extra steps or turns alone: it is being tapped, turned or swung
      cause = "phone-in-hand";
      trust = "tracker";
    } else if (magBlame) {
      cause = magBlame === "tracker" ? "magnetic-near-tracker" : "magnetic-near-phone";
      trust = magBlame === "tracker" ? "phone" : "tracker";
      reaction = { kind: "drop-magnetic", device: magBlame };
    }
    if (cap === 1) cap = CAP[cause] ?? 1;

    // --- confidence
    let confidence = NEUTRAL;
    if (reaction.kind !== "ignore-phone" && cause !== "no-phone-data") {
      const ok = (n: SignalName) => signals[n].verdict === "agree";
      if (ok("moving")) confidence += WEIGHT.moving;
      if (stepsMatch) confidence += WEIGHT.steps;
      if (ok("cadence")) confidence += WEIGHT.cadence;
      if (ok("turn")) confidence += turnSeen ? WEIGHT.turnSeen : WEIGHT.turnNone;
      if (ok("floor")) confidence += floorBoth ? WEIGHT.floorBoth : WEIGHT.floorFlat;
      if (ok("magnetic")) confidence += WEIGHT.magnetic;
      confidence = Math.min(confidence, cap, 0.95);
    }
    confidence = Math.round(confidence * 100) / 100;

    // --- do not repeat a message
    if (reaction.kind === "warn-once") {
      if (warnedOnce.has(reaction.message!)) reaction.repeat = true;
      warnedOnce.add(reaction.message!);
    } else if (reaction.message && windows.length && windows[windows.length - 1].reaction.message === reaction.message) reaction.repeat = true;

    windows.push({ index, fromMs: a, toMs: b, signals, cause, causeText: CROSSCHECK_CAUSE_TEXT[cause], trust, reaction, confidence, phoneNearTracker: near });
  }

  return { clock, windows, floors, summary: summarize(tracker, tSteps, pedometer, phoneCount, windows, floors, clock, windowMs, th, opts.worstCount ?? 5) };
}

function summarize(
  tracker: TrackerSide,
  tSteps: number[],
  pedometer: PhonePedometerWindow[],
  phoneCount: (a: number, b: number) => number | null,
  windows: WindowVerdict[],
  floors: FloorFinding[],
  clock: ClockOffsetEstimate,
  windowMs: number,
  th: CrossCheckThresholds,
  worstCount: number,
): CrossCheckSummary {
  const causes = Object.fromEntries(Object.keys(CROSSCHECK_CAUSE_TEXT).map((k) => [k, 0])) as Record<CrossCheckCause, number>;
  const causeMs = { ...causes };
  const names: SignalName[] = ["moving", "steps", "cadence", "floor", "turn", "magnetic"];
  const signals = Object.fromEntries(names.map((n) => [n, { agree: 0, disagree: 0, unknown: 0 }])) as CrossCheckSummary["signals"];
  let confSum = 0, low = 0;
  for (const w of windows) {
    causes[w.cause]++;
    causeMs[w.cause] += w.toMs - w.fromMs;
    for (const n of names) signals[n][w.signals[n].verdict]++;
    confSum += w.confidence;
    if (w.confidence < th.lowConfidence) low += w.toMs - w.fromMs;
  }
  const far = (x: number, y: number, frac: number): Verdict => (Math.abs(x - y) > frac * Math.max(x, y, 1) ? "disagree" : "agree");
  const trackerSteps = countBetween(tSteps, tracker.startMs, tracker.endMs);
  const pTotal = tracker.endMs > tracker.startMs ? phoneCount(tracker.startMs, tracker.endMs) : null;
  let dist = 0, distSeen = false;
  for (const p of pedometer) {
    if (p.distanceM === undefined || p.toMs <= tracker.startMs || p.fromMs >= tracker.endMs) continue;
    distSeen = true;
    dist += p.distanceM;
  }
  const trackerDist = tracker.pathLengthM ?? null;
  const count = (k: FloorFinding["seenBy"]) => floors.filter((f) => f.seenBy === k).length;

  const dur = (ms: number) => {
    const s = Math.round(ms / 1000);
    if (s < 90) return `${s} seconds`;
    return `${Math.round(s / 60)} minutes`;
  };
  const notes: string[] = [];
  if (low > 0) notes.push(`${dur(low)} of the walk has low confidence.`);
  for (const c of Object.keys(causes) as CrossCheckCause[]) {
    if (c === "none" || !causes[c]) continue;
    notes.push(`${CROSSCHECK_CAUSE_TEXT[c]} (${dur(causeMs[c])})`);
  }
  if (clock.outOfLine) notes.push(`The phone and tracker clocks were ${(Math.abs(clock.offsetMs) / 1000).toFixed(1)} seconds apart. This was corrected.`);
  if (count("both") > 0) notes.push("A matching Floor change on both devices is weak proof. Both feel the same air.");

  const worst = windows
    .filter((w) => w.cause !== "none" && w.cause !== "no-phone-data")
    .sort((x, y) => x.confidence - y.confidence || x.index - y.index)
    .slice(0, worstCount);

  return {
    windows: windows.length,
    windowMs,
    clock,
    causes,
    signals,
    totals: {
      trackerSteps,
      phoneSteps: pTotal === null ? null : Math.round(pTotal),
      steps: pTotal === null ? "unknown" : far(trackerSteps, pTotal, th.totalStepsFraction),
      trackerDistanceM: trackerDist,
      phoneDistanceM: distSeen ? dist : null,
      distance: trackerDist !== null && distSeen ? far(trackerDist, dist, th.totalDistanceFraction) : "unknown",
    },
    floorChanges: { both: count("both"), trackerOnly: count("tracker-only"), phoneOnly: count("phone-only"), heightMismatch: count("height-mismatch"), unchecked: count("unchecked") },
    meanConfidence: windows.length ? Math.round((confSum / windows.length) * 100) / 100 : NEUTRAL,
    lowConfidenceMs: low,
    worst,
    notes,
  };
}

// ---------------------------------------------------------------- adapter from the tracker pipeline

/** Builds the tracker side from `detectMotion()` and `detectFloors()` output, moving tracker time to app time. */
export function trackerSideFromMotion(
  motion: Pick<MotionResult, "steps" | "still" | "yawAt"> & { hardIronUt?: number[] },
  floors: Pick<FloorTrack, "changes"> | null,
  fit: ClockFit,
  range: { startUs: number; endUs: number },
  extra: { floorHeightM?: number; mag?: MagSample[]; gaps?: Span[]; pathLengthM?: number } = {},
): TrackerSide {
  const ms = (us: number) => toAppMs(fit, us);
  const yaw: { ms: number; rad: number }[] = [];
  for (let t = range.startUs; t <= range.endUs; t += 200_000) yaw.push({ ms: ms(t), rad: motion.yawAt(t) }); // 5 times a second
  const h = motion.hardIronUt ?? [0, 0, 0];
  const stride = Math.max(1, Math.floor((extra.mag?.length ?? 0) / 20_000));
  const magUt = extra.mag?.filter((_, i) => i % stride === 0).map((m) => ({ ms: ms(m.t), ut: Math.hypot(m.b[0] - h[0], m.b[1] - h[1], m.b[2] - h[2]) }));
  return {
    startMs: ms(range.startUs),
    endMs: ms(range.endUs),
    stepsMs: motion.steps.map((s) => ms(s.t)),
    still: motion.still.map((s) => ({ fromMs: ms(s.from), toMs: ms(s.to) })),
    floorChanges: (floors?.changes ?? []).map((c) => ({
      ms: ms(c.t),
      startedMs: ms(c.startedAt),
      direction: c.to > c.from ? ("up" as const) : ("down" as const),
      floors: Math.abs(c.to - c.from),
      heightM: extra.floorHeightM ? Math.abs(c.to - c.from) * extra.floorHeightM : undefined,
      kind: c.kind,
    })),
    yaw,
    magUt,
    gaps: extra.gaps,
    pathLengthM: extra.pathLengthM,
  };
}

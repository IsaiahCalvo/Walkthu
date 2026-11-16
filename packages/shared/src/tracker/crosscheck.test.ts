import { describe, expect, it } from "vitest";
import { CROSSCHECK_CAUSE_TEXT, CROSSCHECK_MESSAGES, crossCheck, estimateStepClockOffset, trackerSideFromMotion } from "./crosscheck";
import type { CrossCheckCause, PhoneSide, TrackerSide, WindowVerdict } from "./crosscheck";

// ---- a synthetic walk: one person, seen by a worn tracker and by a phone ----

function rng(seed: number) {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  return { u, gauss };
}

const T0 = 1_800_000_000_000;
type Truth = { startMs: number; endMs: number; steps: number[]; yawAt: (ms: number) => number; heightAt: (ms: number) => number; r: ReturnType<typeof rng> };

/** Walks in bouts of about a minute with short pauses, turning 90 degrees now and then. */
function truth(durationS: number, seed: number, floorAt: { ms: number; m: number; overS: number }[] = []): Truth {
  const r = rng(seed);
  const end = T0 + durationS * 1000;
  const steps: number[] = [];
  const turns: { ms: number; rad: number }[] = [];
  let t = T0 + 2000;
  while (t < end) {
    const boutEnd = Math.min(end, t + 45_000 + r.u() * 30_000);
    let nextTurn = t + 12_000 + r.u() * 8000;
    while (t < boutEnd) {
      steps.push(t);
      if (t > nextTurn) {
        turns.push({ ms: t, rad: (r.u() < 0.5 ? -1 : 1) * (Math.PI / 2) });
        nextTurn = t + 15_000 + r.u() * 10_000;
      }
      t += 520 * (1 + 0.05 * r.gauss());
    }
    t += 9000 + r.u() * 6000; // pause
  }
  const yawAt = (ms: number) => turns.reduce((y, k) => y + k.rad * Math.min(1, Math.max(0, (ms - k.ms) / 2000)), 0);
  const heightAt = (ms: number) => floorAt.reduce((h, f) => h + f.m * Math.min(1, Math.max(0, (ms - f.ms) / (f.overS * 1000))), 0);
  return { startMs: T0, endMs: end, steps, yawAt, heightAt, r };
}

function trackerOf(w: Truth): TrackerSide {
  const yaw: { ms: number; rad: number }[] = [];
  const magUt: { ms: number; ut: number }[] = [];
  for (let ms = w.startMs; ms <= w.endMs; ms += 200) {
    yaw.push({ ms, rad: w.yawAt(ms) + 0.02 * w.r.gauss() });
    magUt.push({ ms, ut: 47 + 2 * w.r.gauss() });
  }
  return { startMs: w.startMs, endMs: w.endMs, stepsMs: w.steps.map((s) => s + 10 * w.r.gauss()), yaw, magUt, floorChanges: [] };
}

/** A phone carried on the walker (pocket or steady hand), with ordinary sensor noise. */
function phoneOf(w: Truth, clockAheadMs = 0): Required<Pick<PhoneSide, "stepTimesMs" | "yaw" | "altitude" | "magUt" | "trackerRssi" | "activity">> {
  const o = clockAheadMs;
  const yaw: { ms: number; rad: number }[] = [];
  const altitude: { ms: number; relM: number }[] = [];
  const magUt: { ms: number; ut: number }[] = [];
  const trackerRssi: { ms: number; dbm: number }[] = [];
  for (let ms = w.startMs; ms <= w.endMs; ms += 100) {
    // a different zero point, a slow gyro drift, and it wraps like a real attitude angle
    const y = w.yawAt(ms) + 1.3 + ((ms - w.startMs) / 1000) * 0.003 + 0.04 * w.r.gauss();
    yaw.push({ ms: ms + o, rad: Math.atan2(Math.sin(y), Math.cos(y)) });
    magUt.push({ ms: ms + o, ut: 52 + 3 * w.r.gauss() });
    if ((ms - w.startMs) % 1000 === 0) altitude.push({ ms: ms + o, relM: 12 + w.heightAt(ms) + 0.2 * w.r.gauss() + ((ms - w.startMs) / 600_000) * 0.8 });
    if ((ms - w.startMs) % 2000 === 0) trackerRssi.push({ ms: ms + o, dbm: -66 + 6 * w.r.gauss() });
  }
  const stepTimesMs = w.steps.map((s) => s + o + 15 * w.r.gauss());
  return { stepTimesMs, yaw, altitude, magUt, trackerRssi, activity: [] };
}

const causesOf = (ws: WindowVerdict[]) => ws.map((w) => w.cause);
const inSpan = (ws: WindowVerdict[], fromS: number, toS: number) => ws.filter((w) => w.fromMs >= T0 + fromS * 1000 && w.toMs <= T0 + toS * 1000);
const outside = (ws: WindowVerdict[], fromS: number, toS: number) => ws.filter((w) => w.toMs <= T0 + fromS * 1000 || w.fromMs >= T0 + toS * 1000);
const cutSteps = (steps: number[], fromS: number, toS: number) => steps.filter((s) => s < T0 + fromS * 1000 || s >= T0 + toS * 1000);

describe("crossCheck", () => {
  it("says agree when both devices tell the same story", () => {
    const w = truth(300, 1);
    const res = crossCheck(trackerOf(w), phoneOf(w));
    expect(res.windows).toHaveLength(10);
    expect(new Set(causesOf(res.windows))).toEqual(new Set<CrossCheckCause>(["none"]));
    for (const win of res.windows) {
      expect(win.reaction.kind).toBe("none");
      expect(win.confidence).toBeGreaterThan(0.7);
      expect(win.signals.steps.verdict).toBe("agree");
      expect(win.signals.moving.verdict).toBe("agree");
      expect(win.signals.turn.verdict).toBe("agree");
      expect(win.phoneNearTracker).toBe("near");
    }
    expect(res.clock.estimated).toBe(true);
    expect(Math.abs(res.clock.offsetMs)).toBeLessThan(40);
    expect(res.summary.totals.steps).toBe("agree");
    expect(res.summary.worst).toHaveLength(0);
    expect(res.summary.lowConfidenceMs).toBe(0);
  });

  it("finds a phone set down on a table while the walker moves on", () => {
    const w = truth(300, 2);
    const phone = phoneOf(w);
    phone.stepTimesMs = cutSteps(phone.stepTimesMs, 90, 210);
    const flat = phone.yaw.find((y) => y.ms >= T0 + 90_000)!.rad;
    phone.yaw = phone.yaw.map((y) => (y.ms >= T0 + 90_000 && y.ms < T0 + 210_000 ? { ms: y.ms, rad: flat } : y));
    const res = crossCheck(trackerOf(w), phone);
    const hit = inSpan(res.windows, 90, 210);
    expect(hit.length).toBe(4);
    for (const win of hit) {
      expect(win.cause).toBe("phone-set-down");
      expect(win.reaction).toEqual({ kind: "ignore-phone" }); // quiet: nothing to show
      expect(win.trust).toBe("tracker");
      expect(win.confidence).toBe(0.5);
    }
    expect(inSpan(res.windows, 0, 60).every((x) => x.cause === "none")).toBe(true);
    expect(res.summary.causes["phone-set-down"]).toBeGreaterThanOrEqual(4);
    expect(res.summary.notes.join(" ")).toContain("The phone was set down.");
  });

  it("calls it left behind when the Bluetooth signal is weak too", () => {
    const w = truth(300, 3);
    const phone = phoneOf(w);
    phone.stepTimesMs = cutSteps(phone.stepTimesMs, 90, 210);
    phone.trackerRssi = phone.trackerRssi.map((x) => (x.ms >= T0 + 90_000 && x.ms < T0 + 210_000 ? { ms: x.ms, dbm: -93 } : x));
    const hit = inSpan(crossCheck(trackerOf(w), phone).windows, 90, 210);
    expect(hit.every((x) => x.cause === "phone-left-behind" && x.reaction.kind === "ignore-phone" && x.phoneNearTracker === "far")).toBe(true);
  });

  it("warns when the tracker lies on a table while the phone walks", () => {
    const w = truth(300, 4);
    const tracker = trackerOf(w);
    tracker.stepsMs = cutSteps(tracker.stepsMs, 120, 240);
    tracker.still = [{ fromMs: T0 + 120_000, toMs: T0 + 240_000 }];
    const flat = w.yawAt(T0 + 120_000);
    tracker.yaw = tracker.yaw!.map((y) => (y.ms >= T0 + 120_000 && y.ms < T0 + 240_000 ? { ms: y.ms, rad: flat } : y));
    const res = crossCheck(tracker, phoneOf(w));
    const hit = inSpan(res.windows, 120, 240);
    expect(hit.length).toBe(4);
    for (const win of hit) {
      expect(win.cause).toBe("tracker-not-worn");
      expect(win.reaction.kind).toBe("warn-tracker-on-you");
      expect(win.reaction.message).toBe("Is your tracker on you?");
      expect(win.trust).toBe("phone");
      expect(win.confidence).toBeLessThanOrEqual(0.1);
    }
    expect(hit[0].reaction.repeat).toBeUndefined();
    expect(hit.slice(1).every((x) => x.reaction.repeat === true)).toBe(true);
    expect(res.summary.worst[0].cause).toBe("tracker-not-worn");
    expect(res.summary.lowConfidenceMs).toBeGreaterThanOrEqual(120_000);
  });

  it("sees a phone turning in a swinging hand: steps match, turns differ", () => {
    const w = truth(300, 5);
    const phone = phoneOf(w);
    // the hand swings with each stride and re-grips the phone at a new angle every 12 s or so
    let grip = 0, nextGrip = T0 + 6000;
    phone.yaw = phone.yaw.map((y) => {
      if (y.ms >= nextGrip) {
        grip += (w.r.u() < 0.5 ? -1 : 1) * (1.0 + 0.5 * w.r.u());
        nextGrip += 12_000;
      }
      return { ms: y.ms, rad: y.rad + grip + 0.6 * Math.sin(((y.ms - T0) / 1040) * 2 * Math.PI) };
    });
    const res = crossCheck(trackerOf(w), phone);
    const hits = res.windows.filter((x) => x.cause === "phone-in-hand");
    expect(hits.length).toBeGreaterThanOrEqual(8);
    for (const win of hits) {
      expect(win.signals.steps.verdict).toBe("agree");
      expect(win.signals.turn.verdict).toBe("disagree");
      expect(win.reaction.kind).toBe("none"); // nothing the walker should fix
      expect(win.trust).toBe("tracker");
      expect(win.confidence).toBeGreaterThanOrEqual(0.5);
      expect(win.confidence).toBeLessThanOrEqual(0.75);
    }
    expect(res.windows.every((x) => x.cause === "none" || x.cause === "phone-in-hand")).toBe(true);
  });

  it("does not mistake arm swing alone for a turn", () => {
    const w = truth(300, 6);
    const phone = phoneOf(w);
    phone.yaw = phone.yaw.map((y) => ({ ms: y.ms, rad: y.rad + 0.6 * Math.sin(((y.ms - T0) / 1040) * 2 * Math.PI) }));
    expect(new Set(causesOf(crossCheck(trackerOf(w), phone).windows))).toEqual(new Set(["none"]));
  });

  it("agrees on a Floor change both saw, but gives it little weight", () => {
    const flat = truth(300, 7);
    const w = truth(300, 7, [{ ms: T0 + 100_000, m: 3.2, overS: 14 }]);
    const tracker = trackerOf(w);
    tracker.floorChanges = [{ ms: T0 + 116_000, startedMs: T0 + 100_000, direction: "up", floors: 1, heightM: 3.2, kind: "stairs" }];
    const res = crossCheck(tracker, phoneOf(w));
    expect(res.floors).toHaveLength(1);
    expect(res.floors[0].seenBy).toBe("both");
    expect(res.floors[0].phoneM).toBeGreaterThan(2.5);
    expect(res.floors[0].phoneM).toBeLessThan(3.9);
    expect(res.summary.floorChanges).toEqual({ both: 1, trackerOnly: 0, phoneOnly: 0, heightMismatch: 0, unchecked: 0 });
    expect(new Set(causesOf(res.windows))).toEqual(new Set(["none"]));
    const win = res.windows[3]; // 90..120 s
    expect(win.signals.floor).toMatchObject({ verdict: "agree", tracker: 3.2 });
    // shared air: a matched Floor change may lift confidence by a few hundredths at most
    const same = crossCheck(trackerOf(flat), phoneOf(flat)).windows[3];
    expect(Math.abs(win.confidence - same.confidence)).toBeLessThanOrEqual(0.05);
    expect(res.summary.notes.join(" ")).toContain("weak proof");
  });

  it("flags a Floor change only the tracker saw, and asks when no stairs steps back it up", () => {
    const w = truth(300, 8);
    const tracker = trackerOf(w);
    tracker.floorChanges = [{ ms: T0 + 135_000, startedMs: T0 + 122_000, direction: "down", floors: 1, kind: "elevator" }];
    const res = crossCheck(tracker, phoneOf(w));
    expect(res.floors).toMatchObject([{ seenBy: "tracker-only", trackerM: -3 }]);
    expect(Math.abs(res.floors[0].phoneM!)).toBeLessThan(0.6);
    const win = res.windows[4];
    expect(win.cause).toBe("floor-change-tracker-only");
    expect(win.signals.floor.verdict).toBe("disagree");
    expect(win.reaction).toEqual({ kind: "ask-floor", message: "Did you change Floors?" });
    expect(win.confidence).toBeLessThanOrEqual(0.3);
    expect(res.windows.filter((x) => x.cause !== "none")).toHaveLength(1);

    tracker.floorChanges[0].kind = "stairs";
    const backed = crossCheck(tracker, phoneOf(w)).windows[4];
    expect(backed.cause).toBe("floor-change-tracker-only");
    expect(backed.reaction.kind).toBe("none");
    expect(backed.trust).toBe("tracker");
    expect(backed.confidence).toBeGreaterThan(win.confidence);
  });

  it("flags a Floor change only the phone saw (Android pressure), and asks while the phone is on the walker", () => {
    const flat = truth(300, 9);
    const w = truth(300, 9, [{ ms: T0 + 160_000, m: 3.5, overS: 10 }]);
    const { altitude, ...phone } = phoneOf(w);
    const android: PhoneSide = { ...phone, pressure: altitude.map((x) => ({ ms: x.ms, hPa: 1013.25 * Math.pow(1 - x.relM / 44330, 5.255) })) };
    const res = crossCheck(trackerOf(flat), android);
    expect(res.floors).toMatchObject([{ seenBy: "phone-only", phoneSource: "pressure" }]);
    const hits = res.windows.filter((x) => x.cause !== "none");
    expect(hits).toHaveLength(1);
    expect(hits[0].cause).toBe("floor-change-phone-only");
    expect(hits[0].reaction.kind).toBe("ask-floor");
    expect(hits[0].confidence).toBeLessThanOrEqual(0.4);
  });

  it("uses Apple's Floor count from history when the app slept through the climb", () => {
    const w = truth(300, 10);
    const tracker = trackerOf(w);
    tracker.floorChanges = [{ ms: T0 + 135_000, startedMs: T0 + 122_000, direction: "up", kind: "stairs" }];
    const phone: PhoneSide = { pedometer: [{ fromMs: T0, toMs: T0 + 300_000, steps: w.steps.length, floorsUp: 1, floorsDown: 0, distanceM: 400 }] };
    const res = crossCheck({ ...tracker, pathLengthM: 380 }, phone);
    expect(res.floors).toMatchObject([{ seenBy: "both", phoneSource: "pedometer" }]);
    expect(res.summary.totals).toMatchObject({ steps: "agree", distance: "agree", phoneDistanceM: 400 });
    expect(res.clock.estimated).toBe(false); // counts alone cannot line up the clocks
    const none = crossCheck(tracker, { pedometer: [{ ...phone.pedometer![0], floorsUp: 0 }] });
    expect(none.floors[0].seenBy).toBe("unchecked"); // a zero there proves nothing
  });

  it("recovers a clock offset of 3 s and then judges as if there were none", () => {
    const w = truth(300, 11, [{ ms: T0 + 100_000, m: 3.0, overS: 12 }]);
    const tracker = trackerOf(w);
    tracker.floorChanges = [{ ms: T0 + 114_000, startedMs: T0 + 100_000, direction: "up", kind: "stairs" }];
    for (const ahead of [3000, -3000]) {
      const res = crossCheck(tracker, phoneOf(w, ahead));
      expect(res.clock.estimated).toBe(true);
      expect(Math.abs(res.clock.offsetMs - ahead)).toBeLessThan(40);
      expect(res.clock.outOfLine).toBe(true);
      expect(new Set(causesOf(res.windows))).toEqual(new Set(["none"]));
      expect(res.summary.notes.join(" ")).toContain("3.0 seconds apart");
    }
    const direct = estimateStepClockOffset(tracker.stepsMs, phoneOf(w, 3000).stepTimesMs);
    expect(Math.abs(direct.offsetMs - 3000)).toBeLessThan(40);
    expect(estimateStepClockOffset(tracker.stepsMs.slice(0, 5), [1, 2, 3]).estimated).toBe(false);
  });

  it("names a clock that jumps in the middle of a walk", () => {
    const w = truth(300, 12);
    const phone = phoneOf(w);
    phone.stepTimesMs = phone.stepTimesMs.map((s) => (s >= T0 + 180_000 ? s + 1700 : s));
    const res = crossCheck(trackerOf(w), { stepTimesMs: phone.stepTimesMs });
    const late = res.windows.filter((x) => x.fromMs >= T0 + 210_000 && x.signals.steps.tracker! >= 30);
    expect(late.length).toBeGreaterThan(0);
    expect(late.every((x) => x.cause === "clocks-out-of-line" && x.confidence === 0.5)).toBe(true);
    expect(inSpan(res.windows, 0, 150).every((x) => x.cause === "none")).toBe(true);
  });

  it("gives 'no phone data' and neutral confidence with no phone at all", () => {
    const w = truth(120, 13);
    for (const phone of [undefined, null, {}]) {
      const res = crossCheck(trackerOf(w), phone);
      expect(res.windows).toHaveLength(4);
      for (const win of res.windows) {
        expect(win.cause).toBe("no-phone-data");
        expect(win.causeText).toBe("No phone data for this part.");
        expect(win.confidence).toBe(0.5);
        expect(win.reaction.kind).toBe("none");
        expect(Object.values(win.signals).every((s) => s.verdict === "unknown")).toBe(true);
      }
      expect(res.clock).toMatchObject({ estimated: false, offsetMs: 0 });
      expect(res.summary.meanConfidence).toBe(0.5);
      expect(res.summary.totals.phoneSteps).toBeNull();
      expect(res.summary.worst).toHaveLength(0);
    }
  });

  it("gives 'no phone data' only for the stretch the app slept", () => {
    const w = truth(300, 14);
    const p = phoneOf(w);
    const awake = <T extends { ms: number }>(xs: T[]) => xs.filter((x) => x.ms < T0 + 120_000 || x.ms >= T0 + 210_000);
    const phone: PhoneSide = { stepTimesMs: cutSteps(p.stepTimesMs, 120, 210), yaw: awake(p.yaw), altitude: awake(p.altitude), magUt: awake(p.magUt), trackerRssi: awake(p.trackerRssi), liveGaps: [{ fromMs: T0 + 120_000, toMs: T0 + 210_000 }] };
    const res = crossCheck(trackerOf(w), phone);
    expect(inSpan(res.windows, 120, 210).every((x) => x.cause === "no-phone-data" && x.confidence === 0.5)).toBe(true);
    expect(outside(res.windows, 120, 210).every((x) => x.cause === "none")).toBe(true);
  });

  it("raises no false alarm on noisy data that agrees", () => {
    for (const seed of [21, 22, 23, 24, 25, 26]) {
      const w = truth(600, seed, [{ ms: T0 + 200_000, m: 3.1, overS: 15 }, { ms: T0 + 420_000, m: -3.1, overS: 15 }]);
      const tracker = trackerOf(w);
      tracker.floorChanges = [
        { ms: T0 + 218_000, startedMs: T0 + 200_000, direction: "up", kind: "stairs" },
        { ms: T0 + 438_000, startedMs: T0 + 420_000, direction: "down", kind: "stairs" },
      ];
      const p = phoneOf(w, 180);
      const r = w.r;
      // the phone misses some steps, adds a few, and times them loosely
      const stepTimesMs = p.stepTimesMs.filter(() => r.u() > 0.03).map((s) => s + 25 * r.gauss());
      for (let i = 0; i < 12; i++) stepTimesMs.push(T0 + r.u() * 600_000);
      // rougher sensors: air handling moves the height, the gyro drifts, the compass and signal wander
      const phone: PhoneSide = {
        stepTimesMs,
        yaw: p.yaw.map((y) => ({ ms: y.ms, rad: y.rad + 0.1 * r.gauss() + ((y.ms - T0) / 1000) * 0.006 })),
        altitude: p.altitude.map((a) => ({ ms: a.ms, relM: a.relM + 0.35 * r.gauss() + 0.4 * Math.sin((a.ms - T0) / 40_000) })),
        magUt: p.magUt.map((m) => ({ ms: m.ms, ut: m.ut + 5 * Math.sin((m.ms - T0) / 25_000) })),
        trackerRssi: p.trackerRssi.map((x) => ({ ms: x.ms, dbm: x.dbm + 8 * r.gauss() })),
      };
      const res = crossCheck(tracker, phone);
      expect(res.windows.filter((x) => x.cause !== "none").map((x) => `${seed}:${x.index}:${x.cause}`)).toEqual([]);
      expect(res.windows.every((x) => x.reaction.kind === "none" && x.confidence >= 0.6)).toBe(true);
      expect(res.summary.floorChanges.both).toBe(2);
      expect(Math.abs(res.clock.offsetMs - 180)).toBeLessThan(40);
      expect(res.clock.outOfLine).toBe(false);
    }
  });

  it("warns once when the tracker double-counts steps (worn loose)", () => {
    const w = truth(300, 15);
    const tracker = trackerOf(w);
    tracker.stepsMs = tracker.stepsMs.flatMap((s) => (s >= T0 + 60_000 && s < T0 + 240_000 ? [s, s + 240] : [s]));
    const res = crossCheck(tracker, phoneOf(w));
    const hits = res.windows.filter((x) => x.cause === "tracker-worn-loose");
    expect(hits.length).toBeGreaterThanOrEqual(4);
    expect(hits[0].reaction).toEqual({ kind: "warn-once", message: "Clip the tracker closer to your body." });
    expect(hits.slice(1).every((x) => x.reaction.repeat === true)).toBe(true);
    expect(hits.every((x) => x.confidence <= 0.35 && x.trust === "phone")).toBe(true);
    expect(res.summary.totals.steps).toBe("disagree");
  });

  it("drops magnetic data from the one device near steel", () => {
    const w = truth(300, 16);
    const tracker = trackerOf(w);
    tracker.magUt = tracker.magUt!.map((m) => (m.ms >= T0 + 150_000 && m.ms < T0 + 180_000 ? { ms: m.ms, ut: m.ut + 30 } : m));
    const res = crossCheck(tracker, phoneOf(w));
    expect(res.windows[5]).toMatchObject({ cause: "magnetic-near-tracker", reaction: { kind: "drop-magnetic", device: "tracker" } });
    expect(res.windows.filter((x) => x.cause !== "none")).toHaveLength(1);
    // both near the same steel: that is agreement
    const phone = phoneOf(w);
    phone.magUt = phone.magUt.map((m) => (m.ms >= T0 + 150_000 && m.ms < T0 + 180_000 ? { ms: m.ms, ut: m.ut + 28 } : m));
    expect(crossCheck(tracker, phone).windows[5].cause).toBe("none");
  });

  it("works from Apple history alone: pedometer windows and activity", () => {
    const w = truth(300, 17);
    const pedometer = Array.from({ length: 30 }, (_, i) => {
      const fromMs = T0 + i * 10_000, toMs = fromMs + 10_000;
      const onTable = i >= 12 && i < 21;
      return { fromMs, toMs, steps: onTable ? 0 : w.steps.filter((s) => s >= fromMs && s < toMs).length };
    });
    const res = crossCheck(trackerOf(w), { pedometer, activity: [{ ms: T0, kind: "walking", confidence: "high" }, { ms: T0 + 123_000, kind: "stationary", confidence: "high" }, { ms: T0 + 213_000, kind: "walking", confidence: "high" }] });
    expect(inSpan(res.windows, 120, 210).every((x) => x.cause === "phone-set-down")).toBe(true);
    expect(outside(res.windows, 120, 210).every((x) => x.cause === "none")).toBe(true);
    // Android running total gives the same answer
    let total = 5000;
    const stepCounter = [{ ms: T0, count: total }, ...pedometer.map((p) => ({ ms: p.toMs, count: (total += p.steps) }))];
    const android = crossCheck(trackerOf(w), { stepCounter });
    expect(causesOf(android.windows)).toEqual(causesOf(res.windows));
  });

  it("notes a silent tracker and trusts the phone there", () => {
    const w = truth(300, 18);
    const tracker = trackerOf(w);
    tracker.stepsMs = cutSteps(tracker.stepsMs, 150, 240);
    tracker.gaps = [{ fromMs: T0 + 150_000, toMs: T0 + 240_000 }];
    const hit = inSpan(crossCheck(tracker, phoneOf(w)).windows, 150, 240);
    expect(hit.every((x) => x.cause === "tracker-silent" && x.trust === "phone" && x.confidence <= 0.4)).toBe(true);
  });

  it("keeps every user-facing sentence short and in Walkthru's words", () => {
    const all = [...Object.values(CROSSCHECK_CAUSE_TEXT), ...Object.values(CROSSCHECK_MESSAGES)];
    for (const s of all) {
      expect(s.length).toBeLessThanOrEqual(60);
      expect(s).not.toMatch(/\bpins?\b|\bstor(e)?y\b|\blevel\b/i);
      expect(s).toMatch(/[.?]$/);
    }
    expect(CROSSCHECK_MESSAGES.askFloor).toContain("Floors");
  });

  it("builds the tracker side from the motion pipeline in app time", () => {
    const fit = { offsetMs: T0, msPerUs: 0.001, refUs: 1_000_000, samples: 5, worstRttMs: 4 };
    const side = trackerSideFromMotion(
      { steps: [{ t: 3_000_000, length: 0.7, yaw: 0, vertical: false }], still: [{ from: 5_000_000, to: 9_000_000 }], yawAt: (t) => t / 1e7, hardIronUt: [10, 0, 0] },
      { changes: [{ t: 21_000_000, from: 0, to: -1, kind: "elevator", startedAt: 11_000_000 }] },
      fit,
      { startUs: 1_000_000, endUs: 31_000_000 },
      { floorHeightM: 3.4, mag: [{ t: 2_000_000, b: [40, 30, 0] }] },
    );
    expect(side.startMs).toBe(T0);
    expect(side.endMs).toBe(T0 + 30_000);
    expect(side.stepsMs).toEqual([T0 + 2000]);
    expect(side.still).toEqual([{ fromMs: T0 + 4000, toMs: T0 + 8000 }]);
    expect(side.floorChanges).toEqual([{ ms: T0 + 20_000, startedMs: T0 + 10_000, direction: "down", floors: 1, heightM: 3.4, kind: "elevator" }]);
    expect(side.yaw).toHaveLength(151);
    expect(side.magUt![0].ut).toBeCloseTo(Math.hypot(30, 30), 6);
  });
});

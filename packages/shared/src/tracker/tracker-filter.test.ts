import { describe, expect, it } from "vitest";
import { emptyLog, type MagSample, type TrackerLog } from "./protocol";
import { hardIron } from "./motion";
import { insidePolygon, metresToPct, planAxis, type TrackerPlan, type Wall } from "./plan";
import { runTracker, type TrackerInputs } from "./tracker";

const G = 9.80665;
const T0 = 1_700_000_000_000;
const plan = (over: Partial<TrackerPlan> = {}): TrackerPlan => ({
  pxPerM: 10, pageW: 2000, pageH: 2000, originPx: [1000, 1000], floorHeightM: 4,
  floors: [{ pageId: "p1", name: "Floor 1", level: 0 }], walls: [], ...over,
});
const at = (p: TrackerPlan, x: number, y: number) => {
  const [xPct, yPct] = metresToPct(p, x, y);
  return { pageId: "p1", xPct, yPct };
};
/** Stand 3 s, then walk in a straight line (about 0.7 m a step, 1.8 steps a second). Device time 0 is app time T0. */
function straightWalk(seconds: number, marksAtS: number[] = []): { log: TrackerLog; timeSync: TrackerInputs["timeSync"] } {
  const log = emptyLog();
  for (let i = 0; i < seconds * 200; i++) {
    const walking = i > 600;
    log.imu.push({ t: i * 5000, acc: [0, 0, G + (walking ? 2.6 * Math.sin(2 * Math.PI * 1.8 * (i / 200)) : 0)], gyr: [0, 0, 0] });
    if (i % 8 === 0) log.baro.push({ t: i * 5000, hPa: 1013.25, tempC: 22 });
  }
  for (const s of marksAtS) log.events.push({ t: s * 1e6, code: "mark", arg: 0 });
  const timeSync = [0, 1, 2].map((k) => ({ token: k + 1, sentMs: T0 + k * 30000 - 5, receivedMs: T0 + k * 30000 + 5 }));
  log.replies = timeSync.map((s, k) => ({ t: k * 30e6, token: s.token }));
  return { log, timeSync };
}

describe("plan helpers", () => {
  it("finds the direction the walls run in", () => {
    const grid: Wall[] = [[0, 0, 30, 0], [0, 10, 30, 10], [0, 0, 0, 10], [30, 0, 30, 10], [10, 0, 10, 10]];
    expect(planAxis(grid)).toBeCloseTo(0, 1);
    const a = (25 * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const turned = grid.map((w): Wall => [w[0] * c - w[1] * s, w[0] * s + w[1] * c, w[2] * c - w[3] * s, w[2] * s + w[3] * c]);
    expect((planAxis(turned)! * 180) / Math.PI).toBeCloseTo(25, 0);
    expect(planAxis([])).toBeNull();
  });
  it("knows inside from outside an L-shaped outline", () => {
    const L: [number, number][] = [[0, 0], [20, 0], [20, 5], [5, 5], [5, 20], [0, 20]];
    expect(insidePolygon(L, 2, 15)).toBe(true);
    expect(insidePolygon(L, 15, 15)).toBe(false);
  });
});

describe("magnet offset", () => {
  it("finds the fixed pull of the board while the wearer turns", () => {
    const mag: MagSample[] = [];
    for (let i = 0; i < 720; i++) {
      const a = (i * Math.PI) / 180, tilt = 0.3 * Math.sin(i / 40);
      mag.push({ t: i * 1e4, b: [20 * Math.cos(a) + 7, 20 * Math.sin(a) - 4, -46 * Math.cos(tilt) + 11 + 20 * Math.sin(tilt)] });
    }
    const h = hardIron(mag);
    expect(h[0]).toBeCloseTo(7, 0);
    expect(h[1]).toBeCloseTo(-4, 0);
  });
});

describe("tracker on plans with no walls", () => {
  it("works out an unknown scale and heading from one Node", () => {
    const { log, timeSync } = straightWalk(40);
    const p = plan({ scaleKnown: false });
    // the walk covers about 47 m of stride; on this plan that is 1.5 times as far
    const base: TrackerInputs = { plan: p, log, timeSync, startPoint: { ...at(p, 0, 0), atMs: T0 + 1000 }, nodes: [], marks: [] };
    const dist = runTracker({ ...base, plan: plan(), options: { useNodes: false } }).steps * 0.71;
    const r = runTracker({ ...base, nodes: [{ id: "n1", ...at(p, 0, -1.5 * dist), capturedAtMs: T0 + 39500 }] });
    expect(r.scaleEstimate).toBeGreaterThan(1.3);
    expect(r.scaleEstimate).toBeLessThan(1.7);
    const end = r.at(T0 + 39900, "live")!;
    expect(Math.hypot(end.x, end.y + 1.5 * dist)).toBeLessThan(6);
    // after the walk the early path points the right way too
    const mid = r.at(T0 + 20000, "smoothed")!;
    expect(mid.y).toBeLessThan(-10);
    expect(Math.abs(mid.x)).toBeLessThan(6);
  });
  it("pairs an I-am-here tap with the press before it, not by order", () => {
    const { log, timeSync } = straightWalk(40, [10, 30]);
    const p = plan();
    // the tap for the first press never arrived; the only tap belongs to the press at 30 s
    const r = runTracker({
      plan: p, log, timeSync, startPoint: { ...at(p, 0, 0), atMs: T0 + 1000 }, nodes: [],
      marks: [{ ...at(p, 50, 50), tapMs: T0 + 33000 }],
    });
    expect(r.marksApplied).toBe(1);
    const before = r.at(T0 + 12000, "live")!;
    expect(Math.hypot(before.x - 50, before.y - 50)).toBeGreaterThan(20);
    const after = r.at(T0 + 30100, "live")!;
    expect(Math.hypot(after.x - 50, after.y - 50)).toBeLessThan(3);
  });
  it("grades its own answer: unsure with no fix, sure after a tap", () => {
    const { log, timeSync } = straightWalk(40, [30]);
    const p = plan();
    const r = runTracker({ plan: p, log, timeSync, startPoint: { ...at(p, 0, 0), atMs: T0 + 1000 }, nodes: [], marks: [{ ...at(p, 0, -30), tapMs: T0 + 31000 }] });
    expect(r.at(T0 + 25000, "live")!.confidence).toBe("poor"); // heading unknown: the guesses lie on a ring
    expect(r.at(T0 + 30200, "live")!.confidence).toBe("good");
  });
  it("copes with more walls than a spread call allows", () => {
    const { log, timeSync } = straightWalk(8);
    const walls: Wall[] = Array.from({ length: 150000 }, (_, i) => [200 + (i % 300), 200 + i / 300, 201 + (i % 300), 200 + i / 300]);
    const p = plan({ walls });
    expect(() => runTracker({ plan: p, log, timeSync, startPoint: { ...at(p, 0, 0), atMs: T0 + 1000 }, nodes: [], marks: [], options: { particles: 100 } })).not.toThrow();
  });
});

describe("tracker help from the app", () => {
  it("points the live path the right way from the first step when the user draws a start arrow", () => {
    const { log, timeSync } = straightWalk(30);
    const p = plan();
    const base: TrackerInputs = { plan: p, log, timeSync, startPoint: { ...at(p, 0, 0), atMs: T0 + 1000 }, nodes: [], marks: [] };
    const blind = runTracker(base).at(T0 + 29000, "live")!;
    expect(blind.confidence).not.toBe("good");
    const led = runTracker({ ...base, startPoint: { ...base.startPoint, firstWalkDeg: 90 } }).at(T0 + 29000, "live")!;
    expect(led.y).toBeGreaterThan(20);
    expect(Math.abs(led.x)).toBeLessThan(8);
  });
  it("finds itself again at a Node when it was lost, using the line from the last known spot", () => {
    const { log, timeSync } = straightWalk(70, [38]);
    const p = plan();
    const base: TrackerInputs = { plan: p, log, timeSync, startPoint: { ...at(p, 0, 0), atMs: T0 + 1000 }, nodes: [], marks: [] };
    const d = (sec: number) => (runTracker({ ...base, options: { useNodes: false } }).steps * 0.71 * (sec - 3)) / 67;
    // the user says "I am here" somewhere that makes every guess wrong, then drops a Node 30 s of walking on
    const inp: TrackerInputs = {
      ...base,
      marks: [{ ...at(p, 200, 200), tapMs: T0 + 38500 }],
      nodes: [{ id: "n1", ...at(p, 0, d(69)), capturedAtMs: T0 + 69000 }],
    };
    const off = runTracker({ ...inp, options: { nodeRescueShare: 0, twoPass: false } });
    expect(off.nodeRescues).toBe(0);
    const on = runTracker({ ...inp, options: { twoPass: false } });
    expect(on.nodeRescues).toBe(1);
    // some guesses now sit at the Node, where none did before
    const a = on.at(T0 + 69500, "live")!, b = off.at(T0 + 69500, "live")!;
    expect(Math.hypot(a.x, a.y - d(69))).toBeLessThan(Math.hypot(b.x, b.y - d(69)) - 20);
  });
});

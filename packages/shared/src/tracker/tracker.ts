// "You are here" from a worn tracker: a particle filter on the plan.
// Many guesses ("particles") walk each step the tracker detects. Guesses that walk through walls
// lose weight (soft walls: they are not killed, because plans can be wrong). Nodes the user drops
// on the same Floor gently pull the guesses toward them; Nodes on another Floor are only edits and
// never move the dot. "I am here" taps are the only hard fix, and only change the path from then on.
// Floors come from air pressure (the body), never from which Page is open.
import { fitClock, toAppMs, toDeviceUs, type ClockFit, type SyncSample } from "./clock";
import { detectFloors, detectMotion, type FloorChange, type Step } from "./motion";
import { WallIndex, floorOfPage, pctToMetres, type TrackerPlan } from "./plan";
import type { TrackerLog } from "./protocol";

export type AppPoint = { pageId: string; xPct: number; yPct: number };
export type TrackerNodeHint = AppPoint & { id: string; capturedAtMs: number };
export type TrackerInputs = {
  plan: TrackerPlan;
  log: TrackerLog;
  timeSync: { token: number; sentMs: number; receivedMs: number }[];
  startPoint: AppPoint & { atMs: number };
  nodes: TrackerNodeHint[];
  /** taps the user made after pressing "I am here", in order */
  marks: (AppPoint & { tapMs: number })[];
  options?: Partial<TrackerOptions>;
};
export type TrackerOptions = {
  particles: number;
  seed: number;
  useWalls: boolean;
  useNodes: boolean;
  wallPenalty: number; // weight kept by a guess that walks through a wall
  outsidePenalty: number; // weight kept, per step, by a guess outside the building's outline
  nodeSigmaM: number; // how far from a Node the user may be (about 15 ft)
  nodeFloorWeight: number; // weight kept by guesses far from a Node
  nodeBurstMs: number; // Nodes dropped this close together count once
  headingStepNoiseDeg: number;
  headingDriftDeg: number;
  stairLengthFactor: number;
};
export const DEFAULT_TRACKER_OPTIONS: TrackerOptions = {
  particles: 1200,
  seed: 1,
  useWalls: true,
  useNodes: true,
  wallPenalty: 0.02,
  outsidePenalty: 0.1,
  nodeSigmaM: 4.5,
  nodeFloorWeight: 0.25,
  nodeBurstMs: 20000,
  headingStepNoiseDeg: 4,
  headingDriftDeg: 0.5,
  stairLengthFactor: 0.45,
};

export type TrackPoint = { ms: number; x: number; y: number; floor: number; pageId: string | null; spreadM: number };
export type TrackerResult = {
  clock: ClockFit;
  live: TrackPoint[]; // what the app could show during the walk
  smoothed: TrackPoint[]; // best path after the walk
  floorChanges: (FloorChange & { ms: number; x: number; y: number })[];
  steps: number;
  usedNodes: string[];
  ignoredNodes: { id: string; reason: "other-floor" | "burst" | "unknown-page" }[];
  marksApplied: number;
  gyroBiasDps: number[];
  at: (ms: number, which?: "live" | "smoothed") => TrackPoint | null;
};

function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => {
    const u = Math.max(1e-12, next());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
  };
  return { next, gauss };
}

type Ev =
  | { t: number; k: "step"; step: Step }
  | { t: number; k: "node"; node: TrackerNodeHint; floor: number }
  | { t: number; k: "mark"; tap: AppPoint & { tapMs: number } }
  | { t: number; k: "floor"; change: FloorChange };

export function runTracker(inp: TrackerInputs): TrackerResult {
  const o = { ...DEFAULT_TRACKER_OPTIONS, ...inp.options };
  const { plan, log } = inp;
  const R = rng(o.seed);
  const N = o.particles;

  // clock: device time <-> app time
  const syncs: SyncSample[] = [];
  for (const r of log.replies) {
    const s = inp.timeSync.find((x) => x.token === r.token);
    if (s) syncs.push({ sentMs: s.sentMs, receivedMs: s.receivedMs, deviceUs: r.t });
  }
  const clock = fitClock(syncs);
  const us = (ms: number) => toDeviceUs(clock, ms);
  const ms = (t: number) => toAppMs(clock, t);

  const motion = detectMotion(log.imu);
  const startFloor = floorOfPage(plan, inp.startPoint.pageId) ?? 0;
  const floors = detectFloors(log.baro, motion.steps, plan.floorHeightM, startFloor);

  // building outline: bounding box of the walls (plans rarely have open ground inside them)
  const allW = plan.floors.flatMap((f) => f.walls ?? []).concat(plan.walls);
  const minX = Math.min(...allW.map((w) => Math.min(w[0], w[2]))) - 0.3, maxX = Math.max(...allW.map((w) => Math.max(w[0], w[2]))) + 0.3;
  const minY = Math.min(...allW.map((w) => Math.min(w[1], w[3]))) - 0.3, maxY = Math.max(...allW.map((w) => Math.max(w[1], w[3]))) + 0.3;
  const outside = (x: number, y: number) => allW.length > 0 && (x < minX || x > maxX || y < minY || y > maxY);
  const wallIdx = new Map<number, WallIndex>();
  const wallsFor = (level: number) => {
    let w = wallIdx.get(level);
    if (!w) {
      const f = plan.floors.find((fl) => fl.level === level);
      w = new WallIndex(f?.walls ?? plan.walls);
      wallIdx.set(level, w);
    }
    return w;
  };

  // events in device time
  const evs: Ev[] = motion.steps.map((step) => ({ t: step.t, k: "step" as const, step }));
  const ignoredNodes: TrackerResult["ignoredNodes"] = [];
  const usedNodes: string[] = [];
  let lastNodeMs = -Infinity;
  for (const n of [...inp.nodes].sort((a, b) => a.capturedAtMs - b.capturedAtMs)) {
    const f = floorOfPage(plan, n.pageId);
    if (f === null) {
      ignoredNodes.push({ id: n.id, reason: "unknown-page" });
      continue;
    }
    const bodyFloor = floors.floorAt(us(n.capturedAtMs));
    if (f !== bodyFloor) {
      ignoredNodes.push({ id: n.id, reason: "other-floor" });
      continue;
    }
    if (n.capturedAtMs - lastNodeMs < o.nodeBurstMs) {
      ignoredNodes.push({ id: n.id, reason: "burst" });
      continue;
    }
    lastNodeMs = n.capturedAtMs;
    if (o.useNodes) {
      usedNodes.push(n.id);
      evs.push({ t: us(n.capturedAtMs), k: "node", node: n, floor: f });
    }
  }
  const markEvents = log.events.filter((e) => e.code === "mark");
  markEvents.forEach((e, i) => {
    const tap = inp.marks[i];
    if (tap) evs.push({ t: e.t, k: "mark", tap });
  });
  for (const c of floors.changes) evs.push({ t: c.t, k: "floor", change: c });
  const startT = us(inp.startPoint.atMs);
  evs.sort((a, b) => a.t - b.t);

  // particles
  const X = new Float64Array(N), Y = new Float64Array(N), H0 = new Float64Array(N), S = new Float64Array(N), W = new Float64Array(N);
  const [sx, sy] = pctToMetres(plan, inp.startPoint.xPct, inp.startPoint.yPct);
  for (let i = 0; i < N; i++) {
    X[i] = sx + R.gauss() * 0.6;
    Y[i] = sy + R.gauss() * 0.6;
    H0[i] = R.next() * 2 * Math.PI;
    S[i] = 1 + R.gauss() * 0.08;
    W[i] = 1 / N;
  }
  let floor = startFloor;

  // history for the after-the-walk path (ancestry of the final guesses)
  const histT: number[] = [], histF: number[] = [];
  const histX: Float64Array[] = [], histY: Float64Array[] = [], histA: (Int32Array | null)[] = [];
  const live: TrackPoint[] = [];

  const estimate = (t: number) => {
    let mx = 0, my = 0, sw = 0;
    for (let i = 0; i < N; i++) {
      mx += W[i] * X[i];
      my += W[i] * Y[i];
      sw += W[i];
    }
    mx /= sw;
    my /= sw;
    let v = 0;
    for (let i = 0; i < N; i++) v += W[i] * ((X[i] - mx) ** 2 + (Y[i] - my) ** 2);
    const pageId = plan.floors.find((f) => f.level === floor)?.pageId ?? null;
    live.push({ ms: ms(t), x: mx, y: my, floor, pageId, spreadM: Math.sqrt(v / sw) });
  };
  const record = (t: number) => {
    histT.push(t);
    histF.push(floor);
    histX.push(X.slice());
    histY.push(Y.slice());
    histA.push(null);
  };
  const normalize = () => {
    let s = 0;
    for (let i = 0; i < N; i++) s += W[i];
    if (!(s > 0)) {
      W.fill(1 / N);
      return;
    }
    for (let i = 0; i < N; i++) W[i] /= s;
  };
  const resample = (force = false) => {
    let ess = 0;
    for (let i = 0; i < N; i++) ess += W[i] * W[i];
    ess = 1 / ess;
    if (!force && ess > N / 2) return;
    const idx = new Int32Array(N);
    const step = 1 / N;
    let u = R.next() * step, c = W[0], j = 0;
    for (let i = 0; i < N; i++) {
      while (u > c && j < N - 1) c += W[++j];
      idx[i] = j;
      u += step;
    }
    const nx = new Float64Array(N), ny = new Float64Array(N), nh = new Float64Array(N), ns = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      nx[i] = X[idx[i]] + R.gauss() * 0.05;
      ny[i] = Y[idx[i]] + R.gauss() * 0.05;
      nh[i] = H0[idx[i]];
      ns[i] = S[idx[i]];
    }
    X.set(nx); Y.set(ny); H0.set(nh); S.set(ns);
    W.fill(1 / N);
    if (histA.length) histA[histA.length - 1] = idx;
  };

  record(startT);
  estimate(startT);
  const floorChanges: TrackerResult["floorChanges"] = [];
  let marksApplied = 0;
  const hn = (o.headingStepNoiseDeg * Math.PI) / 180, hd = (o.headingDriftDeg * Math.PI) / 180;
  const walls = () => wallsFor(floor);
  for (const e of evs) {
    if (e.t < startT) continue;
    if (e.k === "step") {
      const wi = walls();
      const L0 = e.step.length * (e.step.vertical ? o.stairLengthFactor : 1);
      for (let i = 0; i < N; i++) {
        H0[i] += R.gauss() * hd;
        const h = H0[i] - e.step.yaw + R.gauss() * hn;
        const L = L0 * S[i] * (1 + R.gauss() * 0.06);
        const nx = X[i] + L * Math.cos(h), ny = Y[i] + L * Math.sin(h);
        if (o.useWalls) {
          if (wi.crosses(X[i], Y[i], nx, ny)) W[i] *= o.wallPenalty;
          if (outside(nx, ny)) W[i] *= o.outsidePenalty;
        }
        X[i] = nx;
        Y[i] = ny;
      }
      normalize();
      record(e.t);
      estimate(e.t);
      resample();
    } else if (e.k === "node") {
      if (e.floor !== floor) continue;
      const [nx, ny] = pctToMetres(plan, e.node.xPct, e.node.yPct);
      const s2 = 2 * o.nodeSigmaM ** 2;
      for (let i = 0; i < N; i++) W[i] *= o.nodeFloorWeight + (1 - o.nodeFloorWeight) * Math.exp(-((X[i] - nx) ** 2 + (Y[i] - ny) ** 2) / s2);
      normalize();
      record(e.t);
      estimate(e.t);
      resample();
    } else if (e.k === "mark") {
      const f = floorOfPage(plan, e.tap.pageId);
      if (f === null) continue;
      resample(true);
      const [tx, ty] = pctToMetres(plan, e.tap.xPct, e.tap.yPct);
      floor = f;
      for (let i = 0; i < N; i++) {
        X[i] = tx + R.gauss() * 0.5;
        Y[i] = ty + R.gauss() * 0.5;
      }
      marksApplied++;
      record(e.t);
      estimate(e.t);
    } else if (e.k === "floor") {
      const before = live[live.length - 1];
      floor = e.change.to;
      floorChanges.push({ ...e.change, ms: ms(e.change.t), x: before?.x ?? 0, y: before?.y ?? 0 });
      record(e.t);
      estimate(e.t);
    }
  }

  // after the walk: follow each final guess back through its ancestors
  const K = histT.length;
  const smoothed: TrackPoint[] = new Array(K);
  let cur = new Int32Array(N);
  for (let i = 0; i < N; i++) cur[i] = i;
  const wFinal = W.slice();
  for (let k = K - 1; k >= 0; k--) {
    // positions at step k are pre-resample; the resample after step k maps new index -> old index
    const A = histA[k];
    const idxAtK = A ? Int32Array.from(cur, (j) => A[j]) : cur;
    let mx = 0, my = 0;
    for (let i = 0; i < N; i++) {
      mx += wFinal[i] * histX[k][idxAtK[i]];
      my += wFinal[i] * histY[k][idxAtK[i]];
    }
    let v = 0;
    for (let i = 0; i < N; i++) v += wFinal[i] * ((histX[k][idxAtK[i]] - mx) ** 2 + (histY[k][idxAtK[i]] - my) ** 2);
    // after the walk the Floor change can be placed mid-climb instead of when it was confirmed
    let fl = histF[k];
    for (const c of floors.changes) if (histT[k] >= (c.startedAt + c.t) / 2 && histT[k] < c.t) fl = c.to;
    smoothed[k] = {
      ms: ms(histT[k]),
      x: mx,
      y: my,
      floor: fl,
      pageId: plan.floors.find((f) => f.level === fl)?.pageId ?? null,
      spreadM: Math.sqrt(v),
    };
    cur = idxAtK;
  }

  const at = (q: number, which: "live" | "smoothed" = "smoothed") => {
    const arr = which === "live" ? live : smoothed;
    if (!arr.length) return null;
    if (q <= arr[0].ms) return arr[0];
    if (q >= arr[arr.length - 1].ms) return arr[arr.length - 1];
    let lo = 0, hi = arr.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (arr[m].ms <= q) lo = m;
      else hi = m;
    }
    const a = arr[lo], b = arr[hi];
    if (a.floor !== b.floor) return a;
    const f = (q - a.ms) / (b.ms - a.ms || 1);
    return { ...a, ms: q, x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) };
  };

  return {
    clock,
    live,
    smoothed,
    floorChanges,
    steps: motion.steps.length,
    usedNodes,
    ignoredNodes,
    marksApplied,
    gyroBiasDps: motion.gyroBiasDps,
    at,
  };
}

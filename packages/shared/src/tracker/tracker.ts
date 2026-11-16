// "You are here" from a worn tracker: a particle filter on the plan.
// Many guesses ("particles") walk each step the tracker detects. Guesses that walk through walls
// lose weight (soft walls: they are not killed, because plans can be wrong). Nodes the user drops
// on the same Floor gently pull the guesses toward them; Nodes on another Floor are only edits and
// never move the dot. "I am here" taps are the only hard fix, and only change the path from then on.
// Floors come from air pressure (the body), never from which Page is open.
import { fitClock, toAppMs, toDeviceUs, type ClockFit, type SyncSample } from "./clock";
import { detectFloors, detectMotion, type FloorChange, type Step } from "./motion";
import { WallIndex, floorOfPage, insidePolygon, pctToMetres, planAxis, type TrackerPlan } from "./plan";
import { splitLogByBoot, type TrackerLog } from "./protocol";

export type AppPoint = { pageId: string; xPct: number; yPct: number };
export type TrackerNodeHint = AppPoint & { id: string; capturedAtMs: number };
export type TrackerInputs = {
  plan: TrackerPlan;
  log: TrackerLog;
  timeSync: { token: number; sentMs: number; receivedMs: number }[];
  /** firstWalkDeg: optional arrow the user drew for the way they will first walk (degrees on the page, 0 = right, 90 = down) */
  startPoint: AppPoint & { atMs: number; firstWalkDeg?: number; firstWalkSigmaDeg?: number };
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
  nodeNearSigmaM: number; // standing at the Node
  nodeNearShare: number;
  nodeWallFactor: number; // a far Node counts this much less when a wall is between it and the guess
  markSigmaM: number; // how well an "I am here" tap is trusted when it teaches heading and scale
  scaleJitter: number; // how fast the step-to-plan scale may change, per resample
  scaleSpread: number; // first guess of the scale when the plan's scale is known
  scaleDoubtShare: number; // share of guesses that doubt a known scale
  useAxis: boolean; // long straight walks tend to run along the building's walls
  axisSigmaDeg: number;
  axisFloor: number;
  twoPass: boolean; // after the walk, run again with the heading and scale the first run ended on
  nodeRescueShare: number; // share of guesses moved to a Node when almost none were near it (0 turns this off)
  nodeRescueBelow: number; // "almost none": weight within two Node distances
  freeShare: number; // share of guesses that ignore walls; when they win, the plan doesn't match the walk
  freeStepWeight: number;
};
export const DEFAULT_TRACKER_OPTIONS: TrackerOptions = {
  particles: 1200,
  seed: 1,
  useWalls: true,
  useNodes: true,
  wallPenalty: 0.02,
  outsidePenalty: 0.1,
  nodeSigmaM: 4.5,
  nodeFloorWeight: 0.03,
  nodeBurstMs: 20000,
  headingStepNoiseDeg: 4,
  headingDriftDeg: 0.5,
  stairLengthFactor: 0.45,
  nodeNearSigmaM: 1.5,
  nodeNearShare: 0.5,
  nodeWallFactor: 0.3,
  markSigmaM: 3,
  scaleJitter: 0.012,
  scaleSpread: 0.08,
  scaleDoubtShare: 0.2,
  useAxis: true,
  axisSigmaDeg: 8,
  axisFloor: 0.8,
  twoPass: true,
  nodeRescueShare: 0.4, nodeRescueBelow: 0.02,
  freeShare: 0.1,
  freeStepWeight: 0.93,
};

/** How far to trust a point: good (show a dot), fair (show an area), poor (say "not sure"). */
export type TrackConfidence = "good" | "fair" | "poor";
export type TrackPoint = { ms: number; x: number; y: number; floor: number; pageId: string | null; spreadM: number; confidence: TrackConfidence };
export type TrackerResult = {
  clock: ClockFit;
  live: TrackPoint[]; // what the app could show during the walk
  smoothed: TrackPoint[]; // best path after the walk
  floorChanges: (FloorChange & { ms: number; x: number; y: number })[];
  steps: number;
  usedNodes: string[];
  ignoredNodes: { id: string; reason: "other-floor" | "burst" | "unknown-page" }[];
  marksApplied: number;
  /** times the tracker restarted during the walk; above 0, only the longest stretch was tracked */
  restarts: number;
  /** times a Node found the tracker far away and pulled guesses back to it */
  nodeRescues: number;
  /** steps on the plan per step measured: 1 means the plan's scale and the walker's stride agree */
  scaleEstimate: number;
  /** 0..1: how much of the walk went better when walls were ignored. Above about 0.5 the plan doesn't match the walk. */
  planMismatch: number;
  /** after the walk: how far the path was from each Node when it was dropped. A big gap on a sure path means the Node may be misplaced. */
  nodeChecks: { id: string; distM: number; suspect: boolean }[];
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
  | { t: number; k: "node"; nodes: TrackerNodeHint[]; floor: number }
  | { t: number; k: "mark"; tap: AppPoint & { tapMs: number } }
  | { t: number; k: "floor"; change: FloorChange };

/** What the first pass learned by the end of the walk: which way the tracker's own heading maps onto the page, and the scale. */
type Learned = { h0: number; s: number };

export function runTracker(inp: TrackerInputs): TrackerResult {
  const first = runOnce(inp, null);
  const o = { ...DEFAULT_TRACKER_OPTIONS, ...inp.options };
  if (!o.twoPass || !first.learned) return first.result;
  // After the walk, the heading and scale that took a few Nodes to work out are known from the first
  // step. Walk it again with them: the early part of the path, drawn while still guessing, comes out right.
  const second = runOnce(inp, first.learned);
  return { ...second.result, live: first.result.live, at: (q, which = "smoothed") => (which === "live" ? first.result.at(q, "live") : second.result.at(q, "smoothed")),
    nodeRescues: first.result.nodeRescues, planMismatch: first.result.planMismatch };
}

function runOnce(inp: TrackerInputs, learned: Learned | null): { result: TrackerResult; learned: Learned | null } {
  const o = { ...DEFAULT_TRACKER_OPTIONS, ...inp.options };
  const { plan } = inp;
  // A tracker that restarted mid-walk starts its clock again from zero. Mixing the two clocks would
  // scramble the path, so for now only the longest stretch between restarts is tracked.
  const parts = splitLogByBoot(inp.log);
  const log = parts.reduce((a, b) => (b.imu.length > a.imu.length ? b : a));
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

  const motion = detectMotion(log.imu, {}, log.mag);
  const startFloor = floorOfPage(plan, inp.startPoint.pageId) ?? 0;
  const floors = detectFloors(log.baro, motion.steps, plan.floorHeightM, startFloor);

  // building outline: bounding box of the walls (plans rarely have open ground inside them)
  const allW = plan.floors.flatMap((f) => f.walls ?? []).concat(plan.walls);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity; // a loop: a traced plan can hold more walls than a spread call allows
  for (const w of allW) {
    minX = Math.min(minX, w[0], w[2]);
    maxX = Math.max(maxX, w[0], w[2]);
    minY = Math.min(minY, w[1], w[3]);
    maxY = Math.max(maxY, w[1], w[3]);
  }
  minX -= 0.3; maxX += 0.3; minY -= 0.3; maxY += 0.3;
  const poly = plan.outline && plan.outline.length >= 3 ? plan.outline : null;
  const outside = (x: number, y: number) =>
    poly ? !insidePolygon(poly, x, y) : allW.length > 0 && (x < minX || x > maxX || y < minY || y > maxY);
  const wallTrust = Math.min(1, Math.max(0, plan.wallTrust ?? 0.95));
  const wallKeep = 1 - (wallTrust / 0.95) * (1 - o.wallPenalty); // weight kept on crossing a wall
  const outKeep = poly || allW.length ? 1 - (wallTrust / 0.95) * (1 - o.outsidePenalty) : 1;
  const axis = o.useAxis ? planAxis(allW) : null;
  const scaleKnown = plan.scaleKnown !== false;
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
  let burst: { t0: number; nodes: TrackerNodeHint[]; floor: number } | null = null;
  const flush = () => {
    if (burst && o.useNodes) evs.push({ t: us(burst.nodes[0].capturedAtMs), k: "node", nodes: burst.nodes, floor: burst.floor });
    burst = null;
  };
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
    // Nodes dropped in a burst come from one standing spot: they count once, together
    if (burst && burst.floor === f && n.capturedAtMs - burst.t0 < o.nodeBurstMs) {
      burst.nodes.push(n);
      ignoredNodes.push({ id: n.id, reason: "burst" });
      continue;
    }
    flush();
    burst = { t0: n.capturedAtMs, nodes: [n], floor: f };
    if (o.useNodes) usedNodes.push(n.id);
  }
  flush();
  const markEvents = log.events.filter((e) => e.code === "mark");
  // Pair each tap with the button press just before it, by time. Pairing by order would shift every
  // later fix to the wrong spot after one missed tap or one press lost over Bluetooth.
  const pressUsed = new Set<number>();
  for (const tap of [...inp.marks].sort((a, b) => a.tapMs - b.tapMs)) {
    let best = -1;
    markEvents.forEach((e, i) => {
      const pressMs = ms(e.t);
      if (pressUsed.has(i) || pressMs > tap.tapMs + 2000 || tap.tapMs - pressMs > 120000) return;
      if (best < 0 || e.t > markEvents[best].t) best = i;
    });
    if (best < 0) continue;
    pressUsed.add(best);
    evs.push({ t: markEvents[best].t, k: "mark", tap });
  }
  for (const c of floors.changes) evs.push({ t: c.t, k: "floor", change: c });
  const startT = us(inp.startPoint.atMs);
  evs.sort((a, b) => a.t - b.t);

  // particles
  const X = new Float64Array(N), Y = new Float64Array(N), H0 = new Float64Array(N), S = new Float64Array(N), W = new Float64Array(N);
  const FREE = new Uint8Array(N);
  const [sx, sy] = pctToMetres(plan, inp.startPoint.xPct, inp.startPoint.yPct);
  const firstStep = motion.steps.find((st) => st.t >= startT);
  const arrow = inp.startPoint.firstWalkDeg !== undefined && firstStep ? (inp.startPoint.firstWalkDeg * Math.PI) / 180 + firstStep.yaw : null;
  const arrowSigma = ((inp.startPoint.firstWalkSigmaDeg ?? 20) * Math.PI) / 180;
  for (let i = 0; i < N; i++) {
    X[i] = sx + R.gauss() * 0.6;
    Y[i] = sy + R.gauss() * 0.6;
    // with an arrow, most guesses start along it (a few still look everywhere: arrows get drawn wrong)
    H0[i] = learned && i % 10 < 7 ? learned.h0 + R.gauss() * 0.14 : arrow !== null && R.next() < 0.85 ? arrow + R.gauss() * arrowSigma : R.next() * 2 * Math.PI;
    // with no trusted scale, guess anywhere from half to double
    // even a "known" scale is sometimes set wrong, so a few guesses start well away from it
    S[i] = !scaleKnown
      ? Math.exp((R.next() * 2 - 1) * Math.LN2)
      : R.next() < o.scaleDoubtShare
        ? Math.exp((R.next() * 2 - 1) * Math.log(1.7))
        : 1 + R.gauss() * o.scaleSpread;
    if (learned && i % 10 < 7) S[i] = learned.s * Math.exp(R.gauss() * 0.05);
    W[i] = 1 / N;
    FREE[i] = o.useWalls && R.next() < o.freeShare ? 1 : 0;
  }
  const sJit = o.scaleJitter * (scaleKnown ? 1 : 2.5);
  let floor = startFloor;

  // history for the after-the-walk path (ancestry of the final guesses)
  const histT: number[] = [], histF: number[] = [];
  const histX: Float64Array[] = [], histY: Float64Array[] = [], histA: (Int32Array | null)[] = [];
  const live: TrackPoint[] = [];

  let freeNow = o.freeShare, freeSum = 0, freeN = 0;
  const grade = (spreadM: number, free: number): TrackConfidence =>
    spreadM > 6 || free > 0.6 ? "poor" : spreadM > 2.5 || free > 0.35 ? "fair" : "good";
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
    let fr = 0;
    for (let i = 0; i < N; i++) if (FREE[i]) fr += W[i];
    fr /= sw;
    freeNow += (fr - freeNow) * 0.05;
    freeSum += fr;
    freeN++;
    const spreadM = Math.sqrt(v / sw);
    live.push({ ms: ms(t), x: mx, y: my, floor, pageId, spreadM, confidence: grade(spreadM, freeNow) });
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
    const nf = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      nx[i] = X[idx[i]] + R.gauss() * 0.05;
      ny[i] = Y[idx[i]] + R.gauss() * 0.05;
      nh[i] = H0[idx[i]];
      // the scale may creep: a plan's scale is rarely exact, and stride changes through a walk
      ns[i] = Math.min(3, Math.max(0.33, S[idx[i]] * Math.exp(R.gauss() * sJit)));
      // guesses that ignore walls soon go back to obeying them, and a few obeying ones let go:
      // the ignoring kind only stays in front while the plan keeps being wrong
      nf[i] = !o.useWalls ? 0 : FREE[idx[i]] ? (R.next() < 0.25 ? 0 : 1) : R.next() < 0.03 ? 1 : 0;
    }
    X.set(nx); Y.set(ny); H0.set(nh); S.set(ns); FREE.set(nf);
    W.fill(1 / N);
    if (histA.length) histA[histA.length - 1] = idx;
  };

  record(startT);
  estimate(startT);
  const floorChanges: TrackerResult["floorChanges"] = [];
  let marksApplied = 0;
  let rescues = 0;
  // dead reckoning in the tracker's own frame, and the last place the app told us where we were
  let gx = 0, gy = 0;
  let anchor = { x: sx, y: sy, gx: 0, gy: 0, sigma: 0.6 };
  const hn = (o.headingStepNoiseDeg * Math.PI) / 180, hd = (o.headingDriftDeg * Math.PI) / 180;
  const walls = () => wallsFor(floor);
  const recent: Step[] = [];
  const axS2 = 2 * ((o.axisSigmaDeg * Math.PI) / 180) ** 2;
  for (const e of evs) {
    if (e.t < startT) continue;
    if (e.k === "step") {
      const wi = walls();
      const L0 = e.step.length * (e.step.vertical ? o.stairLengthFactor : 1);
      recent.push(e.step);
      if (recent.length > 8) recent.shift();
      let straight = false;
      if (axis !== null && recent.length === 8 && e.step.t - recent[0].t < 8e6) {
        let lo = Infinity, hi = -Infinity;
        for (const r of recent) {
          lo = Math.min(lo, r.yaw);
          hi = Math.max(hi, r.yaw);
        }
        straight = hi - lo < (10 * Math.PI) / 180;
        // one vote per straight stretch: voting on every step would rule out a long diagonal across a hall
        if (straight) recent.length = 0;
      }
      gx += L0 * Math.cos(-e.step.yaw);
      gy += L0 * Math.sin(-e.step.yaw);
      for (let i = 0; i < N; i++) {
        H0[i] += R.gauss() * hd;
        const h = H0[i] - e.step.yaw + R.gauss() * hn;
        const L = L0 * S[i] * (1 + R.gauss() * 0.06);
        const nx = X[i] + L * Math.cos(h), ny = Y[i] + L * Math.sin(h);
        if (o.useWalls) {
          if (FREE[i]) W[i] *= o.freeStepWeight;
          else {
            if (wi.crosses(X[i], Y[i], nx, ny)) W[i] *= wallKeep;
            if (outside(nx, ny)) W[i] *= outKeep;
          }
        }
        if (straight) {
          // angle to the nearest wall direction (0, 90, 180, 270 from the plan's own grid)
          let d = (h - (axis as number)) % (Math.PI / 2);
          if (d < 0) d += Math.PI / 2;
          if (d > Math.PI / 4) d -= Math.PI / 2;
          W[i] *= o.axisFloor + (1 - o.axisFloor) * Math.exp(-(d * d) / axS2);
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
      // The user is either standing at the Node (tight), or dropped it from across the room (loose, and
      // less likely through a wall), or it is simply in the wrong place (the floor keeps those guesses alive).
      const pts = e.nodes.map((n) => pctToMetres(plan, n.xPct, n.yPct));
      const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
      const far2 = 2 * o.nodeSigmaM ** 2, near2 = 2 * o.nodeNearSigmaM ** 2;
      const wi = walls();
      const nearShare = pts.length > 1 ? 0 : o.nodeNearShare;
      // "The Node is wrong" is one chance spread over everywhere the guesses are. When the guesses are
      // scattered wide, that chance at any one spot is tiny, so a Node then counts for much more.
      const sp = live.length ? live[live.length - 1].spreadM : 0;
      const nodeFloor = o.nodeFloorWeight * Math.min(1, (o.nodeSigmaM * o.nodeSigmaM) / (2 * sp * sp + 1e-9));
      let nearMass = 0;
      for (let i = 0; i < N; i++) {
        const d2 = (X[i] - cx) ** 2 + (Y[i] - cy) ** 2;
        let far = Math.exp(-d2 / far2);
        if (o.useWalls && !FREE[i] && d2 > 1 && far > 0.01 && wi.crosses(X[i], Y[i], cx, cy)) far *= 1 - (wallTrust / 0.95) * (1 - o.nodeWallFactor);
        const near = nearShare ? Math.exp(-d2 / near2) : 0;
        if (d2 < 4 * o.nodeSigmaM * o.nodeSigmaM) nearMass += W[i];
        W[i] *= nodeFloor + (1 - nodeFloor) * (nearShare * near + (1 - nearShare) * far);
      }
      normalize();
      record(e.t);
      if (o.nodeRescueShare > 0 && nearMass < o.nodeRescueBelow) {
        // Hardly any guess is near the Node: either the Node is wrong or the tracker is lost. Hedge: move a
        // share of the guesses to the Node, half of them with a fresh heading and scale. The next Node,
        // tap or wall settles which camp was right.
        resample(true);
        // Two known spots a good walk apart give the heading and the scale outright: the line between
        // them on the page against the line the tracker walked.
        const dx = gx - anchor.gx, dy = gy - anchor.gy, dLen = Math.hypot(dx, dy);
        const Dx = cx - anchor.x, Dy = cy - anchor.y, DLen = Math.hypot(Dx, Dy);
        const pair = dLen > 12 && DLen > 12;
        const posS = Math.hypot(anchor.sigma, o.nodeNearSigmaM * 1.5);
        const hPair = Math.atan2(Dy, Dx) - Math.atan2(dy, dx), hSig = Math.atan2(posS, DLen), sSig = posS / DLen;
        for (let i = 0; i < N; i++) {
          if (R.next() >= o.nodeRescueShare) continue;
          X[i] = cx + R.gauss() * o.nodeNearSigmaM;
          Y[i] = cy + R.gauss() * o.nodeNearSigmaM;
          FREE[i] = 0;
          const u = R.next();
          if (pair && u < 0.7) {
            H0[i] = hPair + R.gauss() * hSig;
            S[i] = Math.min(3, Math.max(0.33, (DLen / dLen) * Math.exp(R.gauss() * sSig)));
          } else if (u < 0.85) {
            H0[i] = R.next() * 2 * Math.PI;
            S[i] = scaleKnown ? 1 + R.gauss() * o.scaleSpread : Math.exp((R.next() * 2 - 1) * Math.LN2);
          }
        }
        rescues++;
        record(e.t);
        estimate(e.t);
      } else {
        estimate(e.t);
        resample();
      }
      anchor = { x: cx, y: cy, gx, gy, sigma: nearShare ? o.nodeNearSigmaM * 1.5 : o.nodeSigmaM };
    } else if (e.k === "mark") {
      const f = floorOfPage(plan, e.tap.pageId);
      if (f === null) continue;
      const [tx, ty] = pctToMetres(plan, e.tap.xPct, e.tap.yPct);
      // first let the tap teach: guesses that were already near it had the right heading and scale
      if (f === floor) {
        const m2 = 2 * o.markSigmaM ** 2;
        for (let i = 0; i < N; i++) W[i] *= 1e-3 + Math.exp(-((X[i] - tx) ** 2 + (Y[i] - ty) ** 2) / m2);
        normalize();
      }
      resample(true);
      floor = f;
      for (let i = 0; i < N; i++) {
        X[i] = tx + R.gauss() * 0.5;
        Y[i] = ty + R.gauss() * 0.5;
      }
      marksApplied++;
      anchor = { x: tx, y: ty, gx, gy, sigma: 0.5 };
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
      confidence: "good",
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

  // the after-the-walk path has no spread of its own worth trusting (the family tree of guesses thins out),
  // so it borrows the live grade from the same moment
  for (let k = 0, j = 0; k < K; k++) {
    while (j < live.length - 1 && live[j].ms < smoothed[k].ms) j++;
    smoothed[k].confidence = live[j].confidence;
  }
  let sEst = 0;
  for (let i = 0; i < N; i++) sEst += W[i] * S[i];
  const nodeChecks = inp.nodes
    .filter((n) => usedNodes.includes(n.id) || ignoredNodes.some((g) => g.id === n.id && g.reason === "burst"))
    .map((n) => {
      const p = at(n.capturedAtMs, "smoothed");
      const [nx, ny] = pctToMetres(plan, n.xPct, n.yPct);
      const distM = p ? Math.hypot(p.x - nx, p.y - ny) : 0;
      return { id: n.id, distM, suspect: !!p && distM > 8 && p.confidence === "good" };
    });

  // what a second pass may reuse: only when the guesses ended close together and agree on heading
  let hc = 0, hs = 0;
  for (let i = 0; i < N; i++) { hc += W[i] * Math.cos(H0[i]); hs += W[i] * Math.sin(H0[i]); }
  const endSpread = live.length ? live[live.length - 1].spreadM : Infinity;
  const out: Learned | null = !learned && Math.hypot(hc, hs) > 0.95 && endSpread < 10 ? { h0: Math.atan2(hs, hc), s: sEst } : null;

  const result: TrackerResult = {
    restarts: parts.length - 1,
    nodeRescues: rescues,
    scaleEstimate: sEst,
    planMismatch: freeN ? freeSum / freeN : 0,
    nodeChecks,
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
  return { result, learned: out };
}

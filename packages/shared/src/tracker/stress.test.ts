// Stress test of the tracker against poor plans. Runs only when WT_STRESS_DIR points at a folder of
// simulator outputs (one sub-folder per walk: ble.bin, app.json, plan.json, truth.json).
// Each walk is tracked on the true plan and on spoiled copies of it: wrong scale, missing walls,
// closed doors, false walls, outline only (an aerial photo), no walls, a hand-drawn warp.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FragmentJoiner, addNotification, emptyLog, finishLog } from "./protocol";
import { runTracker, type TrackerInputs, type TrackerOptions } from "./tracker";
import type { TrackerPlan, Wall } from "./plan";

const root = process.env.WT_STRESS_DIR;
const only = process.env.WT_STRESS_ONLY?.split(",");
const onlyVar = process.env.WT_STRESS_VARIANTS?.split("|");
type Truth = { path: { ms: number; x: number; y: number; floor: number }[]; events: { ms: number; tag: string; x: number; y: number; floor: number }[] };
type P2 = [number, number];

function loadLog(file: string) {
  const buf = readFileSync(file);
  const log = emptyLog();
  const joiner = new FragmentJoiner();
  const chars = ["data", "control", "status"] as const;
  let o = 0;
  while (o + 11 <= buf.length) {
    const len = buf.readUInt16LE(o + 9);
    addNotification(log, joiner, chars[buf[o + 8]], new Uint8Array(buf.buffer, buf.byteOffset + o + 11, len));
    o += 11 + len;
  }
  return finishLog(log);
}
function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A spoiled plan: how the drawing maps true metres to the picture, what scale the app believes, which walls it has. */
type Variant = {
  name: string;
  scaleK?: number; // believed px-per-metre = true * scaleK
  scaleKnown?: boolean; // false: the app has no trusted scale
  warpM?: number; // hand-drawn: the drawing is off by up to this many metres, smoothly
  walls?: (w: Wall[], outline: Wall[], r: () => number) => Wall[];
  options?: Partial<TrackerOptions>;
  wallTrust?: number; // what the app would know: a sketch is trusted less than a CAD plan
};
const isOutline = (w: Wall, W: number, H: number) =>
  (w[0] === w[2] && (w[0] === 0 || w[0] === W)) || (w[1] === w[3] && (w[1] === 0 || w[1] === H));
const closeDoors = (walls: Wall[]): Wall[] => {
  // join collinear pieces that are a door's width apart
  const out: Wall[] = [];
  const used = new Set<number>();
  walls.forEach((a, i) => {
    if (used.has(i)) return;
    let cur: Wall = [...a] as Wall;
    let again = true;
    while (again) {
      again = false;
      walls.forEach((b, j) => {
        if (j === i || used.has(j)) return;
        const horiz = cur[1] === cur[3] && b[1] === b[3] && cur[1] === b[1];
        const vert = cur[0] === cur[2] && b[0] === b[2] && cur[0] === b[0];
        if (horiz) {
          const [c0, c1] = [Math.min(cur[0], cur[2]), Math.max(cur[0], cur[2])], [b0, b1] = [Math.min(b[0], b[2]), Math.max(b[0], b[2])];
          if (b0 - c1 > 0 && b0 - c1 <= 2.1) { cur = [c0, cur[1], b1, cur[1]]; used.add(j); again = true; }
          else if (c0 - b1 > 0 && c0 - b1 <= 2.1) { cur = [b0, cur[1], c1, cur[1]]; used.add(j); again = true; }
        } else if (vert) {
          const [c0, c1] = [Math.min(cur[1], cur[3]), Math.max(cur[1], cur[3])], [b0, b1] = [Math.min(b[1], b[3]), Math.max(b[1], b[3])];
          if (b0 - c1 > 0 && b0 - c1 <= 2.1) { cur = [cur[0], c0, cur[0], b1]; used.add(j); again = true; }
          else if (c0 - b1 > 0 && c0 - b1 <= 2.1) { cur = [cur[0], b0, cur[0], c1]; used.add(j); again = true; }
        }
      });
    }
    used.add(i);
    out.push(cur);
  });
  return out;
};
const VARIANTS: Variant[] = [
  { name: "good plan" },
  { name: "scale 15% small", scaleK: 0.85 },
  { name: "scale 15% big", scaleK: 1.15 },
  { name: "scale 30% small", scaleK: 0.7 },
  { name: "scale 40% big", scaleK: 1.4 },
  { name: "no scale given", scaleK: 1.6, scaleKnown: false },
  { name: "doors drawn shut", walls: (w) => closeDoors(w) },
  { name: "40% of inner walls missing", walls: (w, o, r) => w.filter((x) => o.includes(x) || r() > 0.4) },
  {
    name: "false walls (furniture, text)",
    walls: (w, o, r) => {
      const xs = o.flatMap((q) => [q[0], q[2]]), ys = o.flatMap((q) => [q[1], q[3]]);
      const W = Math.max(...xs), H = Math.max(...ys);
      const extra: Wall[] = [];
      for (let i = 0; i < Math.round((W * H) / 40); i++) {
        const x = r() * W, y = r() * H, L = 1 + r() * 3;
        extra.push(r() > 0.5 ? [x, y, Math.min(W, x + L), y] : [x, y, x, Math.min(H, y + L)]);
      }
      return w.concat(extra);
    },
  },
  { name: "outline only (aerial photo)", walls: (_w, o) => o },
  { name: "outline only, scale 20% off", scaleK: 1.2, walls: (_w, o) => o },
  { name: "no walls at all", walls: () => [] },
  { name: "hand-drawn (warped 2 m)", warpM: 2, wallTrust: 0.4 },
  { name: "hand-drawn (warped 4 m), doors shut", warpM: 4, wallTrust: 0.4, walls: (w) => closeDoors(w) },
  { name: "hand-drawn, no scale", warpM: 3, wallTrust: 0.4, scaleK: 0.65, scaleKnown: false },
];

function score(truth: Truth, at: (ms: number) => { x: number; y: number; floor: number } | null, from: number, to: number) {
  const errs: number[] = [];
  let ok = 0;
  for (const p of truth.path) {
    if (p.ms < from || p.ms > to) continue;
    const e = at(p.ms);
    if (!e) continue;
    if (e.floor === p.floor) ok++;
    errs.push(Math.hypot(e.x - p.x, e.y - p.y));
  }
  const n = errs.length;
  errs.sort((a, b) => a - b);
  return { mean: errs.reduce((a, b) => a + b, 0) / n, p90: errs[Math.floor(0.9 * n)], floor: ok / n };
}

describe.skipIf(!root)("tracker on poor plans", () => {
  it("scores every walk on every kind of plan", () => {
    const dirs = readdirSync(root as string).filter((d) => existsSync(join(root as string, d, "ble.bin")) && (!only || only.includes(d)));
    const rows: Record<string, unknown>[] = [];
    for (const d of dirs) {
      const dir = join(root as string, d);
      const log = loadLog(join(dir, "ble.bin"));
      const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8"));
      const plan = JSON.parse(readFileSync(join(dir, "plan.json"), "utf8")) as TrackerPlan;
      const truth = JSON.parse(readFileSync(join(dir, "truth.json"), "utf8")) as Truth;
      const xs = plan.walls.flatMap((w) => [w[0], w[2]]), ys = plan.walls.flatMap((w) => [w[1], w[3]]);
      const BW = Math.max(...xs), BH = Math.max(...ys);
      let outline = plan.walls.filter((w) => isOutline(w, BW, BH));
      // a real plan's outer walls rarely sit on the page edges: stand in its bounding box
      if (outline.length < 4) {
        const X0 = Math.min(...xs), Y0 = Math.min(...ys);
        outline = [[X0, Y0, BW, Y0], [BW, Y0, BW, BH], [BW, BH, X0, BH], [X0, BH, X0, Y0]];
      }
      for (const v of VARIANTS) {
        if (onlyVar && !onlyVar.includes(v.name)) continue;
        const r = rand(7);
        const A = v.warpM ?? 0;
        // the drawing: true metres -> metres as drawn (then the same px-per-metre as the page)
        const warp = (x: number, y: number): P2 => [
          x + A * Math.sin((2 * Math.PI * y) / (BH * 1.3) + 0.7) * 0.7 + A * 0.5 * Math.sin((2 * Math.PI * x) / (BW * 0.9)),
          y + A * Math.sin((2 * Math.PI * x) / (BW * 1.1) + 1.9) * 0.7,
        ];
        const unwarp = (x: number, y: number): P2 => {
          let gx = x, gy = y;
          for (let i = 0; i < 12; i++) {
            const [wx, wy] = warp(gx, gy);
            gx += x - wx;
            gy += y - wy;
          }
          return [gx, gy];
        };
        const k = v.scaleK ?? 1;
        // drawn metres -> what the tracker thinks are metres
        const toTracker = (x: number, y: number): P2 => { const [wx, wy] = warp(x, y); return [wx / k, wy / k]; };
        const fromTracker = (x: number, y: number): P2 => unwarp(x * k, y * k);
        let walls = v.walls ? v.walls(plan.walls, outline, r) : plan.walls;
        // cut walls into 2 m pieces so a warp bends them
        const pieces: Wall[] = [];
        for (const w of walls) {
          const L = Math.hypot(w[2] - w[0], w[3] - w[1]);
          const n = A ? Math.max(1, Math.ceil(L / 2)) : 1;
          for (let i = 0; i < n; i++) {
            const a = toTracker(w[0] + ((w[2] - w[0]) * i) / n, w[1] + ((w[3] - w[1]) * i) / n);
            const b = toTracker(w[0] + ((w[2] - w[0]) * (i + 1)) / n, w[1] + ((w[3] - w[1]) * (i + 1)) / n);
            pieces.push([a[0], a[1], b[0], b[1]]);
          }
        }
        walls = pieces;
        const plan2: TrackerPlan = { ...plan, pxPerM: plan.pxPerM * k, walls, floors: plan.floors.map((f) => ({ ...f, walls: undefined })) };
        if (v.scaleKnown === false) plan2.scaleKnown = false;
        if (v.wallTrust !== undefined) plan2.wallTrust = v.wallTrust;
        // where the user taps on the spoiled drawing for a true spot
        const remap = <T extends { xPct: number; yPct: number }>(p: T): T => {
          const tx = (p.xPct * plan.pageW - plan.originPx[0]) / plan.pxPerM, ty = (p.yPct * plan.pageH - plan.originPx[1]) / plan.pxPerM;
          const [wx, wy] = warp(tx, ty);
          return { ...p, xPct: (plan.originPx[0] + wx * plan.pxPerM) / plan.pageW, yPct: (plan.originPx[1] + wy * plan.pxPerM) / plan.pageH };
        };
        const sp = remap(app.startPoint);
        if (process.env.WT_STRESS_ARROW) {
          // the user draws the way they will first walk, about 15 degrees off
          const mv = truth.path.filter((q) => q.ms >= app.recording.startMs);
          const i0 = mv.findIndex((q) => Math.hypot(q.x - mv[0].x, q.y - mv[0].y) > 0.5);
          const far = mv.find((q, i) => i > i0 && Math.hypot(q.x - mv[i0].x, q.y - mv[i0].y) > 3) ?? mv[mv.length - 1];
          const a0 = toTracker(mv[i0].x, mv[i0].y), a1 = toTracker(far.x, far.y);
          (sp as TrackerInputs["startPoint"]).firstWalkDeg = (Math.atan2(a1[1] - a0[1], a1[0] - a0[0]) * 180) / Math.PI + (r() * 2 - 1) * 15;
        }
        const inp: TrackerInputs = {
          plan: plan2,
          log,
          timeSync: app.timeSync,
          startPoint: sp,
          nodes: app.nodes.map(remap),
          marks: app.marks.map(remap),
          options: v.options,
        };
        const t0 = Date.now();
        const res = runTracker(inp);
        const at = (which: "live" | "smoothed") => (ms: number) => {
          const p = res.at(ms, which);
          if (!p) return null;
          const [x, y] = fromTracker(p.x, p.y);
          return { x, y, floor: p.floor };
        };
        const from = app.recording.startMs, to = app.recording.stopMs;
        const live = score(truth, at("live"), from, to), after = score(truth, at("smoothed"), from, to);
        const media = truth.events.filter((e) => e.tag.startsWith("node:")).map((e) => {
          const p = at("smoothed")(e.ms)!;
          return Math.hypot(p.x - e.x, p.y - e.y);
        });
        // is the tracker honest? of the moments it calls "good", how many are more than 5 m out
        let good = 0, goodBad = 0, bad = 0, badCaught = 0;
        for (const q of truth.path) {
          if (q.ms < from || q.ms > to) continue;
          const e = res.at(q.ms, "live");
          if (!e) continue;
          const [x, y] = fromTracker(e.x, e.y);
          const err = Math.hypot(x - q.x, y - q.y);
          if (e.confidence === "good") { good++; if (err > 5) goodBad++; }
          if (err > 8) { bad++; if (e.confidence !== "good") badCaught++; }
        }
        rows.push({
          goodPct: +((100 * good) / truth.path.length).toFixed(0),
          falseGoodPct: good ? +((100 * goodBad) / good).toFixed(1) : 0,
          badCaughtPct: bad ? +((100 * badCaught) / bad).toFixed(0) : null,
          walk: d,
          plan: v.name,
          liveMean: +live.mean.toFixed(2),
          liveP90: +live.p90.toFixed(2),
          afterMean: +after.mean.toFixed(2),
          afterP90: +after.p90.toFixed(2),
          floorPct: +(after.floor * 100).toFixed(1),
          mediaMax: +Math.max(0, ...media).toFixed(2),
          scale: +(res.scaleEstimate * k).toFixed(3),
          mismatch: +res.planMismatch.toFixed(2),
          ms: Date.now() - t0,
        });
      }
    }
    writeFileSync(join(root as string, "stress.json"), JSON.stringify(rows, null, 1));
    expect(rows.length).toBeGreaterThan(0);
  }, 600000);
});

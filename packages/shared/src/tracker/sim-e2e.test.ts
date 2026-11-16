// End-to-end check against the WT-1 simulator (hardware/tracker/sim). Runs only when WT_SIM_DIR
// points at a simulator output folder (walk.bin -> firmware -> ble.bin, plus app.json, plan.json, truth.json).
// It decodes the Bluetooth bytes the firmware sent, runs the tracker and scores it against the true path.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FragmentJoiner, addNotification, emptyLog, finishLog } from "./protocol";
import { runTracker, type TrackerOptions } from "./tracker";
import type { TrackerPlan } from "./plan";

const dir = process.env.WT_SIM_DIR;
type Truth = { path: { ms: number; x: number; y: number; z: number; floor: number }[]; events: { ms: number; tag: string; x: number; y: number; floor: number }[] };

function loadLog(file: string) {
  const buf = readFileSync(file);
  const log = emptyLog();
  const joiner = new FragmentJoiner();
  const chars = ["data", "control", "status"] as const;
  let o = 0;
  let packets = 0;
  while (o + 11 <= buf.length) {
    const ch = buf[o + 8];
    const len = buf.readUInt16LE(o + 9);
    addNotification(log, joiner, chars[ch], new Uint8Array(buf.buffer, buf.byteOffset + o + 11, len));
    o += 11 + len;
    packets++;
  }
  return { log: finishLog(log), packets };
}

function score(truth: Truth, at: (ms: number) => { x: number; y: number; floor: number } | null, fromMs: number, toMs: number) {
  const errs: number[] = [];
  let floorOk = 0;
  let n = 0;
  for (const p of truth.path) {
    if (p.ms < fromMs || p.ms > toMs) continue;
    const e = at(p.ms);
    if (!e) continue;
    n++;
    if (e.floor === p.floor) floorOk++;
    errs.push(Math.hypot(e.x - p.x, e.y - p.y));
  }
  errs.sort((a, b) => a - b);
  const q = (f: number) => errs[Math.min(errs.length - 1, Math.floor(f * errs.length))];
  return { meanM: errs.reduce((a, b) => a + b, 0) / errs.length, medianM: q(0.5), p90M: q(0.9), maxM: errs[errs.length - 1], floorRight: floorOk / n };
}

describe.skipIf(!dir)("WT-1 simulator end to end", () => {
  it("tracks the simulated walk", () => {
    const d = dir as string;
    const { log, packets } = loadLog(join(d, "ble.bin"));
    const app = JSON.parse(readFileSync(join(d, "app.json"), "utf8"));
    const plan = JSON.parse(readFileSync(join(d, "plan.json"), "utf8")) as TrackerPlan;
    const truth = JSON.parse(readFileSync(join(d, "truth.json"), "utf8")) as Truth;
    const base = { plan, log, timeSync: app.timeSync, startPoint: app.startPoint, nodes: app.nodes, marks: app.marks };
    const from = app.recording.startMs, to = app.recording.stopMs;
    const variants: Record<string, Partial<TrackerOptions> & { noMarks?: boolean }> = {
      full: {},
      noNodes: { useNodes: false },
      noMarks: { noMarks: true },
      noWallsNoNodes: { useWalls: false, useNodes: false },
    };
    const results: Record<string, unknown> = {};
    let full: ReturnType<typeof runTracker> | null = null;
    for (const [name, v] of Object.entries(variants)) {
      const { noMarks, ...opts } = v;
      const r = runTracker({ ...base, marks: noMarks ? [] : base.marks, options: opts });
      if (name === "full") full = r;
      results[name] = {
        live: score(truth, (ms) => r.at(ms, "live"), from, to),
        smoothed: score(truth, (ms) => r.at(ms, "smoothed"), from, to),
      };
    }
    const r = full!;
    // where each Node / media item was captured: tracker vs truth
    const nodeTimes = truth.events.filter((e) => e.tag.startsWith("node"));
    const media = nodeTimes.map((e) => {
      const p = r.at(e.ms, "smoothed")!;
      return { tag: e.tag, errorM: Math.hypot(p.x - e.x, p.y - e.y), floorRight: p.floor === e.floor };
    });
    const clockErrMs = (() => {
      // truth: app ms at a device time = epoch + (dev/(1+drift)/1e6 - boot) * 1000
      const t = JSON.parse(readFileSync(join(d, "truth.json"), "utf8"));
      const dev = log.imu[Math.floor(log.imu.length / 2)].t;
      const trueMs = t.appEpochMs + (dev / (1 + t.drift) / 1e6 - t.boot_s) * 1000;
      return r.clock.offsetMs + (dev - r.clock.refUs) * r.clock.msPerUs - trueMs;
    })();
    const report = {
      packets,
      samples: { imu: log.imu.length, mag: log.mag.length, baro: log.baro.length, radioScans: log.radio.length, audioBlocks: log.audio.length, events: log.events.map((e) => e.code) },
      droppedFragments: log.droppedFragments,
      clockErrorMs: clockErrMs,
      steps: r.steps,
      floorChanges: r.floorChanges.map((c) => ({ from: c.from, to: c.to, kind: c.kind })),
      usedNodes: r.usedNodes,
      ignoredNodes: r.ignoredNodes,
      marksApplied: r.marksApplied,
      results,
      media,
    };
    writeFileSync(join(d, "report.json"), JSON.stringify(report, null, 2));
    writeFileSync(
      join(d, "replay.json"),
      JSON.stringify({
        plan,
        truth: truth.path.filter((_, i) => i % 5 === 0),
        events: truth.events,
        live: r.live.map((p) => ({ ms: Math.round(p.ms), x: +p.x.toFixed(2), y: +p.y.toFixed(2), floor: p.floor, s: +p.spreadM.toFixed(2), c: p.confidence[0] })),
        smoothed: r.smoothed.map((p) => ({ ms: Math.round(p.ms), x: +p.x.toFixed(2), y: +p.y.toFixed(2), floor: p.floor })),
        nodes: app.nodes,
        marks: app.marks,
        startPoint: app.startPoint,
        floorChanges: report.floorChanges,
        ignoredNodes: r.ignoredNodes,
        recording: app.recording,
        linkDrops: app.linkDrops,
        statuses: log.statuses.map((s) => ({ t: s.t, pct: s.batteryPct, state: s.state, backlog: s.backlogBytes })),
      }),
    );
    console.log(JSON.stringify({ ...report, results }, null, 1));
    expect(log.droppedFragments).toBe(0);
    expect(Math.abs(clockErrMs)).toBeLessThan(20);
    expect(r.floorChanges.map((c) => c.kind)).toEqual(["stairs", "elevator"]);
    expect(r.ignoredNodes.some((n) => n.reason === "other-floor")).toBe(true);
  });
});

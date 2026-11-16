"use client";

// Replays a simulated walk recorded through the WT-1 firmware simulator: the true path, the
// path Walkthru would show live, and the path after the walk, on the Pages of a test building.
import { useEffect, useMemo, useState } from "react";
import fixture from "./replay-fixture.json";

type P = { ms: number; x: number; y: number; floor: number; s?: number; c?: "g" | "f" | "p" };
const SURE = { g: "Sure of the spot", f: "Rough area only", p: "Not sure where you are" } as const;
const SURE_COLOUR = { g: "#2563eb", f: "#d97706", p: "#dc2626" } as const;
type Fixture = {
  plan: { pxPerM: number; pageW: number; pageH: number; originPx: [number, number] };
  truth: P[];
  live: P[];
  smoothed: P[];
  nodes: { id: string; label: string; pageId: string; xPct: number; yPct: number; capturedAtMs: number }[];
  marks: { pageId: string; xPct: number; yPct: number; tapMs: number }[];
  ignoredNodes: { id: string; reason: string }[];
  recording: { startMs: number; stopMs: number };
  linkDrops: { fromMs: number; toMs: number }[];
  floorSvgs: string[];
  report: {
    results: Record<string, { live: { meanM: number; p90M: number; floorRight: number }; smoothed: { meanM: number; p90M: number; floorRight: number } }>;
    media: { tag: string; errorM: number }[];
    clockErrorMs: number;
    steps: number;
  };
};
const F = fixture as unknown as Fixture;
const PAGES = ["floor-1", "floor-2"];

function at(arr: P[], ms: number): P {
  if (ms <= arr[0].ms) return arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i].ms >= ms) {
      const a = arr[i - 1], b = arr[i];
      if (a.floor !== b.floor) return a;
      const f = (ms - a.ms) / (b.ms - a.ms || 1);
      return { ...a, ms, x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) };
    }
  }
  return arr[arr.length - 1];
}
const px = (x: number) => F.plan.originPx[0] + x * F.plan.pxPerM;
const py = (y: number) => F.plan.originPx[1] + y * F.plan.pxPerM;
function pathD(arr: P[], floor: number, untilMs: number) {
  let d = "";
  let pen = false;
  for (const p of arr) {
    if (p.ms > untilMs) break;
    if (p.floor !== floor) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`;
    pen = true;
  }
  return d;
}

export function ReplayView() {
  const start = F.recording.startMs;
  const end = F.recording.stopMs;
  const [ms, setMs] = useState(end);
  const [playing, setPlaying] = useState(false);
  const [showTruth, setShowTruth] = useState(true);
  const [which, setWhich] = useState<"live" | "smoothed">("smoothed");
  const [pinnedFloor, setPinnedFloor] = useState<number | null>(null);
  const track = which === "live" ? F.live : F.smoothed;
  const dot = at(track, ms);
  const truthNow = at(F.truth, ms);
  // the grade comes from the live path: it is what the tracker itself believed at that moment
  const sure = at(F.live, ms).c ?? "g";
  const floor = pinnedFloor ?? dot.floor;
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setMs((m) => (m + 800 > end ? (setPlaying(false), end) : m + 800)), 100);
    return () => clearInterval(id);
  }, [playing, end]);
  const bg = useMemo(() => F.floorSvgs.map((s) => `data:image/svg+xml;utf8,${encodeURIComponent(s)}`), []);
  const ignored = new Set(F.ignoredNodes.map((n) => n.id));
  const err = Math.hypot(dot.x - truthNow.x, dot.y - truthNow.y);
  const res = F.report.results.full[which];
  const inDrop = F.linkDrops.some((d) => ms >= d.fromMs && ms <= d.toMs);
  return (
    <section className="rounded-xl border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-semibold">Replay a simulated walk</h2>
        {[0, 1].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setPinnedFloor(pinnedFloor === f ? null : f)}
            className={`rounded-md px-2.5 py-1 text-sm ${floor === f ? "bg-[var(--accent)] text-white" : "bg-[var(--bg-elev-2)]"}`}
          >
            Floor {f + 1}
            {pinnedFloor === null && dot.floor === f ? " (you)" : ""}
          </button>
        ))}
        <select
          aria-label="Which path"
          value={which}
          onChange={(e) => setWhich(e.target.value as "live" | "smoothed")}
          className="rounded-md bg-[var(--bg-elev-2)] px-2 py-1 text-sm"
        >
          <option value="smoothed">Path after the walk</option>
          <option value="live">Path shown live</option>
        </select>
        <label className="flex items-center gap-1 text-sm text-[var(--text-muted)]">
          <input type="checkbox" checked={showTruth} onChange={(e) => setShowTruth(e.target.checked)} /> True path
        </label>
      </div>
      <div className="relative mt-3 w-full overflow-hidden rounded-lg bg-white" style={{ aspectRatio: `${F.plan.pageW} / ${F.plan.pageH}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bg[floor]} alt={`Floor ${floor + 1} plan`} className="absolute inset-0 h-full w-full" />
        <svg viewBox={`0 0 ${F.plan.pageW} ${F.plan.pageH}`} className="absolute inset-0 h-full w-full" data-testid="replay-overlay">
          {showTruth ? <path d={pathD(F.truth, floor, ms)} fill="none" stroke="#16a34a" strokeWidth={5} strokeDasharray="10 10" opacity={0.8} /> : null}
          <path d={pathD(track, floor, ms)} fill="none" stroke={which === "live" ? "#2563eb" : "#e07a5e"} strokeWidth={5} strokeLinejoin="round" />
          {F.nodes
            .filter((n) => n.pageId === PAGES[floor] && n.capturedAtMs <= ms)
            .map((n) => (
              <g key={n.id} transform={`translate(${n.xPct * F.plan.pageW} ${n.yPct * F.plan.pageH})`}>
                <rect x={-11} y={-11} width={22} height={22} rx={5} fill={ignored.has(n.id) ? "#94a3b8" : "#7c3aed"} stroke="white" strokeWidth={3} />
                {/* White halo keeps labels readable over room numbers and walls. */}
                <text x={18} y={7} fontSize={18} fill="#1e293b" stroke="white" strokeWidth={5} paintOrder="stroke" strokeLinejoin="round">
                  {n.label}
                  {ignored.has(n.id) ? (
                    <tspan x={18} dy={22} fontSize={15} fill="#64748b">
                      dropped from another Floor, not used for position
                    </tspan>
                  ) : null}
                </text>
              </g>
            ))}
          {F.marks
            .filter((m) => m.pageId === PAGES[floor] && m.tapMs <= ms)
            .map((m, i) => (
              <circle key={i} cx={m.xPct * F.plan.pageW} cy={m.yPct * F.plan.pageH} r={14} fill="none" stroke="#f59e0b" strokeWidth={5} />
            ))}
          {dot.floor === floor ? (
            <g>
              <circle cx={px(dot.x)} cy={py(dot.y)} r={Math.max(14, (dot.s ?? 0.8) * F.plan.pxPerM)} fill={SURE_COLOUR[sure]} opacity={0.15} />
              <circle cx={px(dot.x)} cy={py(dot.y)} r={12} fill={SURE_COLOUR[sure]} stroke="white" strokeWidth={4} />
            </g>
          ) : null}
        </svg>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={() => (ms >= end ? (setMs(start), setPlaying(true)) : setPlaying(!playing))} className="rounded-md bg-[var(--accent)] px-3 py-1 text-sm text-white">
          {playing ? "Pause" : "Play"}
        </button>
        <input aria-label="Time" type="range" min={start} max={end} value={ms} onChange={(e) => setMs(Number(e.target.value))} className="flex-1" />
        <span className="w-14 text-right font-mono text-sm">{Math.round((ms - start) / 1000)} s</span>
      </div>
      <p className="mt-2 text-sm text-[var(--text-muted)]" data-testid="replay-status">
        <span data-testid="replay-sure" style={{ color: SURE_COLOUR[sure] }}>{SURE[sure]}</span> · Off by {err.toFixed(1)} m now{inDrop ? " · Bluetooth dropped: the tracker is saving to its memory" : ""}. Whole walk: {res.meanM.toFixed(1)} m on average, 9 in 10 points within{" "}
        {res.p90M.toFixed(1)} m, right Floor {(res.floorRight * 100).toFixed(0)}% of the time.
      </p>
      <p className="mt-1 text-xs text-[var(--text-muted)]">
        Simulated walk through the real firmware logic: {F.report.steps} steps, stairs up, elevator down, a 45 s Bluetooth drop, a Node dropped on Floor 1 while
        standing on Floor 2 (ignored for position). Clock lined up within {Math.abs(F.report.clockErrorMs).toFixed(0)} ms.
      </p>
    </section>
  );
}

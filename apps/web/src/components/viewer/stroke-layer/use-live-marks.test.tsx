// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";

type Note = { table: string; op: string; rows: Array<{ id: string; version: number }> };
type Heard = { onNote: (note: Note) => void; onJoined: () => void };
const live = vi.hoisted(() => ({
  heard: null as unknown,
  asked: [] as string[],
  answers: [] as unknown[][],
  whileReading: null as (() => void) | null,
  waitingChange: "",
  waitingMark: "",
}));
vi.mock("@/lib/row-notes", () => ({
  listenToRowNotes: (_client: unknown, spec: unknown) => {
    live.heard = spec;
    return () => { live.heard = null; };
  },
}));
vi.mock("./stroke-outbox", () => ({
  hasPendingMarkChangeFor: (_walk: string, id: string) => id === live.waitingChange,
  isMarkNotSettled: (_walk: string, id: string) => id === live.waitingMark,
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    channel: () => ({}),
    from: (table: string) => {
      const asked = [table];
      const query: Record<string, unknown> = {
        then: (done: (value: unknown) => void) => {
          live.asked.push(asked.join(" "));
          live.whileReading?.();
          live.whileReading = null;
          done({ data: live.answers.shift() ?? [], error: null });
        },
      };
      for (const step of ["select", "eq", "in", "gt", "is", "order", "range"]) {
        query[step] = (column: string, value?: unknown) => {
          if (step === "in") asked.push(`in ${column} ${String(value)}`);
          if (step === "gt") asked.push(`gt ${column}`, String(value));
          return query;
        };
      }
      return query;
    },
  }),
}));

import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
import { useLiveMarks } from "./use-live-marks";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";

const points = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.2 }];
const row = (id: string, version = 1, over: Record<string, unknown> = {}) => ({
  id, walkthrough_id: "w1", floor_id: "f1", page_index: 0, kind: "pen",
  stroke: { points, color: `v${version}`, opacity: 1, widthPx: 2 },
  version, updated_at: `2026-12-28T21:00:0${version}Z`, created_at: null, owner_id: "them", deleted_at: null, ...over,
});
const note = (...rows: Array<[string, number]>): Note =>
  ({ table: "annotations", op: "UPDATE", rows: rows.map(([id, version]) => ({ id, version })) });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(live, { heard: null, asked: [], answers: [], whileReading: null, waitingChange: "", waitingMark: "" });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ annotations: [] }) })));
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const empty = {};
async function open(enabled = true) {
  const own = new Set<string>();
  const again = { current: (_ids: readonly string[]) => {} };
  const view = renderHook(() => {
    const state = useStrokeAnnotationState(empty, { walkthroughId: "w1", lazyLoad: true });
    const gate = useAnnotationMutationGate();
    again.current = useLiveMarks({
      walkthroughId: "w1", gate, enabled, onRead: state.takeLiveMarks,
      isShown: (id, revision) => own.has(`${id}:${revision}`) || (state.shownRevision(id) ?? 0) >= revision,
    });
    return { ...state, gate };
  });
  act(() => view.result.current.loadPageAnnotations({ floorId: "f1", pageIndex: 0, pageKey: "f1:0" }));
  await wait(0);
  const shown = () => (view.result.current.effectiveByPage["f1:0"] ?? []).map((m: AnnotationRecord) => `${m.id}:${m.stroke.color}`);
  return { ...view, own, shown, again, hear: (message: Note) => act(() => (live.heard as Heard).onNote(message)) };
}

it("shows a mark someone else draws, changes, deletes and brings back", async () => {
  const { shown, hear } = await open();
  live.answers = [[row("a")]];
  hear(note(["a", 1]));
  await wait(100);
  expect(live.asked).toEqual(["annotations in id a"]);
  expect(shown()).toEqual(["a:v1"]);
  live.answers = [[row("a", 2)], [row("a", 3, { deleted_at: "2026-12-28T21:01:00Z" })], [row("a", 4)]];
  hear(note(["a", 2]));
  await wait(100);
  expect(shown()).toEqual(["a:v2"]);
  hear(note(["a", 3]));
  await wait(100);
  expect(shown()).toEqual([]);
  hear(note(["a", 4]));
  await wait(100);
  expect(shown()).toEqual(["a:v4"]);
});

it("reads nothing for its own saves, and leaves a page that isn't read yet", async () => {
  const { shown, hear, own, result } = await open();
  own.add("mine:3");
  hear(note(["mine", 3]));
  await wait(100);
  expect(live.asked).toEqual([]);
  live.answers = [[row("far", 1, { page_index: 7 })]];
  hear(note(["far", 1]));
  await wait(100);
  expect(result.current.effectiveByPage["f1:7"]).toBeUndefined();
  expect(shown()).toEqual([]);
});

it("waits for this person's own save, and reads again when one ran meanwhile", async () => {
  const { shown, hear, result } = await open();
  live.answers = [[row("a")]];
  hear(note(["a", 1]));
  await wait(100);
  act(() => { result.current.gate.tryAcquire(); });
  hear(note(["a", 2]));
  await wait(2_000);
  expect(live.asked).toHaveLength(1);
  live.answers = [[row("a", 2)], [row("a", 3)]];
  live.whileReading = () => { result.current.gate.tryAcquire(); result.current.gate.release(); };
  act(() => result.current.gate.release());
  await wait(300);
  expect(shown()).toEqual(["a:v1"]);
  await wait(300);
  expect(shown()).toEqual(["a:v3"]);
});

it("keeps what this person did with no connection, and what a slow save left behind", async () => {
  const { shown, hear } = await open();
  live.waitingChange = "a";
  live.waitingMark = "b";
  live.answers = [[row("a", 2), row("b"), row("c")]];
  hear(note(["a", 2], ["b", 1], ["c", 1]));
  await wait(100);
  expect(shown()).toEqual(["c:v1"]);
});

it("puts a newer mark over this screen's own older change, never an older one", async () => {
  const { shown, hear, result } = await open();
  live.answers = [[row("a", 2)]];
  hear(note(["a", 2]));
  await wait(100);
  act(() => result.current.setAnnotationPatch("a", { stroke: row("a", 3).stroke as never, revision: 3, updated_at: "2026-12-28T21:00:03Z" }));
  await act(() => result.current.takeLiveMarks([{ id: "a", record: { ...result.current.effectiveByPage["f1:0"][0], stroke: row("a", 2).stroke as never, revision: 2 } }]));
  expect(shown()).toEqual(["a:v3"]);
  live.answers = [[row("a", 4)]];
  hear(note(["a", 4]));
  await wait(100);
  expect(shown()).toEqual(["a:v4"]);
});

it("stays quiet with no account", async () => {
  await open(false);
  expect(live.heard).toBeNull();
});

it("shows what is saved for a mark whose offline change was refused, at the same revision too", async () => {
  const { shown, hear, result, again } = await open();
  live.answers = [[row("a"), row("b")]];
  hear(note(["a", 1], ["b", 1]));
  await wait(100);
  // Kept offline here as revision 2: one changed, one deleted. Someone else's revision 2 is saved.
  act(() => {
    const mine = { ...result.current.effectiveByPage["f1:0"][0].stroke, color: "mine" };
    result.current.setAnnotationPatch("a", { stroke: mine as never, revision: 2, updated_at: "2026-12-28T21:00:02Z" });
    result.current.markAnnotationDeleted("b");
  });
  expect(shown()).toEqual(["a:mine"]);
  live.answers = [[row("a", 2), row("b", 2)]];
  act(() => again.current(["a", "b"]));
  await wait(100);
  expect(shown()).toEqual(["a:v2", "b:v2"]);
});

it("still looks for marks saved before the one it read again on its own", async () => {
  vi.setSystemTime("2026-12-28T20:59:00Z");
  const { shown, hear, again } = await open();
  live.answers = [[row("a", 2)]];
  hear(note(["a", 2]));
  await wait(100);
  // Back online: its refused change is read before it can hear again.
  live.answers = [[row("a", 6)]];
  act(() => again.current(["a"]));
  await wait(100);
  live.answers = [[row("missed", 4), row("a", 6)]];
  act(() => (live.heard as Heard).onJoined());
  await wait(100);
  expect(live.asked.at(-1)).toBe("annotations gt updated_at 2026-12-28T21:00:02Z");
  expect(shown()).toEqual(["a:v6", "missed:v4"]);
});

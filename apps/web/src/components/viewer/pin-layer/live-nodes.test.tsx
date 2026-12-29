// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NodeRecord } from "@/lib/walkthroughs";

type Heard = { onNote: (note: { table: string; op: string; rows: Array<{ id: string }> }) => void; onJoined: () => void };
const live = vi.hoisted(() => ({
  heard: null as unknown,
  stops: 0,
  asked: [] as string[],
  answer: [] as unknown[],
  fail: 0,
  placing: [] as Array<{ clientId: string }>,
}));
vi.mock("@/lib/row-notes", () => ({
  listenToRowNotes: (_client: unknown, spec: unknown) => {
    live.heard = spec;
    return () => { live.stops += 1; };
  },
}));
vi.mock("./node-outbox", () => ({ clientIdsNotSettled: () => new Set(live.placing.map(({ clientId }) => clientId)) }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    channel: () => ({}),
    from: () => {
      const asked: string[] = [];
      const query: Record<string, unknown> = {
        then: (done: (value: unknown) => void) => {
          live.asked.push(asked.join(" "));
          if (live.fail > 0) { live.fail -= 1; done({ data: null, error: new Error("offline") }); return; }
          done({ data: live.answer, error: null });
        },
      };
      for (const step of ["select", "eq", "in", "gt", "is", "order", "limit", "range"]) {
        query[step] = (column: string, value?: unknown) => {
          if (["in", "gt", "is"].includes(step)) asked.push(`${step} ${column} ${String(value)}`);
          return query;
        };
      }
      return query;
    },
  }),
}));

import { applyLiveNodes, liveNodeFromRow, withLiveNodes, type LiveNodeRow } from "./live-nodes";
import { mergeEffectiveNodes } from "./pin-layer-model";
import { INITIAL_PIN_STATE, pinReducer, type PinLayerState } from "./pin-state";
import { useLiveNodes } from "./use-live-nodes";

const row = (id: string, over: Partial<LiveNodeRow> = {}): LiveNodeRow => ({
  id, floor_id: "f1", node_type_id: null, title: id, page_index: 0, x_pct: "0.25000", y_pct: "0.50000",
  updated_at: "2026-12-24T06:00:10.123456+00:00", deleted_at: null, client_id: null, created_during_recording_id: null,
  suite_device_id: null, building: null, wing: null, floor_label: null, location: null, ...over,
});
const opened: NodeRecord[] = [
  { id: "a", floor_id: "f1", title: "A", pageIndex: 0, xPct: 0.1, yPct: 0.1, updated_at: "2026-12-24T06:00:00Z", createdDuringRecordingStartedAt: "start" },
];
const shown = (state: PinLayerState) =>
  mergeEffectiveNodes({ ...state, nodes: withLiveNodes(opened, state.liveNodes) }).map((n) => `${n.id}:${n.title}`);
const read = (state: PinLayerState, ...rows: LiveNodeRow[]) =>
  pinReducer(state, { type: "NODES_READ_LIVE", nodes: rows.map(liveNodeFromRow) });

it("shows a Node someone else placed, renamed or deleted", () => {
  let state = read(INITIAL_PIN_STATE, row("b"), row("a", { title: "Lobby camera" }));
  expect(shown(state)).toEqual(["a:Lobby camera", "b:b"]);
  expect(withLiveNodes(opened, state.liveNodes)[0]).toMatchObject({ xPct: 0.25, createdDuringRecordingStartedAt: "start" });
  state = { ...state, openPopupIds: new Set(["b"]), selectedPinId: "b", sidebarPinId: "b" };
  state = read(state, row("b", { deleted_at: "2026-12-24T06:01:00Z", updated_at: "2026-12-24T06:01:00Z" }));
  expect(shown(state)).toEqual(["a:Lobby camera"]);
  expect([state.openPopupIds.size, state.selectedPinId, state.sidebarPinId]).toEqual([0, null, null]);
  expect(shown(pinReducer(state, { type: "NODE_RESTORED", nodeId: "b" }))).toContain("b:b");
});

it("keeps this person's own change until the database has it, then lets the next one show", () => {
  let state = pinReducer(INITIAL_PIN_STATE, { type: "NODE_POSITION_OPTIMISTIC", pinId: "a", xPct: 0.7, yPct: 0.8 });
  state = pinReducer(state, { type: "NODE_TITLE_OPTIMISTIC", pinId: "a", title: "Mine" });
  state = read(state, row("a", { title: "A" }));
  expect(state.optimisticPositions.get("a")).toEqual({ xPct: 0.7, yPct: 0.8 });
  expect(shown(state)).toEqual(["a:Mine"]);
  state = read(state, row("a", { title: "Mine", x_pct: "0.70000", y_pct: "0.80000", updated_at: "2026-12-24T06:00:20Z" }));
  expect([state.optimisticPositions.size, state.optimisticTitles.size]).toEqual([0, 0]);
  state = read(state, row("a", { title: "Theirs", updated_at: "2026-12-24T06:00:30Z" }));
  expect(shown(state)).toEqual(["a:Theirs"]);
  // An answer that was on its way longer changes nothing.
  expect(applyLiveNodes(state, [liveNodeFromRow(row("a", { title: "Old" }))])).toBe(state);
});

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(live, { heard: null, stops: 0, asked: [], answer: [], fail: 0, placing: [] });
});
afterEach(() => vi.useRealTimers());

const mount = (enabled = true) => {
  const dispatch = vi.fn();
  const view = renderHook(() => useLiveNodes({ walkthroughId: "w1", nodes: opened, dispatch, enabled }));
  return { dispatch, heard: () => live.heard as Heard, ...view };
};
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("reads what changed since the walk was opened, then only the rows it hears about, once for notes that come together", async () => {
  const { dispatch, heard, unmount } = mount();
  heard().onJoined();
  await wait(100);
  expect(live.asked).toEqual(["gt updated_at 2026-12-24T06:00:00Z"]);
  live.answer = [row("b"), row("c")];
  heard().onNote({ table: "nodes", op: "INSERT", rows: [{ id: "b" }] });
  heard().onNote({ table: "nodes", op: "UPDATE", rows: [{ id: "b" }, { id: "c" }] });
  await wait(100);
  expect(live.asked.slice(1)).toEqual(["in id b,c"]);
  expect(dispatch).toHaveBeenCalledOnce();
  heard().onJoined();
  await wait(100);
  expect(live.asked[2]).toBe("gt updated_at 2026-12-24T06:00:10.123456+00:00");
  unmount();
  expect(live.stops).toBe(1);
});

it("tries a failed read again, and stays quiet with no account", async () => {
  const { dispatch, heard } = mount();
  live.fail = 1;
  live.answer = [row("b")];
  heard().onNote({ table: "nodes", op: "INSERT", rows: [{ id: "b" }] });
  await wait(100);
  expect(dispatch).not.toHaveBeenCalled();
  await wait(1_600);
  expect(dispatch).toHaveBeenCalledOnce();
  live.heard = null;
  mount(false);
  expect(live.heard).toBeNull();
});

it("doesn't draw a Node twice while this page is still placing it", async () => {
  const { dispatch, heard } = mount();
  live.placing = [{ clientId: "k1" }];
  live.answer = [row("b", { client_id: "k1" })];
  heard().onNote({ table: "nodes", op: "INSERT", rows: [{ id: "b" }] });
  await wait(100);
  expect(dispatch).not.toHaveBeenCalled();
  live.placing = [];
  await wait(1_600);
  expect(dispatch).toHaveBeenCalledOnce();
});

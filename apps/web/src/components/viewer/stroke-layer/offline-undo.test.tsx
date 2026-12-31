// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useRef, type PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import {
  historyCommandForCreate,
  historyCommandForSavedMutation,
  syncHistoryCommandRevisions,
  withoutMarks,
  type AnnotationHistoryMutationCommand,
} from "./annotation-history-mutation";
import { listPendingMarkChanges, listPendingMarks } from "./stroke-outbox";
import { useAnnotationHistoryActions, type OfflineReplay } from "./use-annotation-history-actions";
import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
import { useStrokeAnnotationActions } from "./use-stroke-annotation-actions";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";
import { useUndoStack } from "./use-undo-stack";

type Operation = { type: "update" | "delete" | "restore"; annotationId: string; expectedRevision: number; stroke?: AnnotationStroke };
/** The server: one row per mark, and a change must name the revision it saw. */
const server = vi.hoisted(() => ({
  online: false,
  /** The next new mark is saved, but its answer never comes back. */
  loseAnswer: false,
  /** The connection goes away again after this many changes are answered. */
  changesLeft: Infinity,
  rows: new Map<string, { revision: number; stroke: unknown; deleted: boolean }>(),
}));

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: async (input: { annotationId: string; stroke: unknown }) => {
    if (!server.online) throw new TypeError("Failed to fetch");
    // The server takes a new mark once, however often it arrives.
    if (!server.rows.has(input.annotationId)) {
      server.rows.set(input.annotationId, { revision: 1, stroke: input.stroke, deleted: false });
    }
    if (server.loseAnswer) {
      server.loseAnswer = false;
      throw new TypeError("Failed to fetch");
    }
    return {
      ok: true,
      annotation: { ...input, id: input.annotationId, revision: 1, updatedAt: "2026-12-29T00:00:01.000Z" },
    };
  },
  mutateSavedAnnotationsAction: async ({ mutationId, operations }: { mutationId: string; operations: Operation[] }) => {
    if (!server.online || server.changesLeft-- <= 0) throw new TypeError("Failed to fetch");
    // All of a change goes in, or none of it.
    if (operations.some(({ annotationId, expectedRevision }) => server.rows.get(annotationId)!.revision !== expectedRevision)) {
      return { ok: false, reason: "Annotation changed. Refresh and try again." };
    }
    const annotations = [];
    for (const { type, annotationId, stroke } of operations) {
      const row = server.rows.get(annotationId)!;
      row.revision += 1;
      row.deleted = type === "delete";
      if (stroke) row.stroke = stroke;
      annotations.push({
        id: annotationId, revision: row.revision, updatedAt: "2026-12-29T00:00:02.000Z",
        deletedAt: row.deleted ? "2026-12-29T00:00:02.000Z" : null, stroke: row.deleted ? undefined : row.stroke,
      });
    }
    return { ok: true, mutationId, annotations };
  },
}));

/** The line to the other tabs of this browser. */
const otherTab = vi.hoisted(() => {
  const line = { told: [] as Array<Record<string, unknown>>, say: (_message: unknown) => {} };
  vi.stubGlobal("BroadcastChannel", class {
    constructor() { line.say = (data) => this.onmessage?.({ data }); }
    onmessage: ((event: { data: unknown }) => void) | null = null;
    postMessage(message: Record<string, unknown>) { line.told.push(message); }
  });
  return line;
});

const walkthroughId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const changedElsewhere = vi.fn();

function setup() {
  return renderHook(() => {
    const state = useStrokeAnnotationState({}, { walkthroughId });
    const mutationGate = useAnnotationMutationGate();
    const noteOwn = useRef<ReturnType<typeof useStrokeAnnotationActions>["noteOwnRevisions"]>(() => {});
    const offline = useRef<OfflineReplay | null>(null);
    const undoStack = useUndoStack({
      walkthroughId,
      ownsActiveViewer: true,
      mutationGate,
      apply: useAnnotationHistoryActions({
        ...state,
        walkthroughId,
        offline,
        onChangedElsewhere: (ids) => changedElsewhere(ids),
        onReconcileRows: (rows) => {
          noteOwn.current(rows);
          reconcile.current(rows);
        },
      }),
    });
    const reconcile = useRef<(rows: Parameters<typeof syncHistoryCommandRevisions>[1]) => void>(() => {});
    reconcile.current = (rows) =>
      undoStack.reconcile((command) => syncHistoryCommandRevisions(command as AnnotationHistoryMutationCommand, rows));
    const actions = useStrokeAnnotationActions({
      ...state,
      walkthroughId,
      mutationGate,
      onCreateConfirmed: (mark, meta) => {
        const command = historyCommandForCreate(mark);
        if (command) undoStack.commit(command, { ignoreMutationGate: meta?.offline });
      },
      onSavedMutationConfirmed: (changes, rows, meta) => {
        const command = historyCommandForSavedMutation({ walkthroughId, changes, rows });
        reconcile.current(rows);
        if (command) undoStack.commit(command, { ignoreMutationGate: meta?.offline });
      },
      onOfflineRowsSaved: (rows) => reconcile.current(rows),
      onChangedElsewhere: (ids, meta) => {
        changedElsewhere(ids);
        if (meta?.offline) {
          undoStack.reconcile((command) => withoutMarks(command as AnnotationHistoryMutationCommand, new Set(ids)));
        }
      },
    });
    noteOwn.current = actions.noteOwnRevisions;
    offline.current = { onUnsentMark: actions.replayUnsentMark, sendKept: actions.sendKeptChanges };
    const marks = Object.values(state.effectiveByPage).flat();
    return { actions, marks, undoStack };
  }, {
    wrapper: ({ children }: PropsWithChildren) => (
      <ViewerActiveStateProvider value={{ isActive: true, walkthroughId }}>{children}</ViewerActiveStateProvider>
    ),
  });
}
type Page = ReturnType<typeof setup>["result"];

const draw = (page: Page, x: number) => act(() => page.current.actions.handleStrokeFinalized({
  pageKey: "ffffffff-ffff-4fff-8fff-ffffffffffff:0", floorId: "ffffffff-ffff-4fff-8fff-ffffffffffff", pageIndex: 0, kind: "pen", pointerId: 1,
  points: [{ xPct: x, yPct: 0.2 }, { xPct: x + 0.1, yPct: 0.3 }],
}));
const color = (page: Page, index: number, value: string) => act(() => {
  const mark = page.current.marks[index]!;
  return page.current.actions.handleStrokeUpdated(mark, { ...mark.stroke, color: value });
});
const undo = (page: Page) => act(() => page.current.undoStack.undo());
const redo = (page: Page) => act(() => page.current.undoStack.redo());
const goOnline = () => act(async () => { server.online = true; window.dispatchEvent(new Event("online")); });
const colors = (page: Page) => page.current.marks.map((mark) => mark.stroke.color);
const saved = () => [...server.rows.values()].filter((row) => !row.deleted).map((row) => (row.stroke as AnnotationStroke).color);
const nothingWaits = () => waitFor(() =>
  expect(listPendingMarks(walkthroughId).length + listPendingMarkChanges(walkthroughId).length).toBe(0));

beforeEach(() => {
  window.localStorage.clear();
  server.online = false;
  server.changesLeft = Infinity;
  server.rows.clear();
  changedElsewhere.mockClear();
  otherTab.told.length = 0;
});
afterEach(cleanup);

it("undoes and redoes a mark drawn and changed with no connection", async () => {
  const { result: page } = setup();
  await draw(page, 0.1);
  await color(page, 0, "#00ff00");
  expect(colors(page)).toEqual(["#00ff00"]);
  await undo(page);
  expect(colors(page)).not.toEqual(["#00ff00"]);
  await undo(page);
  expect(page.current.marks).toEqual([]);
  expect(listPendingMarks(walkthroughId)).toEqual([]);
  await redo(page);
  await redo(page);
  expect(colors(page)).toEqual(["#00ff00"]);
  await goOnline();
  await nothingWaits();
  expect(saved()).toEqual(["#00ff00"]);
});

it("undoes work done with no connection after it is sent", async () => {
  const { result: page } = setup();
  await draw(page, 0.1);
  await color(page, 0, "#00ff00");
  await goOnline();
  await nothingWaits();
  await undo(page);
  expect(saved()).toHaveLength(1);
  expect(saved()).not.toEqual(["#00ff00"]);
  await undo(page);
  expect(saved()).toEqual([]);
  await redo(page);
  expect(saved()).toHaveLength(1);
  expect(page.current.marks).toHaveLength(1);
});

it("brings back a mark taken off with no connection, once the connection is back", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const { result: page } = setup();
  await draw(page, 0.1);
  await undo(page);
  vi.restoreAllMocks();
  await goOnline();
  expect(server.rows.size).toBe(0);
  await redo(page);
  await nothingWaits();
  expect(saved()).toHaveLength(1);
});

it("takes a mark off the server when its first save landed but the answer was lost", async () => {
  server.online = true;
  server.loseAnswer = true;
  const { result: page } = setup();
  await draw(page, 0.1);
  expect(saved()).toHaveLength(1);
  await undo(page);
  expect(page.current.marks).toEqual([]);
  await goOnline();
  await nothingWaits();
  expect(saved()).toEqual([]);
  await redo(page);
  await nothingWaits();
  expect(saved()).toHaveLength(1);
  expect(page.current.marks).toHaveLength(1);
});

it.each([
  ["before the server heard of it again", false],
  ["after the server has let it go", true],
])("does not bring back an undone mark when a drag of it ends late, %s", async (_when, settled) => {
  server.online = true;
  server.loseAnswer = true;
  const { result: page } = setup();
  await draw(page, 0.1);
  const [held] = page.current.marks;
  if (!settled) server.online = false;
  await undo(page);
  if (settled) await nothingWaits();
  const dropped = { annotation: held!, stroke: { ...held!.stroke, color: "#0000ff" } };
  await act(() => page.current.actions.handleStrokeUpdated(dropped.annotation, dropped.stroke));
  expect(page.current.marks).toEqual([]);
  await act(() => page.current.actions.handlePartialErase([dropped]));
  expect(page.current.marks).toEqual([]);
  expect(page.current.actions.mutationError?.kept ?? true).toBe(true);
  await goOnline();
  await nothingWaits();
  expect(page.current.marks).toEqual([]);
  expect(saved()).toEqual([]);
});

it("keeps Undo of a saved mark on the device, and sends each step in order", async () => {
  server.online = true;
  const { result: page } = setup();
  await draw(page, 0.1);
  await color(page, 0, "#00ff00");
  server.online = false;
  await color(page, 0, "#0000ff");
  await undo(page);
  expect(colors(page)).toEqual(["#00ff00"]);
  await undo(page);
  await undo(page);
  expect(page.current.marks).toEqual([]);
  expect(saved()).toEqual(["#00ff00"]);
  await redo(page);
  await redo(page);
  await goOnline();
  await nothingWaits();
  expect(saved()).toEqual(["#00ff00"]);
  await redo(page);
  expect(saved()).toEqual(["#0000ff"]);
  expect(colors(page)).toEqual(["#0000ff"]);
});

it("undoes a mark while only the first of its two waiting changes has been answered", async () => {
  server.online = true;
  const { result: page } = setup();
  await draw(page, 0.1);
  const [drawn] = colors(page);
  server.online = false;
  await color(page, 0, "#0000ff");
  await undo(page);
  server.changesLeft = 1;
  await goOnline();
  await waitFor(() => expect(listPendingMarkChanges(walkthroughId)).toHaveLength(1));
  expect(saved()).toEqual(["#0000ff"]);
  expect(colors(page)).toEqual([drawn]);
  await undo(page);
  expect(page.current.marks).toEqual([]);
  server.changesLeft = Infinity;
  await goOnline();
  await nothingWaits();
  expect(saved()).toEqual([]);
});

it("leaves out a mark that an Undo took off while the change of both waited its turn", async () => {
  server.online = true;
  const { result: page } = setup();
  await draw(page, 0.1);
  await draw(page, 0.5);
  const [first] = colors(page);
  const both = page.current.marks.map((annotation) => ({ annotation, stroke: { ...annotation.stroke, color: "#0000ff" } }));
  await act(() => Promise.all([page.current.undoStack.undo(), page.current.actions.handlePartialErase(both)]));
  expect(saved()).toEqual(["#0000ff"]);
  expect(colors(page)).toEqual(["#0000ff"]);
  await undo(page);
  expect(saved()).toEqual([first]);
  expect(colors(page)).toEqual([first]);
});

it("takes off saved and unsent marks in one go, back in one step", async () => {
  server.online = true;
  const { result: page } = setup();
  await draw(page, 0.1);
  server.online = false;
  await draw(page, 0.5);
  expect(page.current.marks).toHaveLength(2);
  await act(() => page.current.actions.handleDeleteAnnotations(page.current.marks, null));
  expect(page.current.marks).toEqual([]);
  await undo(page);
  await undo(page);
  expect(page.current.marks).toHaveLength(2);
  await goOnline();
  await nothingWaits();
  expect(saved()).toHaveLength(2);
});

/** Someone else recolours a saved mark while this screen has no connection. */
const elsewhere = (id: string, value: string) => {
  const row = server.rows.get(id)!;
  server.rows.set(id, { ...row, revision: row.revision + 1, stroke: { ...(row.stroke as AnnotationStroke), color: value } });
};

it("never undoes someone else's change after its own offline change was refused", async () => {
  const page = setup().result;
  server.online = true;
  await draw(page, 0.1);
  await waitFor(() => expect(server.rows.size).toBe(1));
  const [id] = server.rows.keys();
  server.online = false;
  await color(page, 0, "#00aa00");
  expect(page.current.undoStack.canUndo).toBe(true);
  elsewhere(id!, "#0000bb");
  await goOnline();
  await nothingWaits();
  expect(changedElsewhere).toHaveBeenCalledWith([id]);
  // The refused change was to be revision 2, which is the other person's now.
  expect(page.current.undoStack.canUndo).toBe(false);
  await undo(page);
  expect(saved()).toEqual(["#0000bb"]);
});

it("lets an Undo that someone else's change has ended go, so the steps before it still work", async () => {
  const page = setup().result;
  server.online = true;
  await draw(page, 0.1);
  await waitFor(() => expect(server.rows.size).toBe(1));
  await draw(page, 0.4);
  await waitFor(() => expect(server.rows.size).toBe(2));
  await color(page, 1, "#00aa00");
  const last = [...server.rows.keys()][1]!;
  elsewhere(last, "#0000bb");
  await undo(page);
  expect(changedElsewhere).toHaveBeenCalledWith([last]);
  await undo(page);
  await undo(page);
  expect(saved()).toEqual(["#0000bb"]);
});

it("keeps an offline change of many marks for all but the one someone else changed", async () => {
  const page = setup().result;
  server.online = true;
  for (const x of [0.1, 0.2, 0.3, 0.4, 0.5]) await draw(page, x);
  await waitFor(() => expect(server.rows.size).toBe(5));
  server.online = false;
  await act(() => page.current.actions.handleDeleteAnnotations(page.current.marks, null));
  const third = [...server.rows.keys()][2]!;
  elsewhere(third, "#0000bb");
  await goOnline();
  await nothingWaits();
  expect(saved()).toEqual(["#0000bb"]);
  expect(changedElsewhere.mock.calls).toEqual([[[third]]]);
});

it("shows a mark as saved when another tab of this browser sent it, and can still undo it", async () => {
  const page = setup().result;
  await draw(page, 0.1);
  await color(page, 0, "#00aa00");
  const [mark] = listPendingMarks(walkthroughId);
  const id = mark!.input.annotationId;
  // The other tab sends it, and keeps its edit in line as a change of its own.
  server.rows.set(id, { revision: 1, stroke: mark!.input.stroke, deleted: false });
  const saved1 = { ...mark!.input, id, revision: 1, updatedAt: "2026-12-29T00:00:01.000Z" };
  const edit = {
    mutationId: "other-tab-edit",
    operations: [{ type: "update", annotationId: id, expectedRevision: 1, stroke: mark!.editedStroke }],
    patches: [{ annotationId: id, stroke: mark!.editedStroke, revision: 2 }],
  };
  window.localStorage.clear();
  act(() => otherTab.say({ walkthroughId, what: "mark-saved", mark, saved: saved1, edit }));
  expect(page.current.marks.map((shown) => [shown.id, shown.revision, shown.stroke.color])).toEqual([[id, 2, "#00aa00"]]);
  server.rows.set(id, { revision: 2, stroke: mark!.editedStroke, deleted: false });
  act(() => otherTab.say({ walkthroughId, what: "change-saved", change: edit,
    rows: [{ id, revision: 2, updatedAt: "2026-12-29T00:00:02.000Z", stroke: mark!.editedStroke }] }));
  expect(changedElsewhere).toHaveBeenCalledWith([id]);
  server.online = true;
  await undo(page);
  await undo(page);
  expect(page.current.marks).toEqual([]);
  expect(saved()).toEqual([]);
});

it("sends a mark another tab drew and changed, with its edit, and tells that tab", async () => {
  const drawn = setup();
  await draw(drawn.result, 0.1);
  await color(drawn.result, 0, "#00aa00");
  const mark = listPendingMarks(walkthroughId)[0]!;
  drawn.unmount();
  // The same work under another name: this page never made it.
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const row = { ...mark, tempId: `optimistic-${id}`, input: { ...mark.input, annotationId: id, mutationId: id },
    record: { ...mark.record, id: `optimistic-${id}` } };
  window.localStorage.clear();
  window.localStorage.setItem(`walkthru:pending-marks:${walkthroughId}#${row.tempId}`, JSON.stringify({ order: 1, row }));
  const page = setup().result;
  await goOnline();
  await nothingWaits();
  expect(saved()).toEqual(["#00aa00"]);
  expect(page.current.marks.map((shown) => [shown.id, shown.stroke.color])).toEqual([[id, "#00aa00"]]);
  expect(otherTab.told.map(({ what }) => what)).toEqual(["mark-saved", "change-saved"]);
  expect(otherTab.told[0]).toMatchObject({ edit: { patches: [{ annotationId: id, revision: 2 }] } });
});

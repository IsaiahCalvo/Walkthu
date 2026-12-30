// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import type { Dispatch, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteAnnotationAction } from "@/app/actions/annotation-actions";
import { deleteNodeAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { publishMarkups, resetMarkupsStore } from "../markups/markups-store";
import { INITIAL_PIN_STATE, pinReducer, type PinLayerAction } from "./pin-state";
import { usePinLayerSmartDelete } from "./use-pin-layer-smart-delete";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
}));

vi.mock("@/app/actions/annotation-actions", () => ({
  deleteAnnotationAction: vi.fn(),
}));

vi.mock("@/lib/walkthrough-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/walkthrough-events")>()),
  dispatchWalkthroughEvent: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  resetMarkupsStore();
});

describe("usePinLayerSmartDelete", () => {
  it("keeps a locked mark picked, and lets an unlocked one go", () => {
    for (const locked of [true, false]) {
      publishMarkups(
        "walk-1",
        { "p:0": [{ id: "mark-1", stroke: { locked } } as unknown as AnnotationRecord] },
        new Set(["mark-1"]),
      );
      const dispatch = vi.fn<Dispatch<PinLayerAction>>();
      render(
        <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
          <SmartDeleteHarness walkthroughId="walk-1" annotationId="mark-1" dispatch={dispatch} />
        </ViewerActiveStateProvider>,
      );
      fireEvent.keyDown(window, { key: "Delete" });
      expect(dispatch.mock.calls).toEqual(locked ? [] : [[{ type: "ANNOTATION_DELETED", annotationId: "mark-1" }]]);
      cleanup();
    }
  });

  it("does not give an unscoped or mismatched viewer delete ownership", () => {
    const unscopedDispatch = vi.fn<Dispatch<PinLayerAction>>();
    const mismatchedDispatch = vi.fn<Dispatch<PinLayerAction>>();
    render(
      <>
        <SmartDeleteHarness
          walkthroughId="walk-unscoped"
          annotationId="annotation-unscoped"
          dispatch={unscopedDispatch}
        />
        <ViewerActiveStateProvider
          value={{ walkthroughId: "walk-other", isActive: true }}
        >
          <SmartDeleteHarness
            walkthroughId="walk-mismatched"
            annotationId="annotation-mismatched"
            dispatch={mismatchedDispatch}
          />
        </ViewerActiveStateProvider>
      </>,
    );

    fireEvent.keyDown(window, { key: "Backspace" });

    expect(deleteAnnotationAction).not.toHaveBeenCalled();
    expect(unscopedDispatch).not.toHaveBeenCalled();
    expect(mismatchedDispatch).not.toHaveBeenCalled();
  });

  it("gives Backspace annotation deletion to only the active mounted viewer", () => {
    const dispatchA = vi.fn<Dispatch<PinLayerAction>>();
    const dispatchB = vi.fn<Dispatch<PinLayerAction>>();
    const { rerender } = render(
      <TwoSmartDeleteViewers
        activeWalkthroughId="walk-a"
        dispatchA={dispatchA}
        dispatchB={dispatchB}
      />,
    );

    fireEvent.keyDown(window, { key: "Backspace" });

    // The stroke layer saves the delete so it lands on the undo timeline.
    expect(deleteAnnotationAction).not.toHaveBeenCalled();
    expect(dispatchA).toHaveBeenCalledWith({
      type: "ANNOTATION_DELETED",
      annotationId: "annotation-a",
    });
    expect(dispatchB).not.toHaveBeenCalled();
    expect(dispatchWalkthroughEvent).toHaveBeenCalledWith(
      "walkthrough.annotations.delete.requested",
      expect.objectContaining({
        walkthroughId: "walk-a",
        annotationIds: ["annotation-a"],
        historyGroupId: expect.any(String),
      }),
    );

    vi.clearAllMocks();
    rerender(
      <TwoSmartDeleteViewers
        activeWalkthroughId="walk-b"
        dispatchA={dispatchA}
        dispatchB={dispatchB}
      />,
    );
    fireEvent.keyDown(window, { key: "Backspace" });

    expect(dispatchWalkthroughEvent).toHaveBeenCalledWith(
      "walkthrough.annotations.delete.requested",
      expect.objectContaining({
        walkthroughId: "walk-b",
        annotationIds: ["annotation-b"],
      }),
    );
    expect(dispatchA).not.toHaveBeenCalled();
    expect(dispatchB).toHaveBeenCalledWith({
      type: "ANNOTATION_DELETED",
      annotationId: "annotation-b",
    });
  });

  it("requires confirmation for audited content before full hydration", () => {
    const dispatch = vi.fn();
    const { result } = renderHook(() =>
      usePinLayerSmartDelete({
        walkthroughId: "walk-1",
        nodes: [
          {
            id: "node-1",
            floor_id: "floor-1",
            title: "Content node",
            pageIndex: 0,
            xPct: 10,
            yPct: 10,
            updated_at: "2026-07-12T00:00:00.000Z",
          },
        ],
        nodeMedia: {},
        nodeAudio: {},
        nodeNotes: {},
        nodeContentAudit: {
          "node-1": { mediaCount: 1, audioCount: 0, hasNotes: false },
        },
        nodeContentAuditComplete: true,
        state: INITIAL_PIN_STATE,
        dispatch,
      }),
    );

    act(() => result.current.handleSmartDelete("node-1"));

    expect(dispatch).toHaveBeenCalledWith({
      type: "DELETE_DIALOG_OPENED",
      pinId: "node-1",
    });
    expect(deleteNodeAction).not.toHaveBeenCalled();
  });

  it("asks once for a whole pick, and Keep deletes nothing (#1087)", () => {
    vi.mocked(deleteNodeAction).mockResolvedValue({ ok: true });
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    const { result } = renderHook(() => usePickedSetDelete(dispatch), { wrapper: ActiveWalk });

    fireEvent.keyDown(window, { key: "Delete" });

    expect(deleteNodeAction).not.toHaveBeenCalled();
    expect(dispatch.mock.calls).toEqual([[{ type: "DELETE_DIALOG_OPENED", pinId: "full-1" }]]);
    expect(dispatchWalkthroughEvent).not.toHaveBeenCalled();
    expect(result.current.deleteDialogSet).toEqual({
      pinIds: ["empty", "full-1", "full-2"],
      annotationIds: ["mark-1"],
    });
    expect(result.current.deleteDialogWithContent).toBe(2);

    act(() => result.current.closeDeleteDialog());

    expect(dispatch).toHaveBeenLastCalledWith({ type: "DELETE_DIALOG_CLOSED" });
    expect(deleteNodeAction).not.toHaveBeenCalled();
  });

  it("deletes the whole pick on one confirm, as one undo step (#1087)", async () => {
    vi.mocked(deleteNodeAction).mockResolvedValue({ ok: true });
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    const { result } = renderHook(() => usePickedSetDelete(dispatch), { wrapper: ActiveWalk });
    fireEvent.keyDown(window, { key: "Delete" });

    await act(async () => result.current.confirmDeleteDialog());

    expect(vi.mocked(deleteNodeAction).mock.calls.map(([input]) => input.nodeId)).toEqual(["empty", "full-1", "full-2"]);
    expect(dispatch).toHaveBeenLastCalledWith({ type: "DELETE_DIALOG_CLOSED" });
    const events = vi.mocked(dispatchWalkthroughEvent).mock.calls as unknown as [string, Record<string, unknown>][];
    const marks = events.find(([name]) => name === "walkthrough.annotations.delete.requested")?.[1];
    expect(marks).toMatchObject({ annotationIds: ["mark-1"], historyGroupId: expect.any(String) });
  });

  it("takes the whole pick when the bar over it asks, as the Delete key does", async () => {
    vi.mocked(deleteNodeAction).mockResolvedValue({ ok: true });
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    const { result } = renderHook(() => usePickedSetDelete(dispatch), { wrapper: ActiveWalk });
    const ask = (walkthroughId: string) =>
      act(() => void window.dispatchEvent(new CustomEvent("walkthrough.pick.delete.requested", { detail: { walkthroughId } })));

    ask("walk-2");
    expect(dispatch).not.toHaveBeenCalled();
    ask("walk-1");
    await act(async () => result.current.confirmDeleteDialog());

    expect(vi.mocked(deleteNodeAction).mock.calls.map(([input]) => input.nodeId)).toEqual(["empty", "full-1", "full-2"]);
    const events = vi.mocked(dispatchWalkthroughEvent).mock.calls as unknown as [string, Record<string, unknown>][];
    expect(events.find(([name]) => name === "walkthrough.annotations.delete.requested")?.[1])
      .toMatchObject({ annotationIds: ["mark-1"] });
  });

  it("deletes a node placed this session when Delete is pressed", () => {
    vi.mocked(deleteNodeAction).mockResolvedValue({ ok: true });
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    const state = pinReducer(INITIAL_PIN_STATE, {
      type: "PIN_SELECTED",
      pinId: "node-new",
    });
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <NodeDeleteHarness nodeId="node-new" state={state} dispatch={dispatch} />
      </ViewerActiveStateProvider>,
    );

    fireEvent.keyDown(window, { key: "Delete" });

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_DELETED", nodeId: "node-new" });
    expect(deleteNodeAction).toHaveBeenCalledWith({ nodeId: "node-new" });
  });

  it("waits for the real id before deleting a node that is still saving", () => {
    vi.mocked(deleteNodeAction).mockResolvedValue({ ok: true });
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    const tempId = "optimistic-abc";
    const state = pinReducer(INITIAL_PIN_STATE, { type: "PIN_SELECTED", pinId: tempId });
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <NodeDeleteHarness nodeId={tempId} state={state} dispatch={dispatch} />
      </ViewerActiveStateProvider>,
    );

    fireEvent.keyDown(window, { key: "Delete" });

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_DELETED", nodeId: tempId });
    expect(deleteNodeAction).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(
        new CustomEvent("walkthrough.node.created", {
          detail: { walkthroughId: "walk-1", nodeId: "node-real", tempId },
        }),
      );
    });

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_DELETED", nodeId: "node-real" });
    expect(deleteNodeAction).toHaveBeenCalledWith({ nodeId: "node-real" });
  });

  it("keeps delete shortcuts inside selects and nested contenteditable text", () => {
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-1", isActive: true }}
      >
        <SmartDeleteHarness
          walkthroughId="walk-1"
          annotationId="annotation-1"
          dispatch={dispatch}
          renderEditableTargets
        />
      </ViewerActiveStateProvider>,
    );

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Node type" }), {
      key: "Backspace",
    });
    fireEvent.keyDown(screen.getByTestId("nested-contenteditable-child"), {
      key: "Delete",
    });

    expect(deleteAnnotationAction).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });
});

function TwoSmartDeleteViewers({
  activeWalkthroughId,
  dispatchA,
  dispatchB,
}: {
  activeWalkthroughId: string;
  dispatchA: Dispatch<PinLayerAction>;
  dispatchB: Dispatch<PinLayerAction>;
}) {
  return (
    <>
      <ViewerActiveStateProvider
        value={{
          walkthroughId: "walk-a",
          isActive: activeWalkthroughId === "walk-a",
        }}
      >
        <SmartDeleteHarness
          walkthroughId="walk-a"
          annotationId="annotation-a"
          dispatch={dispatchA}
        />
      </ViewerActiveStateProvider>
      <ViewerActiveStateProvider
        value={{
          walkthroughId: "walk-b",
          isActive: activeWalkthroughId === "walk-b",
        }}
      >
        <SmartDeleteHarness
          walkthroughId="walk-b"
          annotationId="annotation-b"
          dispatch={dispatchB}
        />
      </ViewerActiveStateProvider>
    </>
  );
}

function SmartDeleteHarness({
  walkthroughId,
  annotationId,
  dispatch,
  renderEditableTargets = false,
}: {
  walkthroughId: string;
  annotationId: string;
  dispatch: Dispatch<PinLayerAction>;
  renderEditableTargets?: boolean;
}) {
  usePinLayerSmartDelete({
    walkthroughId,
    nodes: [],
    nodeMedia: {},
    nodeAudio: {},
    nodeNotes: {},
    state: {
      ...INITIAL_PIN_STATE,
      selectedAnnotationIds: new Set([annotationId]),
    },
    dispatch,
  });
  if (!renderEditableTargets) return null;
  return (
    <>
      <select aria-label="Node type" defaultValue="note">
        <option value="note">Note</option>
      </select>
      <div contentEditable suppressContentEditableWarning>
        <span data-testid="nested-contenteditable-child">Editable copy</span>
      </div>
    </>
  );
}

function NodeDeleteHarness({
  nodeId,
  state,
  dispatch,
}: {
  nodeId: string;
  state: typeof INITIAL_PIN_STATE;
  dispatch: Dispatch<PinLayerAction>;
}) {
  usePinLayerSmartDelete({
    walkthroughId: "walk-1",
    nodes: [
      {
        id: nodeId,
        floor_id: "floor-1",
        title: "New node",
        pageIndex: 0,
        xPct: 0.5,
        yPct: 0.5,
        updated_at: "2026-11-12T00:00:00.000Z",
      },
    ],
    nodeMedia: {},
    nodeAudio: {},
    nodeNotes: {},
    nodeContentAuditComplete: true,
    state,
    dispatch,
  });
  return null;
}

function ActiveWalk({ children }: { children: ReactNode }) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>{children}</ViewerActiveStateProvider>
  );
}

const FULL = { mediaCount: 1, audioCount: 0, hasNotes: false };
const PICKED_SET_STATE = {
  ...INITIAL_PIN_STATE,
  selectedPinIds: new Set(["empty", "full-1", "full-2"]),
  selectedAnnotationIds: new Set(["mark-1"]),
};

/** One empty Node, two with a photo, and a mark, all picked. */
function usePickedSetDelete(dispatch: Dispatch<PinLayerAction>) {
  return usePinLayerSmartDelete({
    walkthroughId: "walk-1",
    nodes: ["empty", "full-1", "full-2"].map((id) => ({
      id,
      floor_id: "floor-1",
      title: id,
      pageIndex: 0,
      xPct: 0.5,
      yPct: 0.5,
      updated_at: "2026-12-22T00:00:00.000Z",
    })),
    nodeMedia: {},
    nodeAudio: {},
    nodeNotes: {},
    nodeContentAudit: { "full-1": FULL, "full-2": FULL },
    nodeContentAuditComplete: true,
    state: PICKED_SET_STATE,
    dispatch,
  });
}

// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import type { Dispatch } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteAnnotationAction } from "@/app/actions/annotation-actions";
import { deleteNodeAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { INITIAL_PIN_STATE, type PinLayerAction } from "./pin-state";
import { usePinLayerSmartDelete } from "./use-pin-layer-smart-delete";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
}));

vi.mock("@/app/actions/annotation-actions", () => ({
  deleteAnnotationAction: vi.fn(),
}));

vi.mock("@/lib/walkthrough-events", () => ({
  dispatchWalkthroughEvent: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("usePinLayerSmartDelete", () => {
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

    expect(deleteAnnotationAction).toHaveBeenCalledTimes(1);
    expect(deleteAnnotationAction).toHaveBeenCalledWith({
      annotationId: "annotation-a",
    });
    expect(dispatchA).toHaveBeenCalledWith({
      type: "ANNOTATION_DELETED",
      annotationId: "annotation-a",
    });
    expect(dispatchB).not.toHaveBeenCalled();
    expect(dispatchWalkthroughEvent).toHaveBeenCalledWith(
      "walkthrough.annotations.deleted",
      { walkthroughId: "walk-a", annotationIds: ["annotation-a"] },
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

    expect(deleteAnnotationAction).toHaveBeenCalledTimes(1);
    expect(deleteAnnotationAction).toHaveBeenCalledWith({
      annotationId: "annotation-b",
    });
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

  it("deletes a node that was just dropped and only exists in client state", () => {
    const dispatch = vi.fn();
    vi.mocked(deleteNodeAction).mockResolvedValue({ ok: true } as never);
    const { result } = renderHook(() =>
      usePinLayerSmartDelete({
        walkthroughId: "walk-1",
        nodes: [
          {
            id: "fresh-node",
            floor_id: "floor-1",
            title: "Node 1",
            pageIndex: 0,
            xPct: 10,
            yPct: 10,
            updated_at: "2026-11-12T00:00:00.000Z",
          },
        ],
        nodeMedia: {},
        nodeAudio: {},
        nodeNotes: {},
        nodeContentAuditComplete: true,
        state: INITIAL_PIN_STATE,
        dispatch,
      }),
    );

    act(() => result.current.handleSmartDelete("fresh-node"));

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_DELETED", nodeId: "fresh-node" });
    expect(deleteNodeAction).toHaveBeenCalledWith({ nodeId: "fresh-node" });
  });

  it("waits for the real id before deleting a node that is still being created", () => {
    const dispatch = vi.fn();
    vi.mocked(deleteNodeAction).mockResolvedValue({ ok: true } as never);
    const baseProps = {
      walkthroughId: "walk-1",
      nodes: [
        {
          id: "optimistic-1",
          floor_id: "floor-1",
          title: "Node 1",
          pageIndex: 0,
          xPct: 10,
          yPct: 10,
          updated_at: "2026-11-12T00:00:00.000Z",
        },
      ],
      nodeMedia: {},
      nodeAudio: {},
      nodeNotes: {},
      nodeContentAuditComplete: true,
      dispatch,
    };
    const { result, rerender } = renderHook(
      ({ state }) => usePinLayerSmartDelete({ ...baseProps, state }),
      { initialProps: { state: INITIAL_PIN_STATE } },
    );

    act(() => result.current.handleSmartDelete("optimistic-1"));

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_DELETED", nodeId: "optimistic-1" });
    expect(deleteNodeAction).not.toHaveBeenCalled();

    rerender({
      state: { ...INITIAL_PIN_STATE, pendingServerNodeDeletes: new Set(["real-1"]) },
    });

    expect(dispatch).toHaveBeenCalledWith({ type: "PENDING_NODE_DELETE_SENT", nodeId: "real-1" });
    expect(deleteNodeAction).toHaveBeenCalledWith({ nodeId: "real-1" });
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

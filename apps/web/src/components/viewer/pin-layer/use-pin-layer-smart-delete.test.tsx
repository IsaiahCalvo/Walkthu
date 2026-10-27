// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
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

vi.mock("@/lib/walkthrough-events", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/walkthrough-events")>();
  return { ...actual, dispatchWalkthroughEvent: vi.fn(actual.dispatchWalkthroughEvent) };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("usePinLayerSmartDelete", () => {
  it("routes erased nodes through the owning viewer's content confirmation", () => {
    const dispatch = vi.fn();
    renderHook(() => usePinLayerSmartDelete({
      walkthroughId: "walk-1",
      nodes: [{ id: "node-1", floor_id: "floor-1", title: "Content node", pageIndex: 0, xPct: 0.5, yPct: 0.5, updated_at: "2026-10-16T00:00:00Z" }],
      nodeMedia: {}, nodeAudio: {}, nodeNotes: {},
      nodeContentAudit: { "node-1": { mediaCount: 0, audioCount: 0, hasNotes: true } },
      nodeContentAuditComplete: true, state: INITIAL_PIN_STATE, dispatch,
    }), { wrapper: ({ children }) => <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>{children}</ViewerActiveStateProvider> });
    act(() => dispatchWalkthroughEvent("walkthrough.nodes.erase.requested", { walkthroughId: "another-walk", nodeIds: ["node-1"] }));
    expect(dispatch).not.toHaveBeenCalled();
    act(() => dispatchWalkthroughEvent("walkthrough.nodes.erase.requested", { walkthroughId: "walk-1", nodeIds: ["node-1"] }));
    expect(dispatch).toHaveBeenCalledWith({ type: "DELETE_DIALOG_OPENED", pinId: "node-1" });
    expect(deleteNodeAction).not.toHaveBeenCalled();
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

  it("gives Backspace annotation deletion to only the active mounted viewer", async () => {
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

    await waitFor(()=>expect(deleteAnnotationAction).toHaveBeenCalledTimes(1));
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

    await waitFor(()=>expect(deleteAnnotationAction).toHaveBeenCalledTimes(1));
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

  it("keeps Notes Delete and Escape from deleting PDF/pin selections or closing pin popups", () => {
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    render(<>
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <SmartDeleteHarness
          walkthroughId="walk-1"
          annotationId="annotation-1"
          dispatch={dispatch}
          selectedPinId="node-1"
          openPopup
        />
      </ViewerActiveStateProvider>
      <section data-notes-document="walkthrough-notes">
        <div data-testid="notes-canvas" data-notes-engine-host tabIndex={0} />
      </section>
      <dialog data-testid="notes-dialog" data-notes-shortcut-scope />
      <div data-notes-shortcut-scope><button data-testid="notes-popover">Color</button></div>
    </>);

    for (const target of ["notes-canvas", "notes-dialog", "notes-popover"]) {
      for (const key of ["Delete", "Backspace", "Escape"]) {
        const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        screen.getByTestId(target).dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
    }
    expect(deleteAnnotationAction).not.toHaveBeenCalled();
    expect(deleteNodeAction).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(dispatch).toHaveBeenCalledWith({ type: "POPUPS_ALL_CLOSED" });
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
  selectedPinId,
  openPopup = false,
}: {
  walkthroughId: string;
  annotationId: string;
  dispatch: Dispatch<PinLayerAction>;
  renderEditableTargets?: boolean;
  selectedPinId?: string;
  openPopup?: boolean;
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
      selectedPinIds: new Set(selectedPinId ? [selectedPinId] : []),
      openPopupIds: new Set(openPopup ? ["node-1"] : []),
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

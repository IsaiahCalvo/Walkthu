// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  act,
  cleanup,
  render,
  screen,
} from "@testing-library/react";
import {
  useCallback,
  useState,
  type Dispatch,
} from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dispatchWalkthroughEvent,
  type WalkthroughBrowserEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord, NodeRecord } from "@/lib/walkthroughs";
import { hasAnyPageSelection } from "@/vendor/survey-viewer/src/utils/pageSelectionPresence.js";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { useViewerToolState } from "../use-viewer-tool-state";
import { useStrokeAnnotationState } from "../stroke-layer/use-stroke-annotation-state";
import { INITIAL_PIN_STATE, pinReducer, type PinLayerAction } from "./pin-state";
import { marksHidden, setMarksHidden } from "../marks-hidden";
import { replaceMarkSelection } from "../selection/replace-mark-selection";
import {
  useAnnotationSelectionChangedEvent,
  useDirectMarkSelection,
  useAvailableAnnotationIds,
  useEscapeDropsPick,
  useNodesHideWithMarks,
  usePickedNodesPresence,
  useSelectAllHotkey,
} from "./use-pin-layer-selection-events";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("active viewer annotation events", () => {
  it("gives the arrow keys back to the pages once no Node is picked", () => {
    function Picked({ ids }: { ids: ReadonlySet<string> }) {
      usePickedNodesPresence(ids);
      return null;
    }
    const layer = (ids: string[]) => (
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}><Picked ids={new Set(ids)} /></ViewerActiveStateProvider>
    );
    const { rerender } = render(layer(["node"]));
    expect(hasAnyPageSelection()).toBe(true);
    rerender(layer([]));
    expect(hasAnyPageSelection()).toBe(false);
    // A page's own overlay skips drawing for picks elsewhere, so it must not be the one to tell.
    expect(readFileSync(join(__dirname, "pin-overlay.tsx"), "utf8")).not.toContain("usePickPresence");
  });

  it("hands direct picks between native marks, imported marks, and nodes while retaining mixed marquee results", () => {
    let state = pinReducer(INITIAL_PIN_STATE, {type:"PIN_SELECTED",pinId:"node"});
    const dispatch = (action:PinLayerAction) => { state = pinReducer(state,action); };
    function Handoff() {
      useDirectMarkSelection(dispatch);
      return null;
    }
    render(<ViewerActiveStateProvider value={{walkthroughId:"walk-a",isActive:true}}><Handoff /></ViewerActiveStateProvider>);
    const imported = vi.fn();
    window.addEventListener("walkthrough.pdfAnnotations.selection.changed",imported);
    try {
      act(() => replaceMarkSelection("walk-a",{nativeIds:["line"]}));
      expect([...state.selectedPinIds]).toEqual([]);
      expect([...state.selectedAnnotationIds]).toEqual(["line"]);
      expect(imported.mock.lastCall?.[0].detail.annotationIds).toEqual([]);
      act(() => replaceMarkSelection("walk-a",{importedIds:["pdf-square"],pageKey:"floor:0"}));
      expect([...state.selectedAnnotationIds]).toEqual([]);
      expect(imported.mock.lastCall?.[0].detail.annotationIds).toEqual(["pdf-square"]);
      act(() => {
        dispatch({type:"MARQUEE_SELECTION_REPLACED",pinIds:["node"],annotationIds:["line"]});
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed",{walkthroughId:"walk-a",annotationIds:["line"]});
        dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed",{walkthroughId:"walk-a",annotationIds:["pdf-square"]});
        replaceMarkSelection("other-walkthrough",{nativeIds:["other"]});
      });
      expect([...state.selectedPinIds]).toEqual(["node"]);
      expect([...state.selectedAnnotationIds]).toEqual(["line"]);
    } finally {
      window.removeEventListener("walkthrough.pdfAnnotations.selection.changed",imported);
    }
  });

  it("ignores annotation events that have no detail payload", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    render(
      <>
        <StrokeViewerHarness walkthroughId="walk-a" isActive />
        <SelectionViewerHarness walkthroughId="walk-a" isActive />
      </>,
    );

    act(() => {
      window.dispatchEvent(
        new CustomEvent("walkthrough.annotations.selection.changed"),
      );
      window.dispatchEvent(new CustomEvent("walkthrough.annotations.deleted"));
      window.dispatchEvent(
        new CustomEvent("walkthrough.annotations.available.changed"),
      );
    });

    expect(screen.getByTestId("walk-a-selected").textContent).toBe("");
    expect(screen.getByTestId("walk-a-available").textContent).toBe(
      "stroke-shared",
    );
    expect(screen.getByTestId("walk-a-hotkey").textContent).toBe("");
  });

  it("isolates targeted selection and deletion across two mounted viewers", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const availableWalkthroughIds: string[] = [];
    const onAvailable = (event: Event) => {
      availableWalkthroughIds.push(
        (
          event as WalkthroughBrowserEvent<"walkthrough.annotations.available.changed">
        ).detail.walkthroughId,
      );
    };
    window.addEventListener(
      "walkthrough.annotations.available.changed",
      onAvailable,
    );
    const { rerender } = render(
      <TwoStrokeViewers activeWalkthroughId="walk-a" />,
    );

    expect(availableWalkthroughIds).toEqual(["walk-a"]);
    rerender(<TwoStrokeViewers activeWalkthroughId="walk-b" />);
    expect(availableWalkthroughIds).toEqual(["walk-a", "walk-b"]);

    act(() => {
      window.dispatchEvent(
        new CustomEvent("walkthrough.annotations.selection.changed", {
          detail: { annotationIds: ["stroke-shared"] },
        }),
      );
    });

    expect(screen.getByTestId("walk-a-selected").textContent).toBe("");
    expect(screen.getByTestId("walk-b-selected").textContent).toBe("");

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        walkthroughId: "walk-b",
        annotationIds: ["stroke-shared"],
      });
    });

    expect(screen.getByTestId("walk-a-selected").textContent).toBe("");
    expect(screen.getByTestId("walk-b-selected").textContent).toBe(
      "stroke-shared",
    );

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.deleted", {
        walkthroughId: "walk-b",
        annotationIds: ["stroke-shared"],
      });
    });

    expect(screen.getByTestId("walk-a-available").textContent).toBe(
      "stroke-shared",
    );
    expect(screen.getByTestId("walk-b-available").textContent).toBe("");
    window.removeEventListener(
      "walkthrough.annotations.available.changed",
      onAvailable,
    );
  });

  it("transfers select-all ownership exactly once and suppresses hidden emissions", () => {
    const selectionEvents: Array<
      WalkthroughBrowserEvent<"walkthrough.annotations.selection.changed">
    > = [];
    const removeListener = addSelectionEventListener((event) => {
      selectionEvents.push(event);
    });
    const { rerender } = render(
      <TwoSelectionViewers activeWalkthroughId="walk-a" />,
    );

    expect(selectionEvents.map((event) => event.detail.walkthroughId)).toEqual([
      "walk-a",
    ]);

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.available.changed", {
        walkthroughId: "walk-a",
        annotationIds: ["annotation-a"],
      });
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "a", metaKey: true }),
      );
    });

    expect(screen.getByTestId("walk-a-hotkey").textContent).toBe(
      "node-a|annotation-a",
    );
    expect(screen.getByTestId("walk-b-hotkey").textContent).toBe("");

    const eventCountBeforeSwitch = selectionEvents.length;
    rerender(<TwoSelectionViewers activeWalkthroughId="walk-b" />);
    expect(selectionEvents).toHaveLength(eventCountBeforeSwitch + 1);
    expect(selectionEvents.at(-1)?.detail).toMatchObject({
      walkthroughId: "walk-b",
      annotationIds: [],
    });
    selectionEvents.length = 0;

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.available.changed", {
        walkthroughId: "walk-b",
        annotationIds: ["annotation-b"],
      });
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "a", metaKey: true }),
      );
    });

    expect(screen.getByTestId("walk-a-hotkey").textContent).toBe(
      "node-a|annotation-a",
    );
    expect(screen.getByTestId("walk-b-hotkey").textContent).toBe(
      "node-b|annotation-b",
    );
    expect(selectionEvents).toHaveLength(1);
    expect(selectionEvents[0]?.detail).toMatchObject({
      walkthroughId: "walk-b",
      annotationIds: ["annotation-b"],
    });

    removeListener();
  });
});

function TwoStrokeViewers({
  activeWalkthroughId,
}: {
  activeWalkthroughId: string;
}) {
  return (
    <>
      <StrokeViewerHarness
        walkthroughId="walk-a"
        isActive={activeWalkthroughId === "walk-a"}
      />
      <StrokeViewerHarness
        walkthroughId="walk-b"
        isActive={activeWalkthroughId === "walk-b"}
      />
    </>
  );
}

function StrokeViewerHarness({
  walkthroughId,
  isActive,
}: {
  walkthroughId: string;
  isActive: boolean;
}) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId, isActive }}>
      <StrokeHookHarness walkthroughId={walkthroughId} />
    </ViewerActiveStateProvider>
  );
}

function StrokeHookHarness({ walkthroughId }: { walkthroughId: string }) {
  const { effectiveByPage, selectedAnnotationIds } = useStrokeAnnotationState(
    { "floor-1:0": [annotationRecord(walkthroughId)] },
    { walkthroughId },
  );
  return (
    <>
      <output data-testid={`${walkthroughId}-selected`}>
        {Array.from(selectedAnnotationIds).join(",")}
      </output>
      <output data-testid={`${walkthroughId}-available`}>
        {(effectiveByPage["floor-1:0"] ?? [])
          .map((annotation) => annotation.id)
          .join(",")}
      </output>
    </>
  );
}

function TwoSelectionViewers({
  activeWalkthroughId,
}: {
  activeWalkthroughId: string;
}) {
  return (
    <>
      <SelectionViewerHarness
        walkthroughId="walk-a"
        isActive={activeWalkthroughId === "walk-a"}
      />
      <SelectionViewerHarness
        walkthroughId="walk-b"
        isActive={activeWalkthroughId === "walk-b"}
      />
    </>
  );
}

function SelectionViewerHarness({
  walkthroughId,
  isActive,
}: {
  walkthroughId: string;
  isActive: boolean;
}) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId, isActive }}>
      <SelectionHookHarness walkthroughId={walkthroughId} />
    </ViewerActiveStateProvider>
  );
}

function SelectionHookHarness({ walkthroughId }: { walkthroughId: string }) {
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<
    ReadonlySet<string>
  >(new Set());
  const [hotkeyResult, setHotkeyResult] = useState("");
  const annotationsByPage = {
    "floor-1:0": [annotationRecord(walkthroughId)],
  };
  const availableAnnotationIdsRef = useAvailableAnnotationIds(annotationsByPage);
  const effectiveNodes: NodeRecord[] = [nodeRecord(walkthroughId)];
  const dispatch = useCallback<Dispatch<PinLayerAction>>((action) => {
    if (action.type !== "MARQUEE_SELECTION_REPLACED") return;
    const annotationIds = action.annotationIds ?? [];
    setSelectedAnnotationIds(new Set(annotationIds));
    setHotkeyResult(
      `${action.pinIds.join(",")}|${annotationIds.join(",")}`,
    );
  }, []);

  useAnnotationSelectionChangedEvent(selectedAnnotationIds);
  useSelectAllHotkey({ dispatch, effectiveNodes, availableAnnotationIdsRef });

  return <output data-testid={`${walkthroughId}-hotkey`}>{hotkeyResult}</output>;
}

function annotationRecord(walkthroughId: string): AnnotationRecord {
  return {
    id: "stroke-shared",
    walkthrough_id: walkthroughId,
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [{ xPct: 0.1, yPct: 0.2 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    },
    updated_at: "2026-07-13T00:00:00.000Z",
  };
}

function nodeRecord(walkthroughId: string): NodeRecord {
  return {
    id: walkthroughId === "walk-a" ? "node-a" : "node-b",
    floor_id: "floor-1",
    title: "Node",
    pageIndex: 0,
    xPct: 10,
    yPct: 20,
    updated_at: "2026-07-13T00:00:00.000Z",
  };
}

function addSelectionEventListener(
  listener: (
    event: WalkthroughBrowserEvent<"walkthrough.annotations.selection.changed">,
  ) => void,
) {
  const eventListener = listener as EventListener;
  window.addEventListener(
    "walkthrough.annotations.selection.changed",
    eventListener,
  );
  return () =>
    window.removeEventListener(
      "walkthrough.annotations.selection.changed",
      eventListener,
    );
}

describe("select all", () => {
  it("picks only the page in view (#1087)", () => {
    const node = (id: string, pageIndex: number) => ({ ...nodeRecord("walk-a"), id, floor_id: "floor-1", pageIndex });
    const nodes = [node("here", 0), node("next-page", 1)];
    const marks = { current: ["mark-here", "mark-next-page"] };
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    function Harness() {
      useSelectAllHotkey({ dispatch, effectiveNodes: nodes, availableAnnotationIdsRef: marks });
      return (
        <div data-active-page-key="floor-1:0">
          <div data-page-key="floor-1:0"><i data-annotation-id="mark-here" /></div>
          <div data-page-key="floor-1:1"><i data-annotation-id="mark-next-page" /></div>
        </div>
      );
    }
    render(<ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}><Harness /></ViewerActiveStateProvider>);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true }));
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["here"],
      annotationIds: ["mark-here"],
    });
  });

  it("does nothing while words are picked or a tool is in hand, as in Survey (KAL-1000)", () => {
    const dispatch = vi.fn<Dispatch<PinLayerAction>>();
    const marks = { current: ["mark"] };
    function Harness() {
      useSelectAllHotkey({ dispatch, effectiveNodes: [], availableAnnotationIdsRef: marks, canPick: false });
      return null;
    }
    render(<ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}><Harness /></ViewerActiveStateProvider>);
    const press = new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
    act(() => { window.dispatchEvent(press); });

    expect(dispatch).not.toHaveBeenCalled();
    // The browser's own select-all would paint the side panels blue.
    expect(press.defaultPrevented).toBe(true);
  });
});

describe("Escape", () => {
  function renderPick() {
    let state = pinReducer(INITIAL_PIN_STATE, { type: "MARQUEE_SELECTION_REPLACED", pinIds: ["node"], annotationIds: ["mark"] });
    function Harness() {
      useDirectMarkSelection((action) => { state = pinReducer(state, action); });
      useEscapeDropsPick(true);
      return null;
    }
    render(<ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}><Harness /></ViewerActiveStateProvider>);
    return () => [...state.selectedPinIds, ...state.selectedAnnotationIds];
  }
  const escape = () => act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });

  it("drops the pick of Nodes and marks", () => {
    const picked = renderPick();
    expect(picked()).toEqual(["node", "mark"]);
    escape();
    expect(picked()).toEqual([]);
  });

  it("lets go of the pick first and goes to Pan on the next one, as in Survey", () => {
    let tool = "";
    function Harness() {
      const [hasPick, setHasPick] = useState(true);
      tool = useViewerToolState({ initialTool: "select", readonly: false, isActive: true }).activeTool;
      useDirectMarkSelection(() => setHasPick(false));
      useEscapeDropsPick(hasPick);
      return null;
    }
    render(<ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}><Harness /></ViewerActiveStateProvider>);
    escape();
    expect(tool).toBe("select");
    escape();
    expect(tool).toBe("pan");
  });

  it("closes what is open first, even when it closes before the key gets here", () => {
    const picked = renderPick();
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.append(menu);
    const close = () => menu.remove();
    document.body.addEventListener("keydown", close, { once: true });
    escape();
    expect(picked()).toEqual(["node", "mark"]);
    escape();
    expect(picked()).toEqual([]);
  });
});

describe("Hide marks (#851)", () => {
  it("lets go of the open and picked Nodes, and opening one shows them again", () => {
    let state = pinReducer(INITIAL_PIN_STATE, { type: "POPUP_OPENED", pinId: "node" });
    const dispatch = (action: PinLayerAction) => { state = pinReducer(state, action); };
    function Harness({ open }: { open: boolean }) {
      useNodesHideWithMarks(dispatch, open);
      return null;
    }
    const { rerender } = render(<Harness open />);
    act(() => setMarksHidden(true));
    rerender(<Harness open={state.openPopupIds.size > 0} />);
    expect([state.openPopupIds.size, state.selectedPinIds.size]).toEqual([0, 0]);
    expect(marksHidden()).toBe(true);

    rerender(<Harness open />);
    expect(marksHidden()).toBe(false);
  });
});

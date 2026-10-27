// @vitest-environment jsdom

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
import {PageOrderDisplayProvider} from "../page-order-display";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { useStrokeAnnotationState } from "../stroke-layer/use-stroke-annotation-state";
import type { PinLayerAction } from "./pin-state";
import {
  useAnnotationSelectionChangedEvent,
  useAvailableAnnotationIds,
  useSelectAllHotkey,
} from "./use-pin-layer-selection-events";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("active viewer annotation events", () => {
  it("keeps deleted-page content available for restore while excluding it from Select All",()=>{
    vi.spyOn(console,"log").mockImplementation(()=>{});
    render(<PageOrderDisplayProvider keys={["floor-1:1"]} enabled order={[{floorId:"floor-1",assetId:"asset",pageIndex:0,hidden:true},{floorId:"floor-1",assetId:"asset",pageIndex:1}]} pending={false}><StrokeViewerHarness walkthroughId="walk-a" isActive/><SelectionViewerHarness walkthroughId="walk-a" isActive/></PageOrderDisplayProvider>);
    act(()=>window.dispatchEvent(new KeyboardEvent("keydown",{key:"a",ctrlKey:true})));
    expect(screen.getByTestId("walk-a-hotkey").textContent).toBe("|");
    expect(screen.getByTestId("walk-a-available").textContent).toBe("stroke-shared");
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

  it("keeps select-all inside Notes canvas, expanded dialog and popover controls", () => {
    render(<>
      <SelectionViewerHarness walkthroughId="walk-a" isActive />
      <section data-notes-document="walkthrough-notes">
        <div data-testid="notes-canvas" data-notes-engine-host tabIndex={0} />
      </section>
      <dialog data-testid="notes-dialog" data-notes-shortcut-scope />
      <div data-notes-shortcut-scope><button data-testid="notes-popover">Color</button></div>
    </>);

    for (const target of ["notes-canvas", "notes-dialog", "notes-popover"]) {
      for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
        const event = new KeyboardEvent("keydown", { key: "a", ...modifier, bubbles: true, cancelable: true });
        screen.getByTestId(target).dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
    }
    expect(screen.getByTestId("walk-a-hotkey").textContent).toBe("");

    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true })); });
    expect(screen.getByTestId("walk-a-hotkey").textContent).toBe("node-a|stroke-shared");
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

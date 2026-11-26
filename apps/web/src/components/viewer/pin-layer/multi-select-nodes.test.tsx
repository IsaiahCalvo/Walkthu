// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NodeRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { SelectionModeProvider, useSelectionMode } from "../selection/selection-mode";
import {
  NodeSelectionToolbarProvider,
  useNodeSelectionToolbar,
} from "./node-selection-toolbar-context";
import { PinOverlay } from "./pin-overlay";
import { SelectedNodeToolbar } from "./selected-node-toolbar";
import { usePinReducer } from "./pin-state";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  createNodeAction: vi.fn(async () => ({ ok: false })),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
}));

vi.mock("./node-change-outbox", () => ({
  saveNodeChange: vi.fn(async () => ({ ok: true, updatedAt: "" })),
  dropPendingNodeChange: vi.fn(),
}));

const cssGlobal = globalThis as unknown as {
  CSS?: { escape?: (value: string) => string };
};
if (!cssGlobal.CSS) cssGlobal.CSS = {};
if (!cssGlobal.CSS.escape) {
  cssGlobal.CSS.escape = (value: string) => value.replace(/"/g, '\\"');
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const NODES: NodeRecord[] = [
  {
    id: "node-1",
    floor_id: "floor-1",
    title: "Node 1",
    pageIndex: 0,
    xPct: 0.15,
    yPct: 0.2,
    updated_at: "2026-11-26T00:00:00.000Z",
    nodeTypeId: null,
    created_during_recording_id: null,
  },
  {
    id: "node-2",
    floor_id: "floor-1",
    title: "Node 2",
    pageIndex: 0,
    xPct: 0.5,
    yPct: 0.5,
    updated_at: "2026-11-26T00:00:00.000Z",
    nodeTypeId: null,
    created_during_recording_id: null,
  },
  {
    id: "node-3",
    floor_id: "floor-1",
    title: "Node 3",
    pageIndex: 0,
    xPct: 0.75,
    yPct: 0.55,
    updated_at: "2026-11-26T00:00:00.000Z",
    nodeTypeId: null,
    created_during_recording_id: null,
  },
];

function ToolbarSlot() {
  const { hasPickedNode, setToolbarSlot } = useNodeSelectionToolbar();
  return hasPickedNode ? <div data-testid="command-bar-slot" ref={setToolbarSlot} /> : null;
}

function SelectModeSwitcher({ mode }: { mode: "rectangle" | "lasso" }) {
  const { choose } = useSelectionMode();
  useEffect(() => {
    choose(mode);
  }, [choose, mode]);
  return null;
}

function MultiSelectHarness({
  selectMode = "rectangle",
}: {
  selectMode?: "rectangle" | "lasso";
}) {
  const [state, dispatch] = usePinReducer();
  const nodeById = new Map(NODES.map((node) => [node.id, node]));
  const singleNode =
    state.selectedPinIds.size === 1 &&
    state.selectedAnnotationIds.size === 0 &&
    state.selectedPinId
      ? (nodeById.get(state.selectedPinId) ?? null)
      : null;

  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <SelectionModeProvider activeTool="select" isActive onSelectTool={() => undefined}>
        <SelectModeSwitcher mode={selectMode} />
        <NodeSelectionToolbarProvider>
          <ToolbarSlot />
          <SelectedNodeToolbar
            walkthroughId="walk-1"
            node={singleNode}
            selectedCount={
              state.selectedAnnotationIds.size === 0 ? state.selectedPinIds.size : 0
            }
            dragging={Boolean(state.dragPinId)}
            templates={[]}
            nodeTypes={[]}
            dispatch={dispatch}
          />
          <div data-testid="open-popups">{Array.from(state.openPopupIds).join(",")}</div>
          <div data-page-key="floor-1:0">
            <PinOverlay
              walkthroughId="walk-1"
              floorId="floor-1"
              pageIndex={0}
              nodes={NODES}
              overlayState={{
                activeTool: "select",
                dragPinId: state.dragPinId,
                openPopupIds: state.openPopupIds,
                optimisticPositions: state.optimisticPositions,
                playbackHighlightedNodeId: state.playbackHighlightedNodeId,
                selectedPinIds: state.selectedPinIds,
              }}
              dispatch={dispatch}
              onPinMount={() => undefined}
            />
          </div>
        </NodeSelectionToolbarProvider>
      </SelectionModeProvider>
    </ViewerActiveStateProvider>
  );
}

function mockPageLayout() {
  const overlay = screen.getByTestId("pin-overlay");
  Object.defineProperties(overlay, {
    offsetWidth: { configurable: true, value: 400 },
    offsetHeight: { configurable: true, value: 400 },
  });
  vi.spyOn(overlay, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    right: 400,
    bottom: 400,
    width: 400,
    height: 400,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);

  for (const node of NODES) {
    const pin = document.querySelector<HTMLElement>(
      `[data-pin-id="${node.id}"]`,
    )!;
    const cx = node.xPct * 400;
    const cy = node.yPct * 400;
    vi.spyOn(pin, "getBoundingClientRect").mockReturnValue({
      left: cx - 11,
      top: cy - 11,
      right: cx + 11,
      bottom: cy + 11,
      width: 22,
      height: 22,
      x: cx - 11,
      y: cy - 11,
      toJSON: () => ({}),
    } as DOMRect);
  }
  return overlay;
}

function pinElement(id: string) {
  return document.querySelector<HTMLElement>(`[data-pin-id="${id}"]`)!;
}

describe("Node multi-selection (#421)", () => {
  it("adds, toggles, and subtracts Nodes with Shift-click and Alt-click without opening a card", () => {
    render(<MultiSelectHarness />);
    mockPageLayout();

    // Plain click selects Node 2 and opens its single-node card.
    fireEvent.click(pinElement("node-2"));
    expect(pinElement("node-2").dataset.selected).toBe("true");
    expect(screen.getByTestId("open-popups").textContent).toBe("node-2");
    expect(
      within(screen.getByRole("toolbar", { name: "Selected node" })).getByText("Node 2"),
    ).toBeTruthy();

    // Shift-click Node 1 adds it to the selection, closes the single-node card, and keeps Node 2 picked.
    fireEvent.click(pinElement("node-1"), { shiftKey: true });
    expect(pinElement("node-1").dataset.selected).toBe("true");
    expect(pinElement("node-2").dataset.selected).toBe("true");
    expect(pinElement("node-3").dataset.selected).toBe("false");
    expect(screen.getByTestId("open-popups").textContent).toBe("");
    expect(
      within(screen.getByRole("toolbar", { name: "Selected nodes" })).getByText(
        "2 nodes selected",
      ),
    ).toBeTruthy();

    // Shift-click Node 3 adds a third Node.
    fireEvent.click(pinElement("node-3"), { shiftKey: true });
    expect(pinElement("node-3").dataset.selected).toBe("true");
    expect(
      within(screen.getByRole("toolbar", { name: "Selected nodes" })).getByText(
        "3 nodes selected",
      ),
    ).toBeTruthy();

    // Shift-click already-selected Node 1 toggles it back out.
    fireEvent.click(pinElement("node-1"), { shiftKey: true });
    expect(pinElement("node-1").dataset.selected).toBe("false");
    expect(pinElement("node-2").dataset.selected).toBe("true");
    expect(pinElement("node-3").dataset.selected).toBe("true");
    expect(
      within(screen.getByRole("toolbar", { name: "Selected nodes" })).getByText(
        "2 nodes selected",
      ),
    ).toBeTruthy();

    // Alt-click Node 2 removes it, leaving Node 3 as a single pick in the command bar.
    fireEvent.click(pinElement("node-2"), { altKey: true });
    expect(pinElement("node-2").dataset.selected).toBe("false");
    expect(pinElement("node-3").dataset.selected).toBe("true");
    expect(
      within(screen.getByRole("toolbar", { name: "Selected node" })).getByText("Node 3"),
    ).toBeTruthy();

    // Empty-canvas click clears the pick; Shift-click when nothing is selected starts cleanly without opening a card.
    const overlay = screen.getByTestId("pin-overlay");
    fireEvent.pointerDown(overlay, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(overlay, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    expect(pinElement("node-3").dataset.selected).toBe("false");

    fireEvent.click(pinElement("node-1"), { shiftKey: true });
    expect(pinElement("node-1").dataset.selected).toBe("true");
    expect(screen.getByTestId("open-popups").textContent).toBe("");
  });

  it("selects multiple Nodes with Rectangle Select drag (including final pointerup coords)", () => {
    render(<MultiSelectHarness selectMode="rectangle" />);
    const overlay = mockPageLayout();

    // Drag a box around Nodes 2 (200, 200) and 3 (300, 220), leaving Node 1 (60, 80) outside.
    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 160,
      clientY: 160,
    });
    fireEvent.pointerMove(overlay, {
      pointerId: 1,
      clientX: 330,
      clientY: 260,
    });
    expect(screen.getByTestId("marquee-selection")).toBeTruthy();
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 330,
      clientY: 260,
    });

    expect(pinElement("node-1").dataset.selected).toBe("false");
    expect(pinElement("node-2").dataset.selected).toBe("true");
    expect(pinElement("node-3").dataset.selected).toBe("true");
    expect(screen.getByTestId("open-popups").textContent).toBe("");
    expect(
      within(screen.getByRole("toolbar", { name: "Selected nodes" })).getByText(
        "2 nodes selected",
      ),
    ).toBeTruthy();
  });

  it("selects Nodes with Lasso Select loop even when the closing tail crosses the start edge", () => {
    render(<MultiSelectHarness selectMode="lasso" />);
    const overlay = mockPageLayout();

    // Loop around Node 2 (200, 200) and Node 3 (300, 220), intentionally crossing the first segment on close.
    fireEvent.pointerDown(overlay, { button: 0, pointerId: 2, clientX: 150, clientY: 160 });
    fireEvent.pointerMove(overlay, { pointerId: 2, clientX: 340, clientY: 160 });
    fireEvent.pointerMove(overlay, { pointerId: 2, clientX: 340, clientY: 270 });
    fireEvent.pointerMove(overlay, { pointerId: 2, clientX: 165, clientY: 270 });
    fireEvent.pointerUp(overlay, { button: 0, pointerId: 2, clientX: 175, clientY: 145 });

    expect(pinElement("node-1").dataset.selected).toBe("false");
    expect(pinElement("node-2").dataset.selected).toBe("true");
    expect(pinElement("node-3").dataset.selected).toBe("true");
    expect(
      within(screen.getByRole("toolbar", { name: "Selected nodes" })).getByText(
        "2 nodes selected",
      ),
    ).toBeTruthy();

    // Lasso loop around Node 1 only replaces selection with Node 1 and shows its command bar.
    fireEvent.pointerDown(overlay, { button: 0, pointerId: 3, clientX: 25, clientY: 45 });
    fireEvent.pointerMove(overlay, { pointerId: 3, clientX: 95, clientY: 45 });
    fireEvent.pointerMove(overlay, { pointerId: 3, clientX: 95, clientY: 115 });
    fireEvent.pointerMove(overlay, { pointerId: 3, clientX: 25, clientY: 115 });
    fireEvent.pointerUp(overlay, { button: 0, pointerId: 3, clientX: 25, clientY: 45 });

    expect(pinElement("node-1").dataset.selected).toBe("true");
    expect(pinElement("node-2").dataset.selected).toBe("false");
    expect(pinElement("node-3").dataset.selected).toBe("false");
    expect(
      within(screen.getByRole("toolbar", { name: "Selected node" })).getByText("Node 1"),
    ).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NodeRecord } from "@/lib/walkthroughs";
import { holdPick, registerPickMover } from "../selection/pick-move";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { PinOverlay, type PinOverlayInteractionState } from "./pin-overlay";
import { saveNodeMove } from "./save-node-move";

vi.mock("./save-node-move", () => ({ saveNodeMove: vi.fn(async () => null) }));
vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  createNodeAction: vi.fn(async () => ({ ok: false })),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
}));

const node = (id: string, xPct: number, yPct: number): NodeRecord => ({
  id, floor_id: "floor-1", title: id, pageIndex: 0, xPct, yPct,
  updated_at: "2026-01-01", nodeTypeId: null, created_during_recording_id: null,
});
const marks = { begin: vi.fn(), preview: vi.fn(), drop: vi.fn(), cancel: vi.fn() };
const dispatch = vi.fn();
const save = vi.mocked(saveNodeMove);
let unregister = () => {};

function show(picked: string[]) {
  const overlayState: PinOverlayInteractionState = {
    activeTool: "select", dragPinId: null, openPopupIds: new Set(), optimisticPositions: new Map(),
    playbackHighlightedNodeId: null, selectedPinIds: new Set(picked),
  };
  render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <div data-page-key="floor-1:0">
        <PinOverlay walkthroughId="walk-1" floorId="floor-1" pageIndex={0} dispatch={dispatch} onPinMount={() => {}}
          nodes={[node("A", 0.2, 0.5), node("B", 0.4, 0.5), node("C", 0.8, 0.8)]} overlayState={overlayState} />
      </div>
    </ViewerActiveStateProvider>,
  );
}
function drag(id: string, dx: number, dy: number) {
  fireEvent.pointerDown(screen.getByRole("button", { name: `Node ${id}` }), {
    pointerId: 1, button: 0, isPrimary: true, clientX: 0, clientY: 0,
  });
  fireEvent.pointerMove(window, { pointerId: 1, clientX: dx, clientY: dy });
}
const drop = (x: number, y: number) => fireEvent.pointerUp(window, { pointerId: 1, clientX: x, clientY: y });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 1000, 1000));
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(1000);
  marks.begin.mockReturnValue(null);
  unregister = registerPickMover("walk-1", "marks", "floor-1:0", marks);
});
afterEach(() => {
  unregister();
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("a Node dragged as part of a pick (KAL-987)", () => {
  it("moves every picked Node, and saves them as one step", () => {
    show(["A", "B"]);
    drag("A", 100, 50);
    expect(dispatch).toHaveBeenCalledWith({ type: "DRAG_STARTED", pinId: "A", keepPick: true });
    expect(screen.getByRole("button", { name: "Node B" }).style.left).toBe("50%");
    expect(screen.getByRole("button", { name: "Node C" }).style.left).toBe("80%");
    drop(100, 50);
    expect(save.mock.calls.map(([call]) => [call.pinId, call.to])).toEqual([
      ["A", { xPct: 0.3, yPct: 0.55 }],
      ["B", { xPct: 0.5, yPct: 0.55 }],
    ]);
  });

  it("takes the picked marks along and stops whole at the page edge", () => {
    marks.begin.mockReturnValue({ left: 0.6, top: 0.4, right: 0.9, bottom: 0.6 });
    show(["A"]);
    drag("A", 400, 0);
    expect(marks.preview.mock.lastCall![0]).toBeCloseTo(0.1);
    drop(400, 0);
    expect(marks.drop.mock.lastCall![0]).toBeCloseTo(0.1);
    expect(save.mock.lastCall![0].to.xPct).toBeCloseTo(0.3);
  });

  it("puts the whole pick back on Escape", () => {
    marks.begin.mockReturnValue({ left: 0.6, top: 0.4, right: 0.7, bottom: 0.6 });
    show(["A", "B"]);
    drag("A", 100, 0);
    fireEvent.keyDown(window, { key: "Escape" });
    drop(100, 0);
    expect(marks.cancel).toHaveBeenCalled();
    expect(marks.drop).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Node B" }).style.left).toBe("40%");
  });

  it("moves alone when it is not in the pick, or the only one", () => {
    show(["A"]);
    drag("A", 100, 0);
    drop(100, 0);
    expect(dispatch).toHaveBeenCalledWith({ type: "DRAG_STARTED", pinId: "A" });
    drag("C", 50, 0);
    drop(50, 0);
    expect(dispatch).toHaveBeenCalledWith({ type: "DRAG_STARTED", pinId: "C" });
  });

  it("offers its picked Nodes to a dragged mark", () => {
    show(["A", "B"]);
    const held = holdPick("walk-1", ["nodes"], "floor-1:0")!;
    expect(held.box.left).toBeCloseTo(0.189);
    expect(held.box.right).toBeCloseTo(0.411);
    held.mover.drop(0.1, 0, "step");
    expect(save).toHaveBeenCalledTimes(2);
    held.mover.cancel();
    expect(holdPick("walk-2", ["nodes"], "floor-1:0")).toBeNull();
  });
});

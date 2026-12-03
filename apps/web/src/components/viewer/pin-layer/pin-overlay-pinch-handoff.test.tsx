// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { installCanvasTouchNavigation, type CanvasTouchTransform } from "@walkthrough/shared";
import { afterEach, expect, it, vi } from "vitest";
import { SelectionModeProvider } from "../selection/selection-mode";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { PinOverlay } from "./pin-overlay";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  createNodeAction: vi.fn(),
  updateNodeAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

it("hands a live finger lasso to the canvas for pinch and pan without changing the selection (#652)", () => {
  localStorage.setItem("lastSelectMode", "lasso");
  const dispatch = vi.fn();
  render(
    <div data-testid="viewport">
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <SelectionModeProvider activeTool="select" isActive onSelectTool={() => {}}>
          <PinOverlay walkthroughId="walk-1" floorId="floor-1" pageIndex={0} nodes={[]}
            overlayState={{ activeTool: "select", dragPinId: null, openPopupIds: new Set(),
              optimisticPositions: new Map(), playbackHighlightedNodeId: null, selectedPinIds: new Set() }}
            dispatch={dispatch} onPinMount={vi.fn()} />
        </SelectionModeProvider>
      </ViewerActiveStateProvider>
    </div>,
  );
  const viewport = screen.getByTestId("viewport");
  const overlay = screen.getByTestId("pin-overlay");
  const rect = { left: 0, top: 0, width: 400, height: 500, right: 400, bottom: 500 } as DOMRect;
  vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(rect);
  vi.spyOn(overlay, "getBoundingClientRect").mockReturnValue(rect);
  Object.defineProperties(overlay, {
    offsetWidth: { value: 400 }, offsetHeight: { value: 500 },
    setPointerCapture: { value: vi.fn() }, hasPointerCapture: { value: vi.fn(() => true) },
    releasePointerCapture: { value: vi.fn() },
  });

  let transform: CanvasTouchTransform = { scale: 1, tx: 0, ty: 0 };
  const frames: FrameRequestCallback[] = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
  const dispose = installCanvasTouchNavigation(viewport, {
    getTransform: () => transform, applyTransform: (next) => { transform = next; },
    minScale: 0.25, maxScale: 4, canPan: () => true,
  });
  function point(identifier: number, clientX: number, clientY: number) {
    return { identifier, clientX, clientY, target: overlay } as unknown as Touch;
  }
  function touch(type: string, touches: Touch[], changedTouches = touches) {
    fireEvent(overlay, new TouchEvent(type, { bubbles: true, cancelable: true, touches, changedTouches }));
  }

  try {
    fireEvent.pointerDown(overlay, { pointerType: "touch", isPrimary: true, pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    touch("touchstart", [point(1, 100, 100)]);
    fireEvent.pointerMove(overlay, { pointerType: "touch", isPrimary: true, pointerId: 1, clientX: 150, clientY: 110 });
    expect(screen.getByTestId("lasso-selection")).toBeTruthy();
    expect(transform.scale).toBe(1);

    fireEvent.pointerDown(overlay, { pointerType: "touch", isPrimary: false, pointerId: 2, button: 0, clientX: 250, clientY: 110 });
    touch("touchstart", [point(1, 150, 110), point(2, 250, 110)], [point(2, 250, 110)]);
    expect(screen.queryByTestId("lasso-selection")).toBeNull();
    expect(overlay.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1);

    touch("touchmove", [point(1, 120, 140), point(2, 320, 140)]);
    act(() => frames.splice(0).forEach((callback) => callback(0)));
    expect(transform).toEqual({ scale: 2, tx: -180, ty: -80 });
    fireEvent.pointerUp(overlay, { pointerType: "touch", isPrimary: true, pointerId: 1, button: 0 });
    touch("touchend", [point(2, 320, 140)], [point(1, 120, 140)]);
    expect(dispatch).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

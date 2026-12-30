// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PinOverlay, type PinOverlayInteractionState } from "./pin-overlay";
import {
  PLACED_NODE_TAP_CLICK_MS,
  swallowTapClickOnPlacedNode,
} from "./placed-node-tap-click";
import type { NodeRecord } from "@/lib/walkthroughs";
import type { PinLayerAction } from "./pin-state";
import { ViewerActiveStateProvider } from "../viewer-active-state";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  createNodeAction: vi.fn(() => new Promise(() => {})),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
}));

const cssGlobal = globalThis as unknown as { CSS?: { escape?: (value: string) => string } };
if (!cssGlobal.CSS) cssGlobal.CSS = {};
if (!cssGlobal.CSS.escape) cssGlobal.CSS.escape = (value: string) => value.replace(/"/g, '\\"');

const originalElementFromPoint = document.elementFromPoint;

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    writable: true,
    value: originalElementFromPoint,
  });
});

const placeState: PinOverlayInteractionState = {
  activeTool: "place-node",
  dragPinId: null,
  openPopupIds: new Set(),
  optimisticPositions: new Map(),
  playbackHighlightedNodeId: null,
  selectedPinIds: new Set(),
};

function overlayFor(nodes: NodeRecord[], overlayState: PinOverlayInteractionState, dispatch: (a: PinLayerAction) => void) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <div data-page-key="floor-1:0">
        <PinOverlay
          walkthroughId="walk-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={nodes}
          allNodeCount={nodes.length}
          overlayState={overlayState}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>
    </ViewerActiveStateProvider>
  );
}

/** Press with the Node tool, then draw the placed Node with its card open. */
function placeNode(pointerType: "touch" | "mouse") {
  const dispatch = vi.fn<(action: PinLayerAction) => void>();
  const rendered = render(overlayFor([], placeState, dispatch));
  const wrapper = rendered.container.querySelector<HTMLElement>("[data-page-key]")!;
  const overlay = screen.getByTestId("pin-overlay");
  Object.defineProperties(wrapper, {
    offsetWidth: { configurable: true, value: 390 },
    offsetHeight: { configurable: true, value: 500 },
  });
  vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue({
    left: 0, top: 0, right: 390, bottom: 500, width: 390, height: 500, x: 0, y: 0,
    toJSON: () => ({}),
  } as DOMRect);
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => overlay });

  fireEvent.pointerDown(overlay, {
    pointerType, isPrimary: true, pointerId: 1, button: 0, clientX: 195, clientY: 250,
  });
  const lift = () => fireEvent.pointerUp(overlay, {
    pointerType, isPrimary: true, pointerId: 1, button: 0, clientX: 195, clientY: 250,
  });
  // A finger places on the lift, a mouse on the press.
  if (pointerType === "touch") {
    expect(dispatch).not.toHaveBeenCalled();
    lift();
  }
  const opened = dispatch.mock.calls.find(([action]) => action.type === "PIN_CREATED_OPEN_POPUP");
  expect(opened).toBeTruthy();
  const tempId = (opened![0] as { nodeId: string }).nodeId;
  const placed: NodeRecord = {
    id: tempId, floor_id: "floor-1", title: "Node 1", pageIndex: 0, xPct: 0.5, yPct: 0.5,
    updated_at: "2026-12-06T00:00:00Z", nodeTypeId: null, created_during_recording_id: null,
  };
  rendered.rerender(
    overlayFor([placed], {
      ...placeState,
      openPopupIds: new Set([tempId]),
      selectedPinIds: new Set([tempId]),
    }, dispatch),
  );
  if (pointerType === "mouse") lift();
  dispatch.mockClear();
  const pin = rendered.container.querySelector<HTMLElement>(`[data-pin-id="${tempId}"]`)!;
  return { dispatch, pin, tempId };
}

describe("PDF controls under the pin layer", () => {
  it.each(["pan", "select"] as const)("lets %s tap a link but ignores drags, cancelled taps, pinches and other pages", (activeTool) => {
    const { container } = render(
      <div data-page-frame="floor-1:0">
        <div className="annotationLayer"><section className="linkAnnotation"><a href="#page2">Page 2</a></section></div>
        {overlayFor([], { ...placeState, activeTool }, vi.fn())}
      </div>,
    );
    const overlay = screen.getByTestId("pin-overlay");
    const link = container.querySelector("a")!;
    const visit = vi.spyOn(link, "click").mockImplementation(() => undefined);
    const descriptor = Object.getOwnPropertyDescriptor(document, "elementsFromPoint");
    Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => [overlay, link] });
    const finger = { button: 0, pointerType: "touch", pointerId: 1, isPrimary: true, clientX: 50, clientY: 60 };
    try {
      fireEvent.pointerDown(overlay, finger);
      fireEvent.pointerUp(overlay, finger);
      expect(visit).toHaveBeenCalledOnce();
      fireEvent.pointerDown(overlay, finger);
      fireEvent.pointerMove(overlay, { ...finger, clientX: 90 });
      fireEvent.pointerUp(overlay, finger);
      fireEvent.pointerDown(overlay, finger);
      fireEvent.pointerCancel(overlay, finger);
      fireEvent.pointerUp(overlay, finger);
      fireEvent.pointerDown(overlay, finger);
      fireEvent.pointerDown(overlay, { ...finger, pointerId: 2, isPrimary: false });
      fireEvent.pointerUp(overlay, finger);
      link.remove();
      fireEvent.pointerDown(overlay, finger);
      fireEvent.pointerUp(overlay, finger);
      expect(visit).toHaveBeenCalledOnce();
    } finally {
      if (descriptor) Object.defineProperty(document, "elementsFromPoint", descriptor);
      else Reflect.deleteProperty(document, "elementsFromPoint");
    }
  });
});

describe("placing a Node by touch (#713)", () => {
  it("keeps the new Node's card open when the finger tap's click lands on the Node", () => {
    const { dispatch, pin } = placeNode("touch");

    fireEvent.click(pin, { clientX: 196, clientY: 251, detail: 1 });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("lets a second tap on the new Node close its card as before", () => {
    const { dispatch, pin, tempId } = placeNode("touch");
    fireEvent.click(pin, { clientX: 196, clientY: 251, detail: 1 });

    fireEvent.click(pin, { clientX: 196, clientY: 251, detail: 1 });

    expect(dispatch).toHaveBeenCalledWith({ type: "POPUP_CLOSED", pinId: tempId });
  });

  it("two fingers that zoom, the second on this page or beside it, and a taken-away finger place nothing", () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    render(overlayFor([], placeState, dispatch));
    const overlay = screen.getByTestId("pin-overlay");
    const finger = { pointerType: "touch", isPrimary: true, pointerId: 1, button: 0, clientX: 195, clientY: 250 };

    fireEvent.pointerDown(overlay, finger);
    fireEvent.pointerDown(overlay, { ...finger, isPrimary: false, pointerId: 2, clientX: 300 });
    fireEvent.pointerUp(overlay, { ...finger, isPrimary: false, pointerId: 2, clientX: 300 });
    fireEvent.pointerUp(overlay, finger);

    fireEvent.pointerDown(overlay, finger);
    fireEvent.pointerDown(document.body, { ...finger, isPrimary: false, pointerId: 2, clientY: 700 });
    fireEvent.pointerUp(document.body, { ...finger, isPrimary: false, pointerId: 2, clientY: 700 });
    fireEvent.pointerUp(overlay, finger);

    fireEvent.pointerDown(overlay, finger);
    fireEvent.pointerCancel(overlay, finger);
    fireEvent.pointerUp(overlay, finger);

    expect(dispatch.mock.calls.filter(([action]) => action.type === "OPTIMISTIC_NODE_ADDED")).toEqual([]);
  });

  it("leaves a mouse click alone", () => {
    const { dispatch, pin, tempId } = placeNode("mouse");

    fireEvent.click(pin, { clientX: 196, clientY: 251, detail: 1 });

    expect(dispatch).toHaveBeenCalledWith({ type: "POPUP_CLOSED", pinId: tempId });
  });
});

describe("swallowTapClickOnPlacedNode", () => {
  function nodeElement() {
    const el = document.createElement("div");
    el.setAttribute("data-pin-id", "n1");
    document.body.appendChild(el);
    return el;
  }

  it("lets a click far from the press through, and then disarms", () => {
    const el = nodeElement();
    const seen = vi.fn();
    el.addEventListener("click", seen);
    swallowTapClickOnPlacedNode({ clientX: 100, clientY: 100 });

    fireEvent.click(el, { clientX: 160, clientY: 100 });
    fireEvent.click(el, { clientX: 100, clientY: 100 });

    expect(seen).toHaveBeenCalledTimes(2);
    el.remove();
  });

  it("lets a click through once the window has passed", () => {
    vi.useFakeTimers();
    const el = nodeElement();
    const seen = vi.fn();
    el.addEventListener("click", seen);
    swallowTapClickOnPlacedNode({ clientX: 100, clientY: 100 });

    vi.advanceTimersByTime(PLACED_NODE_TAP_CLICK_MS + 1);
    fireEvent.click(el, { clientX: 100, clientY: 100 });

    expect(seen).toHaveBeenCalledTimes(1);
    el.remove();
  });

  it("only swallows a click on a Node", () => {
    const other = document.createElement("button");
    document.body.appendChild(other);
    const seen = vi.fn();
    other.addEventListener("click", seen);
    swallowTapClickOnPlacedNode({ clientX: 100, clientY: 100 });

    fireEvent.click(other, { clientX: 100, clientY: 100 });

    expect(seen).toHaveBeenCalledTimes(1);
    other.remove();
  });
});

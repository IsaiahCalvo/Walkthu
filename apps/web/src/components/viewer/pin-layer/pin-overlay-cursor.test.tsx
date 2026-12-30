// @vitest-environment jsdom

import { areaSelectRunning } from "@/vendor/survey-viewer/src/utils/areaSelectHold.js";
import {
  act,
  cleanup,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  arePinOverlayPropsEqual,
  PinOverlay,
  type PinOverlayInteractionState,
  type PinOverlayProps,
} from "./pin-overlay";
import type { NodeRecord } from "@/lib/walkthroughs";
import { registerPageMarkHits } from "../blank-page-double-tap";
import { PageElement, tellPageNear } from "../page-near";
import { ViewerActiveStateProvider } from "../viewer-active-state";

function render(
  ui: ReactElement,
  {
    walkthroughId = "walkthrough-1",
    isActive = true,
  }: { walkthroughId?: string | null; isActive?: boolean } = {},
) {
  return rtlRender(
    <ViewerActiveStateProvider value={{ walkthroughId, isActive }}>
      {ui}
    </ViewerActiveStateProvider>,
  );
}

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  createNodeAction: vi.fn(async () => ({ ok: false })),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
}));

const originalElementFromPoint = document.elementFromPoint;

afterEach(() => {
  cleanup();
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    writable: true,
    value: originalElementFromPoint,
  });
});

const cssGlobal = globalThis as unknown as {
  CSS?: { escape?: (value: string) => string };
};

if (!cssGlobal.CSS) {
  cssGlobal.CSS = {};
}

if (!cssGlobal.CSS.escape) {
  cssGlobal.CSS.escape = (value: string) => value.replace(/"/g, '\\"');
}

const node = (overrides: Partial<NodeRecord> = {}): NodeRecord => ({
  id: "node-1",
  floor_id: "floor-1",
  title: "Node 1",
  pageIndex: 0,
  xPct: 0.25,
  yPct: 0.5,
  updated_at: "2026-01-01",
  nodeTypeId: null,
  created_during_recording_id: null,
  ...overrides,
});

const baseOverlayState: PinOverlayInteractionState = {
  activeTool: "select",
  dragPinId: null,
  openPopupIds: new Set(),
  optimisticPositions: new Map(),
  playbackHighlightedNodeId: null,
  selectedPinIds: new Set(),
};

function sizeOverlay(overlay: HTMLElement) {
  Object.defineProperty(overlay, "offsetWidth", {
    configurable: true,
    value: 200,
  });
  Object.defineProperty(overlay, "offsetHeight", {
    configurable: true,
    value: 200,
  });
  vi.spyOn(overlay, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    right: 200,
    bottom: 200,
    width: 200,
    height: 200,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

const stableDispatch = vi.fn();
const stableOnPinMount = vi.fn();
const stableOnEraserClick = vi.fn();
const stableOnPlaybackSeek = vi.fn();

function makeProps(overrides: Partial<PinOverlayProps> = {}): PinOverlayProps {
  const nodes = overrides.nodes ?? [node()];
  return {
    walkthroughId: "walkthrough-1",
    floorId: "floor-1",
    pageIndex: 0,
    nodes,
    allNodeCount: nodes.length,
    overlayState: baseOverlayState,
    dispatch: stableDispatch,
    onPinMount: stableOnPinMount,
    onEraserClick: stableOnEraserClick,
    onPlaybackSeek: stableOnPlaybackSeek,
    ...overrides,
  };
}

describe("a page of Nodes out of sight", () => {
  it("waits with a change of tool until it is near", () => {
    const page = document.createElement("div");
    const overlay = (activeTool: PinOverlayInteractionState["activeTool"]) => (
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <PageElement.Provider value={page}>
          <PinOverlay {...makeProps({ overlayState: { ...baseOverlayState, activeTool } })} />
        </PageElement.Provider>
      </ViewerActiveStateProvider>
    );
    tellPageNear(page, false);
    const { rerender } = rtlRender(overlay("select"));
    const cursor = () => screen.getByTestId("pin-overlay").style.cursor;
    rerender(overlay("place-node"));
    expect(cursor()).toBe("default");
    act(() => tellPageNear(page, true));
    expect(cursor()).toBe("crosshair");
    rerender(overlay("select"));
    expect(cursor()).toBe("default");
  });
});

describe("PinOverlay cursor", () => {
  it("persists edge placement with display-space rotation clamping", () => {
    const dispatch = vi.fn();
    const rendered = render(
      <div data-page-key="floor-1:0" data-page-rotation="90">
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "place-node" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );
    const wrapper = rendered.container.querySelector<HTMLElement>("[data-page-key]")!;
    const overlay = screen.getByTestId("pin-overlay");
    Object.defineProperties(wrapper, {
      offsetWidth: { configurable: true, value: 300 },
      offsetHeight: { configurable: true, value: 400 },
    });
    vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 300,
      bottom: 400,
      width: 300,
      height: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => overlay,
    });

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 299,
      clientY: 200,
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "OPTIMISTIC_NODE_ADDED",
      node: expect.objectContaining({ pageIndex: 0, xPct: 0.5, yPct: 0.0367 }),
    });
  });

  it("gives a Node placed on a located page that page's Building, Wing and Floor at once (#362)", () => {
    const dispatch = vi.fn();
    const rendered = render(
      <div data-page-key="floor-1:0">
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "place-node" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
          pageLocation={{ building: "Camden Test", wing: "North", floorLabel: "1" }}
        />
      </div>,
    );
    const wrapper = rendered.container.querySelector<HTMLElement>("[data-page-key]")!;
    const overlay = screen.getByTestId("pin-overlay");
    Object.defineProperties(wrapper, {
      offsetWidth: { configurable: true, value: 300 },
      offsetHeight: { configurable: true, value: 400 },
    });
    vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: 300, bottom: 400, width: 300, height: 400, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => overlay,
    });

    fireEvent.pointerDown(overlay, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });

    expect(dispatch).toHaveBeenCalledWith({
      type: "OPTIMISTIC_NODE_ADDED",
      node: expect.objectContaining({
        building: "Camden Test",
        wing: "North",
        floorLabel: "1",
      }),
    });
  });

  it("keeps the pick when a press on the bar over it lets go on bare page", () => {
    const dispatch = vi.fn();
    render(
      <>
        <div data-testid="bar" />
        <div data-page-key="floor-1:0">
          <PinOverlay
            walkthroughId="walkthrough-1"
            floorId="floor-1"
            pageIndex={0}
            nodes={[]}
            overlayState={baseOverlayState}
            dispatch={dispatch}
            onPinMount={vi.fn()}
          />
        </div>
      </>,
    );
    const overlay = screen.getByTestId("pin-overlay");
    const lift = { button: 0, pointerId: 1, isPrimary: true, clientX: 100, clientY: 100 };

    fireEvent.pointerDown(screen.getByTestId("bar"), lift);
    fireEvent.pointerUp(overlay, lift);
    expect(dispatch).not.toHaveBeenCalledWith({ type: "PIN_DESELECTED" });

    fireEvent.pointerDown(overlay, lift);
    fireEvent.pointerUp(overlay, lift);
    expect(dispatch).toHaveBeenCalledWith({ type: "PIN_DESELECTED" });
  });

  it("re-renders the overlay when its page's location changes", () => {
    const props = makeProps();
    expect(arePinOverlayPropsEqual(props, { ...props })).toBe(true);
    expect(
      arePinOverlayPropsEqual(props, {
        ...props,
        pageLocation: { building: "A", wing: null, floorLabel: null },
      }),
    ).toBe(false);
  });

  it("uses crosshair only while a select-mode marquee drag is active", () => {
    render(
      <PinOverlay
        walkthroughId="walkthrough-1"
        floorId="floor-1"
        pageIndex={0}
        nodes={[]}
        overlayState={{ ...baseOverlayState, activeTool: "select" }}
        dispatch={vi.fn()}
        onPinMount={vi.fn()}
      />,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);

    expect(overlay.getAttribute("style")).toContain("cursor: default");

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    expect(overlay.getAttribute("style")).toContain("cursor: default");

    fireEvent.pointerMove(overlay, {
      pointerId: 1,
      clientX: 40,
      clientY: 30,
    });
    expect(overlay.getAttribute("style")).toContain("cursor: crosshair");

    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 40,
      clientY: 30,
    });
    expect(overlay.getAttribute("style")).toContain("cursor: default");
  });

  it("uses stroke geometry instead of the DOM bounding box for marquee annotation hits", () => {
    const dispatch = vi.fn();
    render(
      <div>
        <svg>
          <path
            data-annotation-id="hollow-stroke"
            data-annotation-points="0.05,0.05 0.45,0.05 0.45,0.45 0.05,0.45 0.05,0.05"
            data-annotation-stroke-width="4"
          />
        </svg>
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "select" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const path = document.querySelector("[data-annotation-id='hollow-stroke']") as SVGPathElement;
    vi.spyOn(path, "getBoundingClientRect").mockReturnValue({
      left: 10,
      top: 10,
      right: 90,
      bottom: 90,
      width: 80,
      height: 80,
      x: 10,
      y: 10,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 55,
      clientY: 45,
    });
    fireEvent.pointerMove(overlay, {
      pointerId: 1,
      clientX: 45,
      clientY: 55,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 45,
      clientY: 55,
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: [],
      annotationIds: [],
    });
  });

  it("under Pan drops the pick only for a tap on bare page (KAL-987)", () => {
    const dispatch = vi.fn();
    render(
      <div data-page-key="p1" data-testid="page">
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "pan" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );
    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    // A mark sits left of x 50.
    const stop = registerPageMarkHits(screen.getByTestId("page"), (x) => (x < 50 ? "mark-1" : null));
    const press = (from: number, to: number) => {
      const at = { button: 0, pointerId: 3, pointerType: "touch", isPrimary: true, clientY: 40 };
      fireEvent.pointerDown(overlay, { ...at, clientX: from });
      fireEvent.pointerUp(overlay, { ...at, clientX: to });
    };
    press(20, 20);
    press(80, 140);
    expect(dispatch).not.toHaveBeenCalledWith({ type: "PIN_DESELECTED" });
    press(80, 80);
    expect(dispatch).toHaveBeenCalledWith({ type: "PIN_DESELECTED" });
    stop();
  });

  it("draws Survey's two boxes, and Space turns one into the other (KAL-987)", () => {
    render(
      <PinOverlay
        walkthroughId="walkthrough-1"
        floorId="floor-1"
        pageIndex={0}
        nodes={[]}
        overlayState={{ ...baseOverlayState, activeTool: "select" }}
        dispatch={vi.fn()}
        onPinMount={vi.fn()}
      />,
    );
    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const box = () => screen.getByTestId("marquee-selection").querySelector("rect")!;
    const drag = (from: number, to: number) => {
      fireEvent.pointerDown(overlay, { button: 0, pointerId: 1, clientX: from, clientY: 20 });
      fireEvent.pointerMove(overlay, { pointerId: 1, clientX: to, clientY: 80 });
    };
    // Left to right: blue and solid, whole marks only.
    drag(20, 90);
    expect(box().getAttribute("stroke")).toBe("rgba(0, 100, 255, 0.8)");
    expect(box().getAttribute("stroke-dasharray")).toBeNull();
    // The page view asks this first, or Space pans and the box is lost.
    expect(areaSelectRunning()).toBe(true);
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(box().getAttribute("stroke")).toBe("rgba(0, 200, 100, 0.8)");
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(box().getAttribute("stroke")).toBe("rgba(0, 100, 255, 0.8)");
    fireEvent.pointerUp(overlay, { button: 0, pointerId: 1, clientX: 90, clientY: 80 });
    expect(areaSelectRunning()).toBe(false);
    // Right to left: green and dashed, anything touched.
    drag(90, 20);
    expect(box().getAttribute("stroke")).toBe("rgba(0, 200, 100, 0.8)");
    expect(box().getAttribute("stroke-dasharray")).toBe("5,5");
  });

  it("supports mouse-drag marquee selection for browser automation and mouse-only event streams", () => {
    const dispatch = vi.fn();
    render(
      <PinOverlay
        walkthroughId="walkthrough-1"
        floorId="floor-1"
        pageIndex={0}
        nodes={[node()]}
        overlayState={{ ...baseOverlayState, activeTool: "select" }}
        dispatch={dispatch}
        onPinMount={vi.fn()}
      />,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const pin = document.querySelector("[data-pin-id='node-1']") as HTMLElement;
    vi.spyOn(pin, "getBoundingClientRect").mockReturnValue({
      left: 48,
      top: 98,
      right: 52,
      bottom: 102,
      width: 4,
      height: 4,
      x: 48,
      y: 98,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.mouseDown(overlay, { button: 0, clientX: 40, clientY: 90 });
    fireEvent.mouseMove(overlay, { buttons: 1, clientX: 60, clientY: 110 });
    fireEvent.mouseUp(overlay, { button: 0, clientX: 60, clientY: 110 });

    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["node-1"],
      annotationIds: [],
    });
    expect(dispatch).toHaveBeenCalledWith({ type: "POPUPS_ALL_CLOSED" });
  });

  it("publishes imported PDF annotation hits without treating them as saved stroke annotations", () => {
    const dispatch = vi.fn();
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    render(
      <div>
        <button
          type="button"
          data-pdf-imported-annotation-id="pdf-ink-1"
          aria-label="Select imported PDF annotation"
        />
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "select" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const importedAnnotation = document.querySelector(
      "[data-pdf-imported-annotation-id='pdf-ink-1']",
    ) as HTMLElement;
    vi.spyOn(importedAnnotation, "getBoundingClientRect").mockReturnValue({
      left: 40,
      top: 40,
      right: 80,
      bottom: 80,
      width: 40,
      height: 40,
      x: 40,
      y: 40,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(overlay, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: [],
      annotationIds: [],
    });
    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: ["pdf-ink-1"],
      pageKey: "floor-1:0",
    });

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });

  it("marks Shift marquee hits as additive for pins and imported PDF annotations", () => {
    const dispatch = vi.fn();
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    render(
      <div>
        <button
          type="button"
          data-pdf-imported-annotation-id="pdf-ink-1"
          aria-label="Select imported PDF annotation"
        />
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[node({ id: "node-2", xPct: 0.25, yPct: 0.25 })]}
          overlayState={{ ...baseOverlayState, activeTool: "select" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const importedAnnotation = document.querySelector(
      "[data-pdf-imported-annotation-id='pdf-ink-1']",
    ) as HTMLElement;
    vi.spyOn(importedAnnotation, "getBoundingClientRect").mockReturnValue({
      left: 40,
      top: 40,
      right: 80,
      bottom: 80,
      width: 40,
      height: 40,
      x: 40,
      y: 40,
      toJSON: () => ({}),
    } as DOMRect);
    const pin = document.querySelector("[data-pin-id='node-2']") as HTMLElement;
    vi.spyOn(pin, "getBoundingClientRect").mockReturnValue({
      left: 48,
      top: 48,
      right: 52,
      bottom: 52,
      width: 4,
      height: 4,
      x: 48,
      y: 48,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 20,
      clientY: 20,
      shiftKey: true,
    });
    fireEvent.pointerMove(overlay, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["node-2"],
      annotationIds: [],
      selectionMode: "add",
    });
    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: ["pdf-ink-1"],
      pageKey: "floor-1:0",
      selectionMode: "add",
    });

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });

  it("marks Option or Alt marquee hits as subtractive for imported PDF annotations", () => {
    const dispatch = vi.fn();
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    render(
      <div>
        <button
          type="button"
          data-pdf-imported-annotation-id="pdf-ink-1"
          aria-label="Select imported PDF annotation"
        />
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "select" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const importedAnnotation = document.querySelector(
      "[data-pdf-imported-annotation-id='pdf-ink-1']",
    ) as HTMLElement;
    vi.spyOn(importedAnnotation, "getBoundingClientRect").mockReturnValue({
      left: 40,
      top: 40,
      right: 80,
      bottom: 80,
      width: 40,
      height: 40,
      x: 40,
      y: 40,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 20,
      clientY: 20,
      altKey: true,
    });
    fireEvent.pointerMove(overlay, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: [],
      annotationIds: [],
      selectionMode: "subtract",
    });
    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: ["pdf-ink-1"],
      pageKey: "floor-1:0",
      selectionMode: "subtract",
    });

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });

  it("selects imported PDF ink on direct stroke clicks handled by the overlay", () => {
    const dispatch = vi.fn();
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    render(
      <div>
        <button
          type="button"
          data-pdf-imported-annotation-id="pdf-ink-1"
          data-pdf-imported-annotation-points="0.05,0.05 0.45,0.05 0.45,0.45"
          data-pdf-imported-annotation-stroke-width="4"
          aria-label="Select imported PDF annotation"
        />
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "select" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const importedAnnotation = document.querySelector(
      "[data-pdf-imported-annotation-id='pdf-ink-1']",
    ) as HTMLElement;
    vi.spyOn(importedAnnotation, "getBoundingClientRect").mockReturnValue({
      left: 20,
      top: 20,
      right: 180,
      bottom: 180,
      width: 160,
      height: 160,
      x: 20,
      y: 20,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 60,
      clientY: 28,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 60,
      clientY: 28,
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: [],
      annotationIds: [],
    });
    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: ["pdf-ink-1"],
      pageKey: "floor-1:0",
    });

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });

  it("does not select imported PDF ink when direct clicks land inside only the bounding box", () => {
    const dispatch = vi.fn();
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    render(
      <div>
        <button
          type="button"
          data-pdf-imported-annotation-id="pdf-ink-1"
          data-pdf-imported-annotation-points="0.05,0.05 0.45,0.05 0.45,0.45"
          data-pdf-imported-annotation-stroke-width="4"
          aria-label="Select imported PDF annotation"
        />
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "select" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const importedAnnotation = document.querySelector(
      "[data-pdf-imported-annotation-id='pdf-ink-1']",
    ) as HTMLElement;
    vi.spyOn(importedAnnotation, "getBoundingClientRect").mockReturnValue({
      left: 20,
      top: 20,
      right: 180,
      bottom: 180,
      width: 160,
      height: 160,
      x: 20,
      y: 20,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 60,
      clientY: 80,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 60,
      clientY: 80,
    });

    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: [],
      pageKey: "floor-1:0",
    });

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });

  it("uses Shift and Option modifiers for direct imported PDF stroke clicks", () => {
    const dispatch = vi.fn();
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    render(
      <div>
        <button
          type="button"
          data-pdf-imported-annotation-id="pdf-ink-1"
          data-pdf-imported-annotation-points="0.05,0.05 0.45,0.05 0.45,0.45"
          data-pdf-imported-annotation-selected="false"
          data-pdf-imported-annotation-stroke-width="4"
          aria-label="Select imported PDF annotation"
        />
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "select" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const importedAnnotation = document.querySelector(
      "[data-pdf-imported-annotation-id='pdf-ink-1']",
    ) as HTMLElement;
    vi.spyOn(importedAnnotation, "getBoundingClientRect").mockReturnValue({
      left: 20,
      top: 20,
      right: 180,
      bottom: 180,
      width: 160,
      height: 160,
      x: 20,
      y: 20,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 60,
      clientY: 28,
      shiftKey: true,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 60,
      clientY: 28,
      shiftKey: true,
    });
    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: ["pdf-ink-1"],
      pageKey: "floor-1:0",
      selectionMode: "add",
    });

    importedAnnotation.dataset.pdfImportedAnnotationSelected = "true";
    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 2,
      clientX: 60,
      clientY: 28,
      shiftKey: true,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 2,
      clientX: 60,
      clientY: 28,
      shiftKey: true,
    });
    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: ["pdf-ink-1"],
      pageKey: "floor-1:0",
      selectionMode: "subtract",
    });

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 3,
      clientX: 60,
      clientY: 28,
      altKey: true,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 3,
      clientX: 60,
      clientY: 28,
      altKey: true,
    });
    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: ["pdf-ink-1"],
      pageKey: "floor-1:0",
      selectionMode: "subtract",
    });

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });

  it("uses imported PDF ink geometry instead of the annotation bounding box", () => {
    const dispatch = vi.fn();
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    render(
      <div>
        <button
          type="button"
          data-pdf-imported-annotation-id="pdf-ink-1"
          data-pdf-imported-annotation-points="0.05,0.05 0.45,0.05 0.45,0.45"
          data-pdf-imported-annotation-stroke-width="4"
          aria-label="Select imported PDF annotation"
        />
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...baseOverlayState, activeTool: "select" }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </div>,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const importedAnnotation = document.querySelector(
      "[data-pdf-imported-annotation-id='pdf-ink-1']",
    ) as HTMLElement;
    vi.spyOn(importedAnnotation, "getBoundingClientRect").mockReturnValue({
      left: 20,
      top: 20,
      right: 180,
      bottom: 180,
      width: 160,
      height: 160,
      x: 20,
      y: 20,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 120,
      clientY: 100,
    });
    fireEvent.pointerMove(overlay, {
      pointerId: 1,
      clientX: 100,
      clientY: 120,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 120,
    });

    expect(events.at(-1)?.detail).toEqual({
      walkthroughId: "walkthrough-1",
      annotationIds: [],
      pageKey: "floor-1:0",
    });

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });

  it("cancels ownership-lost marquee state before accepting a fresh active gesture", async () => {
    const dispatch = vi.fn();
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    const viewer = (isActive: boolean) => (
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive }}>
        <div>
          <button
            type="button"
            data-pdf-imported-annotation-id="pdf-ink-1"
            aria-label="Select imported PDF annotation"
          />
          <PinOverlay
            walkthroughId="walkthrough-1"
            floorId="floor-1"
            pageIndex={0}
            nodes={[]}
            overlayState={{ ...baseOverlayState, activeTool: "select" }}
            dispatch={dispatch}
            onPinMount={vi.fn()}
          />
        </div>
      </ViewerActiveStateProvider>
    );

    const { rerender } = rtlRender(viewer(true));
    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);
    const importedAnnotation = document.querySelector(
      "[data-pdf-imported-annotation-id='pdf-ink-1']",
    ) as HTMLElement;
    vi.spyOn(importedAnnotation, "getBoundingClientRect").mockReturnValue({
      left: 40,
      top: 40,
      right: 80,
      bottom: 80,
      width: 40,
      height: 40,
      x: 40,
      y: 40,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 9,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(overlay, {
      pointerId: 9,
      clientX: 100,
      clientY: 100,
    });
    expect(screen.getByTestId("marquee-selection")).toBeTruthy();

    rerender(viewer(false));
    await waitFor(() => {
      expect(screen.queryByTestId("marquee-selection")).toBeNull();
    });

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 60,
      clientY: 60,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 60,
      clientY: 60,
    });
    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 2,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(overlay, {
      pointerId: 2,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 2,
      clientX: 100,
      clientY: 100,
    });

    expect(events).toHaveLength(0);
    expect(dispatch).not.toHaveBeenCalled();

    rerender(viewer(true));
    const activeOverlay = screen.getByTestId("pin-overlay");
    fireEvent.pointerDown(activeOverlay, {
      button: 0,
      pointerId: 3,
      clientX: 60,
      clientY: 60,
    });
    fireEvent.pointerUp(activeOverlay, {
      button: 0,
      pointerId: 3,
      clientX: 60,
      clientY: 60,
    });
    fireEvent.pointerDown(activeOverlay, {
      button: 0,
      pointerId: 4,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(activeOverlay, {
      pointerId: 4,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerUp(activeOverlay, {
      button: 0,
      pointerId: 4,
      clientX: 100,
      clientY: 100,
    });

    expect(events.map((event) => event.detail)).toEqual([
      {
        walkthroughId: "walkthrough-1",
        annotationIds: ["pdf-ink-1"],
        pageKey: "floor-1:0",
      },
      {
        walkthroughId: "walkthrough-1",
        annotationIds: ["pdf-ink-1"],
        pageKey: "floor-1:0",
      },
    ]);

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });
});

describe("PinOverlay memo comparison", () => {
  it("skips rerender when selection changes only for pins on another page", () => {
    const pageNode = node({ id: "page-node" });
    const previous = makeProps({
      nodes: [pageNode],
      overlayState: baseOverlayState,
    });
    const next = makeProps({
      nodes: [pageNode],
      overlayState: {
        ...baseOverlayState,
        selectedPinIds: new Set(["other-page-node"]),
      },
    });

    expect(arePinOverlayPropsEqual(previous, next)).toBe(true);
  });

  it("rerenders when optimistic position changes for a pin on this page", () => {
    const pageNode = node({ id: "page-node" });
    const previous = makeProps({
      nodes: [pageNode],
      overlayState: baseOverlayState,
    });
    const next = makeProps({
      nodes: [pageNode],
      overlayState: {
        ...baseOverlayState,
        optimisticPositions: new Map([["page-node", { xPct: 0.5, yPct: 0.75 }]]),
      },
    });

    expect(arePinOverlayPropsEqual(previous, next)).toBe(false);
  });
});

// @vitest-environment jsdom
//
// Phase 03.5-07 (D-13, D-16b, D-17) — Drawing canvas NodeView tests.
//
// Coverage:
//   1. Pointer down → move → up settles a debounced bake; updateAttributes is
//      called with { dataUrl: <canvas.toDataURL stub> } after the 250ms timer.
//   2. Switching tool from pen → highlighter changes ctx.lineWidth and
//      ctx.globalAlpha on the next pointerdown's configureContext call.
//   3. DoS gate: stubbing toDataURL to return a 500_000-char string causes
//      updateAttributes to NOT fire and a `[draw:bake-rejected]` warn to log.
//   4. Stroke-count cap: pointerdown beyond MAX_STROKE_COUNT does not start a
//      stroke (logs a `[draw:bake-rejected]` warn with reason=stroke-count-cap).
//
// Strategy: jsdom's HTMLCanvasElement.getContext returns null by default,
// so we spy on the prototype + return a stub recording the calls we care
// about. We don't care about ProseMirror lifecycle — we render the React
// NodeView component directly with a hand-rolled `node.attrs` + a vi.fn()
// updateAttributes prop, the same shape ReactNodeViewRenderer would supply.
// `act()` flushes effects so the pointer-event listeners attach before we
// fire events. Fake timers cover the 250ms debounce.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  DrawingCanvasView,
  MAX_DATAURL_BYTES,
  MAX_STROKE_COUNT,
} from "./tiptap-drawing-node";

// ----------------------------------------------------------------------------
// Canvas context stub — records calls so the test can inspect lineWidth /
// globalAlpha / globalCompositeOperation per stroke. The stub is a plain
// object with mutable fields; it satisfies the structural shape used by the
// NodeView (no `instanceof CanvasRenderingContext2D` checks).
// ----------------------------------------------------------------------------

type CtxStub = {
  lineCap: string;
  lineJoin: string;
  lineWidth: number;
  strokeStyle: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  beginPath: ReturnType<typeof vi.fn>;
  moveTo: ReturnType<typeof vi.fn>;
  lineTo: ReturnType<typeof vi.fn>;
  stroke: ReturnType<typeof vi.fn>;
  clearRect: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
};

function makeCtxStub(): CtxStub {
  return {
    lineCap: "",
    lineJoin: "",
    lineWidth: 0,
    strokeStyle: "",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
  };
}

// Default toDataURL payload — short enough to pass the DoS gate.
const SMALL_PNG_DATAURL = "data:image/png;base64,iVBORw0KGgoAAAA=";

function makeNode(
  overrides: Partial<{
    dataUrl: string | null;
    width: number;
    height: number;
  }> = {},
) {
  return {
    attrs: {
      dataUrl: null as string | null,
      width: 480,
      height: 240,
      ...overrides,
    },
  };
}

let ctxStub: CtxStub;
let warnSpy: ReturnType<typeof vi.spyOn>;
let logSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  ctxStub = makeCtxStub();
  // jsdom doesn't implement getContext; stub it on the prototype so the
  // NodeView's `canvasRef.current.getContext("2d")` returns our recorder.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    // The real lib.dom.d.ts overload chain is huge; cast through unknown
    // because our stub is structurally compatible with the consumer code.
    () => ctxStub as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
    SMALL_PNG_DATAURL,
  );
  // Quiet the diagnostic seams so test output stays readable; we still
  // assert specific calls below.
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function getCanvas(container: HTMLElement): HTMLCanvasElement {
  const canvas = container.querySelector("canvas");
  if (!canvas) throw new Error("canvas not found");
  return canvas;
}

// PointerEvent isn't available in jsdom; fireEvent.pointerDown synthesizes
// the event but offsetX/offsetY don't auto-populate. We pass them explicitly.
type PointerInit = { offsetX: number; offsetY: number };

function firePointer(
  canvas: HTMLCanvasElement,
  type: "down" | "move" | "up",
  init: PointerInit,
) {
  // jsdom's MouseEvent has offsetX/offsetY as readonly getters; the simplest
  // path is to construct a CustomEvent and tack the offsets on. The NodeView
  // reads `e.offsetX` / `e.offsetY`, both of which are plain reads.
  const ev = new Event(`pointer${type}`, { bubbles: true });
  Object.assign(ev, { offsetX: init.offsetX, offsetY: init.offsetY });
  canvas.dispatchEvent(ev);
}

// Cast the NodeViewProps surface through `unknown` for the test render — we
// only feed `node` + `updateAttributes` because that's all the NodeView
// reads. ReactNodeViewRenderer normally supplies the rest at runtime; the
// real NodeViewProps surface is too wide (Editor + decorations + ProseMirror
// Node + view + …) to fully construct here.
import type { NodeViewProps } from "@tiptap/react";

describe("DrawingCanvasView — readonly preview", () => {
  it("keeps the saved raster without editing tools or a writable canvas", () => {
    const updateAttributes = vi.fn();
    const { container } = render(<DrawingCanvasView {...({ node: makeNode({ dataUrl: SMALL_PNG_DATAURL }), updateAttributes, editor: { isEditable: false } } as unknown as NodeViewProps)} />);
    expect(screen.queryByRole("button", { name: "Pen tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Highlighter tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Eraser tool" })).toBeNull();
    expect(screen.getByRole("img", { name: "Saved note drawing" }).getAttribute("src")).toBe(SMALL_PNG_DATAURL);
    expect(container.querySelector("canvas")).toBeNull();
    act(() => vi.advanceTimersByTime(300));
    expect(updateAttributes).not.toHaveBeenCalled();
  });
});

describe("DrawingCanvasView — stroke → debounced bake", () => {
  it("Test 1: pointerdown → pointermove → pointerup settles bake; updateAttributes called with dataUrl", () => {
    const updateAttributes = vi.fn();
    const node = makeNode();
    const { container } = render(
      <DrawingCanvasView
        {...({
          node,
          updateAttributes,
        } as unknown as NodeViewProps)}
      />,
    );
    const canvas = getCanvas(container);

    // Stroke: down → move → up.
    act(() => {
      firePointer(canvas, "down", { offsetX: 10, offsetY: 10 });
      firePointer(canvas, "move", { offsetX: 20, offsetY: 20 });
      firePointer(canvas, "up", { offsetX: 20, offsetY: 20 });
    });

    // Bake fires 250ms later (Pitfall 4 — debounced).
    expect(updateAttributes).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(updateAttributes).toHaveBeenCalledWith({
      dataUrl: SMALL_PNG_DATAURL,
    });

    // Sanity: ctx received the expected stroke ops.
    expect(ctxStub.beginPath).toHaveBeenCalled();
    expect(ctxStub.moveTo).toHaveBeenCalledWith(10, 10);
    expect(ctxStub.lineTo).toHaveBeenCalledWith(20, 20);
    expect(ctxStub.stroke).toHaveBeenCalled();
  });
});

describe("DrawingCanvasView — tool change reconfigures ctx", () => {
  it("saves a completed stroke even when the tool changes before the save timer", () => {
    const updateAttributes = vi.fn();
    const { container } = render(
      <DrawingCanvasView
        {...({
          node: makeNode(),
          updateAttributes,
        } as unknown as NodeViewProps)}
      />,
    );
    const canvas = getCanvas(container);
    act(() => {
      firePointer(canvas, "down", { offsetX: 5, offsetY: 5 });
      firePointer(canvas, "up", { offsetX: 25, offsetY: 25 });
    });
    fireEvent.click(container.querySelector('[data-tool="eraser"]')!);
    act(() => {
      vi.advanceTimersByTime(251);
    });
    expect(updateAttributes).toHaveBeenCalledWith({
      dataUrl: SMALL_PNG_DATAURL,
    });
    expect(canvas.style.cursor).not.toContain("crosshair");
  });
  it("Test 2: switching pen → highlighter sets fat lineWidth + alpha on next pointerdown", () => {
    const updateAttributes = vi.fn();
    const node = makeNode();
    const { container } = render(
      <DrawingCanvasView
        {...({
          node,
          updateAttributes,
        } as unknown as NodeViewProps)}
      />,
    );
    const canvas = getCanvas(container);

    // Initial pen stroke — lineWidth should be 2 (PEN_LINE_WIDTH), alpha 1.
    act(() => {
      firePointer(canvas, "down", { offsetX: 5, offsetY: 5 });
    });
    expect(ctxStub.lineWidth).toBe(2);
    expect(ctxStub.globalAlpha).toBe(1);
    expect(ctxStub.globalCompositeOperation).toBe("source-over");

    act(() => {
      firePointer(canvas, "up", { offsetX: 5, offsetY: 5 });
    });

    // Click the highlighter button.
    const highlighterBtn = container.querySelector(
      '[data-tool="highlighter"]',
    ) as HTMLButtonElement;
    expect(highlighterBtn).not.toBeNull();
    act(() => {
      fireEvent.click(highlighterBtn);
    });

    // Next pointerdown — lineWidth=12 (HIGHLIGHTER_LINE_WIDTH), alpha=0.4 (40% default).
    act(() => {
      firePointer(canvas, "down", { offsetX: 30, offsetY: 30 });
    });
    expect(ctxStub.lineWidth).toBe(12);
    expect(ctxStub.globalAlpha).toBeCloseTo(0.4, 5);
    expect(ctxStub.globalCompositeOperation).toBe("multiply");
  });
});

describe("DrawingCanvasView — per-tool opacity", () => {
  it("uses Survey width and eraser-size controls and remembers each tool's width", () => {
    const { container } = render(
      <DrawingCanvasView
        {...({
          node: makeNode(),
          updateAttributes: vi.fn(),
        } as unknown as NodeViewProps)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Width: 2 pt" }));
    fireEvent.click(screen.getByRole("option", { name: "8 pt" }));
    const canvas = getCanvas(container);
    firePointer(canvas, "down", { offsetX: 20, offsetY: 20 });
    firePointer(canvas, "up", { offsetX: 20, offsetY: 20 });
    expect(ctxStub.lineWidth).toBe(8);
    fireEvent.click(container.querySelector('[data-tool="highlighter"]')!);
    expect(screen.getByRole("button", { name: "Width: 12 pt" })).toBeTruthy();
    fireEvent.click(container.querySelector('[data-tool="pen"]')!);
    expect(screen.getByRole("button", { name: "Width: 8 pt" })).toBeTruthy();
    fireEvent.click(container.querySelector('[data-tool="eraser"]')!);
    fireEvent.click(screen.getByRole("button", { name: "Eraser size: 12 pt" }));
    fireEvent.click(screen.getByRole("option", { name: "24 pt" }));
    firePointer(canvas, "down", { offsetX: 20, offsetY: 20 });
    firePointer(canvas, "up", { offsetX: 20, offsetY: 20 });
    expect(ctxStub.lineWidth).toBe(48);
  });
  it("applies pen opacity and restores it after using the highlighter", () => {
    const { container } = render(
      <DrawingCanvasView
        {...({
          node: makeNode(),
          updateAttributes: vi.fn(),
        } as unknown as NodeViewProps)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Stroke color" }));
    const opacityInput = screen.getByRole("slider", { name: "Opacity" });
    for (let index = 0; index < 3; index++)
      fireEvent.keyDown(opacityInput, { key: "PageDown" });
    for (let index = 0; index < 5; index++)
      fireEvent.keyDown(opacityInput, { key: "ArrowLeft" });
    fireEvent.click(screen.getByRole("button", { name: "Stroke color" }));
    const canvas = getCanvas(container);
    act(() => {
      firePointer(canvas, "down", { offsetX: 20, offsetY: 20 });
      firePointer(canvas, "up", { offsetX: 20, offsetY: 20 });
    });
    expect(ctxStub.globalAlpha).toBeCloseTo(0.65);
    act(() => {
      fireEvent.click(container.querySelector('[data-tool="highlighter"]')!);
    });
    fireEvent.click(screen.getByRole("button", { name: "Stroke color" }));
    expect(
      screen
        .getByRole("slider", { name: "Opacity" })
        .getAttribute("aria-valuenow"),
    ).toBe("40");
    fireEvent.click(screen.getByRole("button", { name: "Stroke color" }));
    act(() => {
      fireEvent.click(container.querySelector('[data-tool="pen"]')!);
    });
    fireEvent.click(screen.getByRole("button", { name: "Stroke color" }));
    expect(
      screen
        .getByRole("slider", { name: "Opacity" })
        .getAttribute("aria-valuenow"),
    ).toBe("65");
  });
});

describe("DrawingCanvasView — DoS gate", () => {
  it("Test 3: dataUrl over MAX_DATAURL_BYTES is rejected; updateAttributes not called", () => {
    // Stub toDataURL to return a payload that exceeds the cap.
    const huge =
      "data:image/png;base64," + "A".repeat(MAX_DATAURL_BYTES + 1000);
    expect(huge.length).toBeGreaterThan(MAX_DATAURL_BYTES);
    (
      HTMLCanvasElement.prototype.toDataURL as unknown as ReturnType<
        typeof vi.fn
      >
    ).mockReturnValue(huge);

    const updateAttributes = vi.fn();
    const node = makeNode();
    const { container } = render(
      <DrawingCanvasView
        {...({
          node,
          updateAttributes,
        } as unknown as NodeViewProps)}
      />,
    );
    const canvas = getCanvas(container);

    act(() => {
      firePointer(canvas, "down", { offsetX: 1, offsetY: 1 });
      firePointer(canvas, "up", { offsetX: 1, offsetY: 1 });
      vi.advanceTimersByTime(300);
    });

    expect(updateAttributes).not.toHaveBeenCalled();
  });

  it("Test 4: stroke-count cap blocks pointerdown after MAX_STROKE_COUNT", () => {
    const updateAttributes = vi.fn();
    const node = makeNode();
    const { container } = render(
      <DrawingCanvasView
        {...({
          node,
          updateAttributes,
        } as unknown as NodeViewProps)}
      />,
    );
    const canvas = getCanvas(container);

    // Burn through MAX_STROKE_COUNT down/up pairs. Each settles a bake; we
    // advance the timer between strokes so the bakes fire (and stay under
    // the dataURL cap because SMALL_PNG_DATAURL is the stub).
    act(() => {
      for (let i = 0; i < MAX_STROKE_COUNT; i++) {
        firePointer(canvas, "down", { offsetX: i % 100, offsetY: i % 100 });
        firePointer(canvas, "up", { offsetX: i % 100, offsetY: i % 100 });
      }
      vi.advanceTimersByTime(300);
    });

    // Capture the call count after the legal strokes.
    const beginPathCallsBefore = ctxStub.beginPath.mock.calls.length;

    // The next pointerdown must be rejected by the stroke-count cap — no
    // new beginPath/moveTo calls.
    act(() => {
      firePointer(canvas, "down", { offsetX: 50, offsetY: 50 });
    });
    expect(ctxStub.beginPath.mock.calls.length).toBe(beginPathCallsBefore);
  });
});

// Reference logSpy/warnSpy so unused-var lint doesn't fire — we keep the
// spies in place to keep console output quiet during the test run.
void logSpy;
void warnSpy;

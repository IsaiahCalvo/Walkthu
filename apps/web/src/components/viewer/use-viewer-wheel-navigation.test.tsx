// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useViewerWheelNavigation } from "./use-viewer-wheel-navigation";
import type { ViewerTransform } from "./viewer-transform";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Harness({ scroll, onMove, stepPage }: {
  scroll: "down" | "across" | "paged";
  onMove: (next: ViewerTransform) => void;
  stepPage?: (delta: number) => void;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const transformRef = useRef<ViewerTransform>({ tx: 0, ty: 0, scale: 1 });
  useViewerWheelNavigation({
    viewportRef,
    transformRef,
    viewportSizeRef: useRef({ w: 100, h: 100 }),
    layerNaturalRef: useRef({ w: 5000, h: 5000 }),
    panFrameMonitorRef: useRef({ rafId: null, idleTimer: null, lastAt: 0, worstFrameMs: 0 }),
    zoomPerfRef: useRef({ lastAt: 0, lastScale: 1 }),
    scrollPerfRef: useRef({ lastAt: 0 }),
    applyLiveTransform: onMove,
    stepPage,
    startPanFrameMonitor: () => {},
    setZoomMode: () => {},
    notifyViewerInteraction: () => {},
  });
  return (
    <div ref={viewportRef} data-testid="viewport">
      <div data-page-scroll={scroll} />
    </div>
  );
}

function wheel(el: Element, init: WheelEventInit) {
  el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }));
}

describe("wheel pan (Nightly suite-match Scroll)", () => {
  it("Down: a plain wheel moves up and down", () => {
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      fn(0);
      return 1;
    });
    const onMove = vi.fn();
    const { getByTestId } = render(<Harness scroll="down" onMove={onMove} />);
    wheel(getByTestId("viewport"), { deltaY: 40 });
    const next = onMove.mock.calls.at(-1)?.[0] as ViewerTransform;
    expect(next.tx).toBe(0);
    expect(next.ty).toBeLessThan(0);
  });

  it("Across: a plain mouse wheel moves along the row", () => {
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      fn(0);
      return 1;
    });
    const onMove = vi.fn();
    const { getByTestId } = render(<Harness scroll="across" onMove={onMove} />);
    wheel(getByTestId("viewport"), { deltaY: 40 });
    const next = onMove.mock.calls.at(-1)?.[0] as ViewerTransform;
    expect(next.ty).toBe(0);
    expect(next.tx).toBeLessThan(0);
  });

  it("Page by page: one wheel burst steps once, in either direction", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    const onMove = vi.fn();
    const stepPage = vi.fn();
    const { getByTestId } = render(<Harness scroll="paged" onMove={onMove} stepPage={stepPage} />);
    const viewport = getByTestId("viewport");
    wheel(viewport, { deltaY: 40 });
    now.mockReturnValue(50);
    wheel(viewport, { deltaY: 20 });
    now.mockReturnValue(300);
    wheel(viewport, { deltaX: -40 });
    expect(stepPage.mock.calls).toEqual([[1], [-1]]);
    expect(onMove).not.toHaveBeenCalled();
    now.mockRestore();
  });

});

describe("touchpad scroll (Survey's rails and 1:1 speed, KAL-953)", () => {
  it("moves the page 1:1 and keeps a near-straight swipe exactly straight", () => {
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      fn(0);
      return 1;
    });
    const onMove = vi.fn();
    const { getByTestId } = render(<Harness scroll="down" onMove={onMove} />);
    for (let i = 0; i < 5; i += 1) {
      wheel(getByTestId("viewport"), { deltaY: 10, deltaX: 2 });
      const next = onMove.mock.calls.at(-1)?.[0] as ViewerTransform;
      expect(next.tx).toBe(0);
      expect(next.ty).toBe(-10);
    }
  });

  it("lets a clearly diagonal swipe move across too", () => {
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      fn(0);
      return 1;
    });
    const onMove = vi.fn();
    const { getByTestId } = render(<Harness scroll="down" onMove={onMove} />);
    for (let i = 0; i < 3; i += 1) wheel(getByTestId("viewport"), { deltaY: 10, deltaX: 10 });
    const next = onMove.mock.calls.at(-1)?.[0] as ViewerTransform;
    expect(next.tx).toBe(-10);
    expect(next.ty).toBe(-10);
  });
});

function LiveHarness({ onMove }: { onMove: (next: ViewerTransform) => void }) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const transformRef = useRef<ViewerTransform>({ tx: 0, ty: 0, scale: 1 });
  useViewerWheelNavigation({
    viewportRef,
    transformRef,
    viewportSizeRef: useRef({ w: 800, h: 600 }),
    layerNaturalRef: useRef({ w: 400, h: 5000 }),
    panFrameMonitorRef: useRef({ rafId: null, idleTimer: null, lastAt: 0, worstFrameMs: 0 }),
    zoomPerfRef: useRef({ lastAt: 0, lastScale: 1 }),
    scrollPerfRef: useRef({ lastAt: 0 }),
    applyLiveTransform: (next) => {
      transformRef.current = next;
      onMove(next);
    },
    startPanFrameMonitor: () => {},
    setZoomMode: () => {},
    notifyViewerInteraction: () => {},
  });
  return <div ref={viewportRef} data-testid="viewport"><div data-page-scroll="down" /></div>;
}

describe("desk edge bounce (Survey's createWheelOverscroll, KAL-953)", () => {
  it("stretches a touchpad push past the top and springs home", () => {
    let frames: FrameRequestCallback[] = [];
    let clock = 0;
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frames.push(fn); return frames.length; });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    const paint = (ms = 16) => { clock += ms; const due = frames; frames = []; due.forEach((fn) => fn(clock)); };
    const moves: ViewerTransform[] = [];
    const { getByTestId } = render(<LiveHarness onMove={(next) => moves.push(next)} />);
    // At the top already: every upward tick is past the edge.
    for (let i = 0; i < 10; i += 1) {
      wheel(getByTestId("viewport"), { deltaY: -8 });
      paint();
    }
    const peak = Math.max(...moves.map((m) => m.ty));
    expect(peak).toBeGreaterThan(0);
    // Under the 30% cap of the view.
    expect(peak).toBeLessThanOrEqual(600 * 0.3);
    // The fingers lift (no more ticks): it springs home within ~1.5 s
    // (the 400 ms watchdog lets go even without the idle timer).
    for (let i = 0; i < 120; i += 1) paint();
    expect(moves.at(-1)?.ty).toBe(0);
    vi.restoreAllMocks();
  });
});

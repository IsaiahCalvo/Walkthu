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

function Harness({ scroll, onMove }: { scroll: "down" | "across"; onMove: (next: ViewerTransform) => void }) {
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
});

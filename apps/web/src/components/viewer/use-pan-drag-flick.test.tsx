// @vitest-environment jsdom
// KAL-953: a Pan-tool mouse drag throws the same flick as a finger, as
// Survey's does (panMomentum.js: "It all has the same flick").

import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePanDrag } from "./use-pan-drag";
import { useViewerDragPan } from "./use-viewer-drag-pan";
import type { ViewerTransform } from "./viewer-transform";
import { flickLaunchSpeed } from "@/vendor/survey-viewer/src/utils/panMomentum";

let clock = 1000;
beforeEach(() => {
  clock = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Harness({ onPan, onRelease, onPress }: {
  onPan: (dx: number, dy: number) => void;
  onRelease: (vx: number, vy: number) => void;
  onPress: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanDrag(ref, true, onPan, onRelease, onPress);
  return <div ref={ref} data-testid="viewport" />;
}

function mouse(type: string, target: EventTarget, clientX: number, clientY: number) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY });
  Object.defineProperty(event, "timeStamp", { value: clock });
  target.dispatchEvent(event);
}

it("hands over Survey's launch speed when the button comes up mid-drag", () => {
  const onPan = vi.fn();
  const onRelease = vi.fn();
  const onPress = vi.fn();
  const view = render(<Harness onPan={onPan} onRelease={onRelease} onPress={onPress} />);
  const el = view.getByTestId("viewport");
  act(() => {
    mouse("mousedown", el, 100, 400);
    for (let i = 1; i <= 8; i += 1) {
      clock += 16;
      mouse("mousemove", window, 100, 400 - 2 * 16 * i); // 2 px/ms up
    }
    mouse("mouseup", window, 100, 400 - 2 * 16 * 8);
  });
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(onPan).toHaveBeenCalledTimes(8);
  const [vx, vy] = onRelease.mock.calls[0];
  expect(vx).toBe(0);
  expect(vy).toBeCloseTo(-flickLaunchSpeed(2), 6);
});

it("throws nothing from a drag that rested before letting go", () => {
  const onRelease = vi.fn();
  const view = render(<Harness onPan={() => {}} onRelease={onRelease} onPress={() => {}} />);
  const el = view.getByTestId("viewport");
  act(() => {
    mouse("mousedown", el, 100, 400);
    for (let i = 1; i <= 8; i += 1) {
      clock += 16;
      mouse("mousemove", window, 100, 400 - 32 * i);
    }
    clock += 200; // Survey's releaseIdleMs is 140
    mouse("mouseup", window, 100, 144);
  });
  expect(onRelease).toHaveBeenCalledWith(0, 0);
});

function DragHarness({ onMove }: { onMove: (next: ViewerTransform) => void }) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const transformRef = useRef<ViewerTransform>({ tx: 16, ty: 0, scale: 1 });
  useViewerDragPan({
    viewportRef,
    enabled: true,
    transformRef,
    viewportSizeRef: useRef({ w: 800, h: 600 }),
    layerNaturalRef: useRef({ w: 700, h: 5000 }),
    panFrameMonitorRef: useRef({ rafId: null, idleTimer: null, lastAt: 0, worstFrameMs: 0 }),
    scrollPerfRef: useRef({ lastAt: 0 }),
    applyLiveTransform: (next) => { transformRef.current = next; onMove(next); },
    startPanFrameMonitor: () => {},
    notifyViewerInteraction: () => {},
  });
  return <div ref={viewportRef} data-testid="drag-viewport" />;
}

it("stretches a mouse drag past the top and springs home, as Survey's does", () => {
  let frames: FrameRequestCallback[] = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((fn) => { frames.push(fn); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const moves: ViewerTransform[] = [];
  const view = render(<DragHarness onMove={(next) => moves.push(next)} />);
  const el = view.getByTestId("drag-viewport");
  act(() => {
    mouse("mousedown", el, 100, 100);
    for (let i = 1; i <= 10; i += 1) {
      clock += 100; // slow: no flick
      mouse("mousemove", window, 100, 100 + 20 * i);
    }
    clock += 200;
    mouse("mouseup", window, 100, 300);
  });
  // 200 px past the top shows iOS's rubber band of it.
  expect(moves.at(-1)?.ty).toBeCloseTo((1 - 1 / ((200 * 0.55) / 600 + 1)) * 600, 6);
  for (let i = 0; i < 80; i += 1) {
    clock += 16;
    const due = frames;
    frames = [];
    act(() => due.forEach((fn) => fn(clock)));
  }
  expect(moves.at(-1)?.ty).toBe(0);
});

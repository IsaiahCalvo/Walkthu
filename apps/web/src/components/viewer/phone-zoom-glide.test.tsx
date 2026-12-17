// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useViewerZoomControls } from "./use-viewer-zoom-controls";

const phone = vi.hoisted(() => ({ on: true }));
vi.mock("./use-phone-width", () => ({
  PHONE_WIDTH_QUERY: "(max-width: 599px)",
  isPhoneWidth: () => phone.on,
  usePhoneWidth: () => phone.on,
}));

let frames: Array<(now: number) => void> = [];
let clock = 0;

beforeEach(() => {
  phone.on = true;
  frames = [];
  clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function runFrames(ms: number, step = 16) {
  for (let t = 0; t < ms; t += step) {
    clock += step;
    const due = frames;
    frames = [];
    due.forEach((callback) => callback(clock));
  }
}

function setup() {
  const viewport = document.createElement("div");
  Object.defineProperty(viewport, "clientWidth", { value: 390 });
  Object.defineProperty(viewport, "clientHeight", { value: 700 });
  viewport.getBoundingClientRect = () => ({ top: 0, left: 0, right: 390, bottom: 700, width: 390, height: 700 }) as DOMRect;
  const transformRef = { current: { tx: 0, ty: 0, scale: 1 } };
  const calls: Array<{ scale: number; immediate: boolean }> = [];
  const applyLiveTransform = vi.fn((next: { tx: number; ty: number; scale: number }, options?: { immediate?: boolean }) => {
    transformRef.current = next;
    calls.push({ scale: next.scale, immediate: Boolean(options?.immediate) });
  });
  const { result } = renderHook(() =>
    useViewerZoomControls({
      viewportRef: { current: viewport },
      zoomLayerRef: { current: document.createElement("div") },
      activePageKey: null,
      transformRef,
      layerNaturalRef: { current: { w: 4000, h: 4000 } },
      zoomPerfRef: { current: { lastAt: 0, lastScale: 1 } },
      applyLiveTransform,
      setZoomMode: vi.fn(),
      notifyViewerInteraction: vi.fn(),
    }),
  );
  return { result, calls, transformRef };
}

describe("phone zoom steps glide, as Survey's phone does", () => {
  it("grows into each 1.25x step over a few frames, then lands it", () => {
    const { result, calls } = setup();
    act(() => result.current.onZoomIn());
    // Nothing jumps on the press itself: it only writes the view as it is
    // (a fresh copy, so a flick still gliding stops for it).
    expect(calls).toEqual([{ scale: 1, immediate: false }]);
    act(() => runFrames(300));
    expect(calls.length).toBeGreaterThan(4);
    expect(calls.slice(1, -1).every((call) => !call.immediate && call.scale > 1 && call.scale < 1.25)).toBe(true);
    expect(calls.at(-1)).toEqual({ scale: 1.25, immediate: true });
  });

  it("runs two quick presses together toward 1.25 x 1.25", () => {
    const { result, calls } = setup();
    act(() => result.current.onZoomIn());
    act(() => runFrames(48));
    act(() => result.current.onZoomIn());
    act(() => runFrames(400));
    const scales = calls.map((call) => call.scale);
    expect(scales.every((scale, index) => index === 0 || scale >= scales[index - 1])).toBe(true);
    expect(calls.at(-1)?.scale).toBeCloseTo(1.5625);
  });

  it("glides on a desk too, as Survey's does, to the desk's 1.2x", () => {
    phone.on = false;
    const { result, calls } = setup();
    act(() => result.current.onZoomIn());
    act(() => runFrames(400));
    expect(calls.length).toBeGreaterThan(2);
    expect(calls.at(-1)).toEqual({ scale: 1.2, immediate: true });
  });

  it("lands at once on a phone set to reduce motion", () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const { result, calls } = setup();
      act(() => result.current.onZoomIn());
      expect(calls).toEqual([{ scale: 1.25, immediate: true }]);
    } finally {
      window.matchMedia = original;
    }
  });
});

// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useViewerPanSpring } from "./use-viewer-pan-spring";
import type { ViewerTransform } from "./viewer-transform";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function fixture(reduced = false) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const viewport = document.createElement("div"), layer = document.createElement("div");
  layer.dataset.viewerZoomLayer = "";
  viewport.append(layer);
  Object.defineProperties(viewport, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  const transformRef = { current: { tx: 0, ty: 0, scale: 1 } as ViewerTransform };
  const applyLiveTransform = vi.fn((value: ViewerTransform) => { transformRef.current = value; });
  const hook = renderHook(() => useViewerPanSpring({ viewportRef: { current: viewport }, transformRef, layerNaturalRef: { current: { w: 1600, h: 1200 } }, applyLiveTransform }));
  return { ...hook, layer, transformRef, applyLiveTransform, frame: (now: number) => frame(now) };
}

describe("Survey pointer edge spring in the viewer", () => {
  it("resists outward travel, catches a return continuously, then lands on the edge", () => {
    const f = fixture();
    act(() => { f.result.current.start(); f.result.current.pan(200, 100); });
    const pulled = parseFloat(f.layer.style.getPropertyValue("--pan-edge-x"));
    expect(pulled).toBeGreaterThan(0);
    expect(pulled).toBeLessThan(200);
    expect(f.transformRef.current.tx).toBeCloseTo(0);
    act(() => { expect(f.result.current.release(0, 0)).toEqual({ vx: 0, vy: 0 }); });
    act(() => { f.result.current.start(); f.result.current.pan(0, 0); });
    expect(parseFloat(f.layer.style.getPropertyValue("--pan-edge-x"))).toBeCloseTo(pulled, -1);
    act(() => { f.result.current.release(0, 0); f.frame(performance.now() + 2000); });
    expect(f.layer.style.getPropertyValue("--pan-edge-x")).toBe("0px");
  });
  it("consumes the stretch before scrolling back inside the page", () => {
    const f = fixture();
    act(() => { f.result.current.start(); f.result.current.pan(100, 0); f.result.current.pan(-150, 0); });
    expect(f.transformRef.current.tx).toBe(-50);
    expect(f.layer.style.getPropertyValue("--pan-edge-x")).toBe("0px");
    act(() => { expect(f.result.current.release(-1, 0).vx).toBe(-1); });
  });
  it("leaves reduced-motion navigation to the clamped pan path", () => {
    const f = fixture(true);
    act(() => { f.result.current.start(); expect(f.result.current.pan(100, 0)).toBe(false); });
    expect(f.applyLiveTransform).not.toHaveBeenCalled();
  });
});

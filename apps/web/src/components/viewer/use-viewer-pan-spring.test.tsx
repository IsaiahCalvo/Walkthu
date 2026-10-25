// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useViewerPanSpring } from "./use-viewer-pan-spring";
import type { ViewerTransform } from "./viewer-transform";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function fixture(reduced = false, panel = false) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const viewport = document.createElement("div"), layer = document.createElement("div");
  layer.dataset.viewerZoomLayer = "";
  viewport.append(layer);
  Object.defineProperties(viewport, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  if(panel) {
    const root=document.createElement("div"),rail=document.createElement("aside");
    root.dataset.testid="walkthrough-viewer";rail.dataset.testid="floor-rail";
    root.append(viewport,rail);
    vi.spyOn(viewport,"getBoundingClientRect").mockReturnValue({left:0,right:800,top:0,bottom:600,width:800,height:600} as DOMRect);
    vi.spyOn(rail,"getBoundingClientRect").mockReturnValue({left:0,right:260,top:0,bottom:600,width:260,height:600} as DOMRect);
  }
  const transformRef = { current: { tx: panel ? 260 : 0, ty: 0, scale: 1 } as ViewerTransform };
  const applyLiveTransform = vi.fn((value: ViewerTransform) => { transformRef.current = value; });
  const hook = renderHook(() => useViewerPanSpring({ viewportRef: { current: viewport }, transformRef, layerNaturalRef: { current: { w: 1600, h: 1200 } }, applyLiveTransform }));
  return { ...hook, viewport, layer, transformRef, applyLiveTransform, frame: (now: number) => frame(now) };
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
  it("catches a horizontal return without a jump beside an open panel",()=>{
    const f=fixture(false,true);
    act(()=>{f.result.current.start();f.result.current.pan(200,0);});
    const pulled=parseFloat(f.layer.style.getPropertyValue("--pan-edge-x"));
    act(()=>{f.result.current.release(0,0);f.result.current.start();f.result.current.pan(0,0);});
    expect(parseFloat(f.layer.style.getPropertyValue("--pan-edge-x"))).toBeCloseTo(pulled,-1);
    expect(f.transformRef.current.tx).toBe(260);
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

it("pans and releases inside the format-row reserve using its scroll origin",()=>{
 const f=fixture(),root=document.createElement('div'),main=document.createElement('div');root.dataset.testid='walkthrough-viewer';main.className='survey-toolbar-main';main.style.cssText='height:36px;border-bottom:1px solid';root.append(main,f.viewport);document.body.append(root);f.transformRef.current.ty=37;
 act(()=>{f.result.current.start();f.result.current.pan(0,0);});expect(f.transformRef.current.ty).toBe(37);
 act(()=>f.result.current.pan(0,-20));expect(f.transformRef.current.ty).toBe(17);
 act(()=>{expect(f.result.current.release(0,-1).vy).toBe(-1);});root.remove();
});

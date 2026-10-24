// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { createViewerScrollSurface } from "./use-viewer-scroll-surface";
import { getViewportScrollbarAxis } from "./survey/utils/pdfViewportScrollbar";

function surface() {
  const viewport = document.createElement("div");
  Object.defineProperties(viewport, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  const transformRef = { current: { tx: -100, ty: -200, scale: 2 } };
  const applyLiveTransform = vi.fn((next) => { transformRef.current = next; });
  const scroll = createViewerScrollSurface({
    viewportRef: { current: viewport }, layerNaturalRef: { current: { w: 1000, h: 1500 } },
    transformRef, applyLiveTransform, notifyViewerInteraction: vi.fn(),
  });
  return { viewport, transformRef, scroll, applyLiveTransform };
}

describe("Survey viewport shuttle transform boundary", () => {
  it("keeps the fitted horizontal position when a scrollbar moves beside an open panel",()=>{
    const root=document.createElement("div"),viewport=document.createElement("div"),panel=document.createElement("aside");
    root.dataset.testid="walkthrough-viewer";panel.dataset.testid="floor-rail";root.append(viewport,panel);
    Object.defineProperties(viewport,{clientWidth:{value:1200},clientHeight:{value:800}});
    viewport.getBoundingClientRect=()=>({left:0,right:1200,top:0,bottom:800,width:1200,height:800} as DOMRect);
    panel.getBoundingClientRect=()=>({left:0,right:260,top:0,bottom:800,width:260,height:800} as DOMRect);
    const transformRef={current:{tx:280,ty:0,scale:0.9}};
    const scroll=createViewerScrollSurface({viewportRef:{current:viewport},layerNaturalRef:{current:{w:1000,h:1600}},transformRef,applyLiveTransform:next=>{transformRef.current=next},notifyViewerInteraction:vi.fn()});
    scroll.scrollTop=100;
    expect(transformRef.current).toEqual({tx:280,ty:-100,scale:0.9});
    transformRef.current={tx:260,ty:-100,scale:2};
    expect(scroll.scrollWidth).toBe(2260);
    scroll.scrollLeft=9999;
    expect(scroll.scrollLeft).toBe(1060);
  });

  it("drives both axes in screen pixels and clamps to the document extents", () => {
    const { scroll, transformRef } = surface();
    expect([scroll.scrollWidth, scroll.scrollHeight, scroll.scrollLeft, scroll.scrollTop]).toEqual([2000, 3000, 100, 200]);
    scroll.scrollTop = 9999;
    scroll.scrollLeft = 9999;
    expect(transformRef.current).toEqual({ tx: -1200, ty: -2400, scale: 2 });
    scroll.scrollTop = -500;
    expect(transformRef.current.ty).toBe(0);
    scroll.scrollTop = Number.NaN;
    expect(transformRef.current.ty).toBe(0);
  });

  it("removes fitting axes while retaining centered page geometry", () => {
    const { scroll, transformRef } = surface();
    transformRef.current = { tx: 300, ty: 150, scale: 0.2 };
    scroll.scrollLeft = 30;
    scroll.scrollTop = 30;
    expect(transformRef.current).toEqual({ tx: 300, ty: 150, scale: 0.2 });
    const axis = getViewportScrollbarAxis({ viewportSize: scroll.clientWidth, contentSize: scroll.scrollWidth, scrollOffset: scroll.scrollLeft, trackSize: 800 });
    expect(axis.maxScroll).toBe(0);
    expect(axis.travel).toBe(0);
  });

  it("forwards zoom wheel intent to the viewer and publishes scroll changes only to its subscribers", () => {
    const { scroll, viewport } = surface();
    const moved = vi.fn(), wheel = vi.fn();
    scroll.addEventListener("scroll", moved);
    viewport.addEventListener("wheel", wheel);
    scroll.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: -10 }));
    expect(wheel).toHaveBeenCalledOnce();
    expect(moved).not.toHaveBeenCalled();
    scroll.notify();
    expect(moved).toHaveBeenCalledOnce();
    scroll.removeEventListener("scroll", moved);
    scroll.notify();
    expect(moved).toHaveBeenCalledOnce();
  });
});

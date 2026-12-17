// @vitest-environment jsdom
// Walkthu #1098 (Grok, Dec 16, 320 wide): a walk opened at 100% with the
// plan cut off on the right and at the foot, where that morning it opened
// fitted. Two ways in, both closed here:
//  - a view saved earlier in the tab (at a desk's size) came back on the
//    phone at its old zoom: a phone walk now always opens fitted;
//  - the first fit was made for the viewer before the one-row header took
//    its second row and the bottom dock and pinned bar took their bands, and
//    a height-only change never refit: on a phone it does now, until the
//    user moves the view.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { openingFitStale, useViewerInitialCentering } from "./use-viewer-initial-centering";
import { useInitialViewerSession } from "./use-viewer-transform-session";
import { openingViewerSession, writeViewerSession } from "./viewer-session";
import { fitTransformForPage } from "./viewer-fit";
import { PHONE_CONTROLS_TOP_PX } from "./viewer-transform";

function setPhone(phone: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query === PHONE_LAYOUT_MEDIA,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
}

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("openingFitStale", () => {
  const base = { layerW: 600, layerH: 1000, viewportW: 276, viewportH: 500 };

  it("fits the first time and after new page sizes or a new width, on a desk and a phone", () => {
    for (const phone of [false, true]) {
      expect(openingFitStale(null, base, phone)).toBe(true);
      expect(openingFitStale(base, { ...base }, phone)).toBe(false);
      expect(openingFitStale(base, { ...base, layerH: 1200 }, phone)).toBe(true);
      expect(openingFitStale(base, { ...base, viewportW: 300 }, phone)).toBe(true);
    }
  });

  it("refits for a new height only on a phone (a desk's tool row never rescales the page, #947)", () => {
    const shorter = { ...base, viewportH: 454 };
    expect(openingFitStale(base, shorter, true)).toBe(true);
    expect(openingFitStale(base, shorter, false)).toBe(false);
  });
});

describe("openingViewerSession", () => {
  const saved = {
    activeTool: "pen" as const,
    activePageKey: "floor-1:2",
    zoomMode: "custom" as const,
    transform: { tx: -40, ty: -300, scale: 1 },
  };

  it("drops a saved zoom and place on a phone, and keeps the tool and page", () => {
    expect(openingViewerSession(saved, true)).toEqual({
      activeTool: "pen",
      activePageKey: "floor-1:2",
      zoomMode: "fit-page",
    });
  });

  it("keeps a saved view on a desk, and leaves a view with no zoom alone", () => {
    expect(openingViewerSession(saved, false)).toBe(saved);
    const noView = { activeTool: "pen" as const };
    expect(openingViewerSession(noView, true)).toBe(noView);
    expect(openingViewerSession(null, true)).toBeNull();
  });

  it("is what the viewer reads when it opens", () => {
    writeViewerSession("walk-1098", saved);
    setPhone(true);
    const phone = renderHook(() => useInitialViewerSession("walk-1098")).result.current;
    expect(phone?.transform).toBeUndefined();
    expect(phone?.zoomMode).toBe("fit-page");
    expect(phone?.activePageKey).toBe("floor-1:2");
    setPhone(false);
    const desk = renderHook(() => useInitialViewerSession("walk-1098")).result.current;
    expect(desk?.transform).toEqual(saved.transform);
  });
});

type Box = { left: number; top: number; width: number; height: number };

function rect(element: HTMLElement, box: () => Box) {
  element.getBoundingClientRect = () => {
    const { left, top, width, height } = box();
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect;
  };
}

/** One 600 x 1000 page in a 276px-wide viewer (320 less the 44px rail). */
function openWalk() {
  const room = { w: 276, h: 500 };
  const viewport = document.createElement("div");
  const layer = document.createElement("div");
  const page = document.createElement("div");
  page.dataset.pageKey = "floor-1:0";
  layer.append(page);
  viewport.append(layer);
  document.body.append(viewport);
  Object.defineProperties(viewport, {
    clientWidth: { get: () => room.w },
    clientHeight: { get: () => room.h },
  });
  Object.defineProperties(layer, { offsetWidth: { value: 600 }, offsetHeight: { value: 1000 } });
  rect(viewport, () => ({ left: 0, top: 0, width: room.w, height: room.h }));
  rect(layer, () => ({ left: 0, top: 0, width: 600, height: 1000 }));
  rect(page, () => ({ left: 0, top: 0, width: 600, height: 1000 }));
  let resized = () => {};
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resized = callback; }
    observe() {}
    disconnect() {}
  });
  const transformRef = { current: { tx: 0, ty: 0, scale: 1 } };
  const userMovedRef = { current: false };
  const setTransform = vi.fn();
  renderHook(() => useViewerInitialCentering({
    viewportRef: { current: viewport }, zoomLayerRef: { current: layer },
    layerNaturalRef: { current: { w: 0, h: 0 } }, viewportSizeRef: { current: { w: 0, h: 0 } },
    transformRef, userMovedRef, setTransform,
  }));
  const fitFor = (h: number) => fitTransformForPage(
    "fit-page",
    { w: room.w, h },
    { w: 600, h: 1000 },
    { x: 0, y: 0, w: 600, h: 1000 },
    16,
    PHONE_CONTROLS_TOP_PX,
  );
  return { room, transformRef, userMovedRef, setTransform, fitFor, resize: () => act(() => resized()) };
}

describe("a phone walk opens fitted between the header and the bottom dock (#1098)", () => {
  it("fits again when the dock and the header's second row take their bands after the first fit", () => {
    setPhone(true);
    const walk = openWalk();
    expect(walk.transformRef.current).toEqual(walk.fitFor(500));
    // The dock (46px) and the header's page row (44px) arrive a frame later.
    walk.room.h = 410;
    walk.resize();
    const refit = walk.fitFor(410)!;
    expect(walk.transformRef.current).toEqual(refit);
    expect(refit.scale).toBeLessThan(walk.fitFor(500)!.scale);
    // The whole page shows: its foot stays above the viewer's foot.
    expect(refit.ty + 1000 * refit.scale).toBeLessThanOrEqual(410);
  });

  it("keeps the user's own view once they move it", () => {
    setPhone(true);
    const walk = openWalk();
    walk.userMovedRef.current = true;
    const moved = { tx: walk.transformRef.current.tx, ty: walk.transformRef.current.ty, scale: 0.9 };
    walk.transformRef.current = moved;
    walk.setTransform.mockClear();
    walk.room.h = 410;
    walk.resize();
    expect(walk.transformRef.current.scale).toBe(0.9);
  });

  it("on a desk a height-only change keeps the first fit (#947)", () => {
    setPhone(false);
    const walk = openWalk();
    const first = walk.transformRef.current;
    walk.setTransform.mockClear();
    walk.room.h = 410;
    walk.resize();
    expect(walk.setTransform).not.toHaveBeenCalled();
    expect(walk.transformRef.current).toBe(first);
  });
});

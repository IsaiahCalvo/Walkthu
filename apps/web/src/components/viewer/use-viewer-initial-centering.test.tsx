// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";
import type { ViewerTransform } from "./viewer-transform";

describe("useViewerInitialCentering restoration gate", () => {
  let callbacks: ResizeObserverCallback[];
  let disconnect: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    callbacks = [];
    disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", vi.fn(function (callback: ResizeObserverCallback) {
      callbacks.push(callback);
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect };
    }));
  });

  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  function fixture(userMoved: boolean) {
    const viewport = document.createElement("div");
    const layer = document.createElement("div");
    let width = 600;
    let height = 500;
    Object.defineProperties(viewport, { clientWidth: { value: 1000 }, clientHeight: { value: 700 } });
    Object.defineProperties(layer, { offsetWidth: { get: () => width }, offsetHeight: { get: () => height } });
    const args = {
      viewportRef: { current: viewport }, zoomLayerRef: { current: layer },
      userMovedRef: { current: userMoved }, layerNaturalRef: { current: { w: 0, h: 0 } },
      viewportSizeRef: { current: { w: 0, h: 0 } },
      transformRef: { current: { tx: 208, ty: -24, scale: 1.5 } as ViewerTransform },
      setTransform: vi.fn(),
    };
    return { args, resize: (w: number, h: number) => { width = w; height = h; } };
  }

  it("does not center before restore and centers when PDF dimensions arrive later", () => {
    const { args, resize } = fixture(false);
    resize(0, 0);
    const view = renderHook(({ enabled }) => useViewerInitialCentering({ ...args, enabled }), { initialProps: { enabled: false } });
    expect(ResizeObserver).not.toHaveBeenCalled();
    expect(args.setTransform).not.toHaveBeenCalled();
    view.rerender({ enabled: true });
    expect(args.setTransform).not.toHaveBeenCalled();
    resize(600, 500);
    act(() => callbacks[0]([], {} as ResizeObserver));
    expect(args.transformRef.current).toEqual({ tx: 200, ty: 100, scale: 1 });
    expect(args.setTransform).toHaveBeenCalledWith({ tx: 200, ty: 100, scale: 1 });
    view.unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("measures updated PDFs without recentering a legitimately restored view", () => {
    const { args, resize } = fixture(true);
    renderHook(() => useViewerInitialCentering({ ...args, enabled: true }));
    resize(1200, 1400);
    act(() => callbacks[0]([], {} as ResizeObserver));
    expect(args.layerNaturalRef.current).toEqual({ w: 1200, h: 1400 });
    expect(args.viewportSizeRef.current).toEqual({ w: 1000, h: 700 });
    expect(args.transformRef.current).toEqual({ tx: 208, ty: -24, scale: 1.5 });
    expect(args.setTransform).not.toHaveBeenCalled();
  });
});

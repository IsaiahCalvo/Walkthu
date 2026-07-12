// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import type { Dispatch, SetStateAction } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { useViewerPageNavigation } from "./use-viewer-page-navigation";
import type { ViewerTransform } from "./viewer-transform";
import type { ZoomMode } from "./zoom-controls";

const mocks = vi.hoisted(() => ({
  setActivePageKey: vi.fn(),
  preparePdfPage: vi.fn(),
  handleRendererReady: vi.fn(),
}));

vi.mock("./use-active-page-observer", () => ({
  useActivePageObserver: () => ({
    activePageKey: "floor-1:0",
    setActivePageKey: mocks.setActivePageKey,
  }),
}));

vi.mock("./use-pdf-renderer-registry", () => ({
  usePdfRendererRegistry: () => ({
    preparePdfPage: mocks.preparePdfPage,
    handleRendererReady: mocks.handleRendererReady,
  }),
}));

const floor: FloorRecord = {
  id: "floor-1",
  name: "Floor 1",
  level_index: 0,
  active_asset_id: "asset-1",
  floor_assets: [
    {
      id: "asset-1",
      kind: "floor_plan",
      format: "pdf",
      storage_path: "walkthrough/floor.pdf",
      original_filename: "floor.pdf",
      width: null,
      height: null,
      signedUrl: "/api/floor-assets/asset-1/file",
    },
  ],
};

describe("useViewerPageNavigation", () => {
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it("jumps visible page 20 to PDF index 19 using the live 36-page height", () => {
    const viewport = document.createElement("div");
    const layer = document.createElement("div");
    const target = document.createElement("div");
    target.dataset.pageKey = "floor-1:19";
    layer.append(target);
    document.body.append(viewport, layer);

    Object.defineProperties(viewport, {
      clientWidth: { value: 1_000 },
      clientHeight: { value: 628 },
    });
    Object.defineProperties(layer, {
      offsetWidth: { value: 612 },
      offsetHeight: { value: 33_360 },
      scrollWidth: { value: 612 },
      scrollHeight: { value: 33_360 },
    });
    Object.defineProperties(target, {
      offsetTop: { value: 18_168 },
      offsetLeft: { value: 0 },
      offsetWidth: { value: 612 },
      offsetParent: { value: layer },
    });

    const transformRef = {
      current: { tx: 0, ty: 24, scale: 1 } satisfies ViewerTransform,
    };
    const layerNaturalRef = { current: { w: 612, h: 17_452 } };
    const userMovedRef = { current: false };
    const setTransform: Dispatch<SetStateAction<ViewerTransform>> = vi.fn(
      (update: SetStateAction<ViewerTransform>) => {
        transformRef.current =
          typeof update === "function" ? update(transformRef.current) : update;
      },
    );

    const { result } = renderHook(() =>
      useViewerPageNavigation({
        isActive: true,
        initialActivePageKey: "floor-1:0",
        isEmpty: false,
        floors: [floor],
        nodes: [],
        viewportRef: { current: viewport },
        zoomLayerRef: { current: layer },
        transformScale: 1,
        transformRef,
        layerNaturalRef,
        userMovedRef,
        setTransform,
        applyLiveTransform: vi.fn(),
        setZoomMode: vi.fn() as Dispatch<SetStateAction<ZoomMode>>,
        notifyViewerInteraction: vi.fn(),
      }),
    );

    act(() => result.current.handlePagesLoaded("floor-1", 36));
    act(() => result.current.handlePageNumberChange(20));

    expect(result.current.sheetEntries[19]?.pageIndex).toBe(19);
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:19");
    expect(mocks.preparePdfPage).toHaveBeenLastCalledWith("floor-1", 19);
    expect(layerNaturalRef.current.h).toBe(33_360);
    expect(transformRef.current.ty + 18_168).toBe(24);
  });
});

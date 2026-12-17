// @vitest-environment jsdom

import { act, cleanup, fireEvent, renderHook, waitFor } from "@testing-library/react";
import type { Dispatch, SetStateAction } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { PdfPageGeometryPreparationResult } from "./use-pdf-page-geometry";
import { resetPageSpread, setPageScroll, setPageSpread } from "./page-spread";
import { useViewerPageNavigation } from "./use-viewer-page-navigation";
import type { ViewerTransform } from "./viewer-transform";
import type { ZoomMode } from "./zoom-controls";

const mocks = vi.hoisted(() => ({
  setActivePageKey: vi.fn(),
  capturePdfRenderer: vi.fn(),
  arePdfRendererSnapshotsCurrent: vi.fn(),
  preparePdfPage: vi.fn(),
  preparePdfFloor: vi.fn(),
  handleRendererReady: vi.fn(),
}));

vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: () => true }));

const phone = vi.hoisted(() => ({ on: false }));
vi.mock("./use-phone-width", () => ({
  PHONE_WIDTH_QUERY: "(max-width: 599px)",
  isPhoneWidth: () => phone.on,
  usePhoneWidth: () => phone.on,
}));

vi.mock("./use-active-page-observer", () => ({
  useActivePageObserver: () => ({
    activePageKey: "floor-1:0",
    setActivePageKey: mocks.setActivePageKey,
  }),
}));

vi.mock("./use-pdf-renderer-registry", () => ({
  usePdfRendererRegistry: () => ({
    capturePdfRenderer: mocks.capturePdfRenderer,
    arePdfRendererSnapshotsCurrent: mocks.arePdfRendererSnapshotsCurrent,
    preparePdfPage: mocks.preparePdfPage,
    preparePdfFloor: mocks.preparePdfFloor,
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

const multiFloorFixture: FloorRecord[] = [
  {
    id: "floor-1",
    name: "Floor 1",
    level_index: 0,
    active_asset_id: "floor-1-active-pdf",
    floor_assets: [
      {
        id: "floor-1-inactive-image",
        kind: "floor_plan",
        format: "png",
        storage_path: "walkthrough/inactive.png",
        original_filename: "inactive.png",
        width: null,
        height: null,
        signedUrl: "/api/floor-assets/floor-1-inactive-image/file",
      },
      {
        id: "floor-1-active-pdf",
        kind: "floor_plan",
        format: "pdf",
        storage_path: "walkthrough/floor-1.pdf",
        original_filename: "floor-1.pdf",
        width: null,
        height: null,
        signedUrl: "/api/floor-assets/floor-1-active-pdf/file",
      },
    ],
  },
  {
    id: "floor-2",
    name: "Floor 2",
    level_index: 1,
    active_asset_id: "floor-2-active-image",
    floor_assets: [
      {
        id: "floor-2-inactive-pdf",
        kind: "floor_plan",
        format: "pdf",
        storage_path: "walkthrough/inactive.pdf",
        original_filename: "inactive.pdf",
        width: null,
        height: null,
        signedUrl: "/api/floor-assets/floor-2-inactive-pdf/file",
      },
      {
        id: "floor-2-active-image",
        kind: "floor_plan",
        format: "png",
        storage_path: "walkthrough/floor-2.png",
        original_filename: "floor-2.png",
        width: null,
        height: null,
        signedUrl: "/api/floor-assets/floor-2-active-image/file",
      },
    ],
  },
];

function exactGeometry(lastPageIndex: number): PdfPageGeometryPreparationResult {
  return {
    file: "floor.pdf",
    lastPageIndex,
    current: true,
    complete: true,
    exact: true,
    missingPageIndices: [],
  };
}

function rendererSnapshot({
  floorId,
  assetId,
  documentKey,
  generation = 1,
}: {
  floorId: string;
  assetId: string;
  documentKey: string;
  generation?: number;
}) {
  return { floorId, assetId, documentKey, generation, handle: {} };
}

function deferredGeometry() {
  let resolve!: (result: PdfPageGeometryPreparationResult) => void;
  const promise = new Promise<PdfPageGeometryPreparationResult>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function renderNavigationHarness({
  offsets,
  layerHeight,
}: {
  offsets: Record<number, number>;
  layerHeight: { current: number };
}) {
  const viewport = document.createElement("div");
  const layer = document.createElement("div");
  for (const pageIndex of Object.keys(offsets).map(Number)) {
    const target = document.createElement("div");
    target.dataset.pageKey = `floor-1:${pageIndex}`;
    target.dataset.pdfAssetId = "asset-1";
    Object.defineProperties(target, {
      offsetTop: { get: () => offsets[pageIndex] },
      offsetLeft: { value: 0 },
      offsetWidth: { value: 800 },
      offsetParent: { value: layer },
    });
    layer.append(target);
  }
  document.body.append(viewport, layer);

  Object.defineProperties(viewport, {
    clientWidth: { value: 1_000 },
    clientHeight: { value: 628 },
  });
  Object.defineProperties(layer, {
    offsetWidth: { value: 1_632 },
    offsetHeight: { get: () => layerHeight.current },
    scrollWidth: { value: 1_632 },
    scrollHeight: { get: () => layerHeight.current },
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

  const applyLiveTransform = vi.fn((next: ViewerTransform) => {
    transformRef.current = next;
  });
  const hook = renderHook(() =>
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
      applyLiveTransform,
      setZoomMode: vi.fn() as Dispatch<SetStateAction<ZoomMode>>,
      notifyViewerInteraction: vi.fn(),
    }),
  );
  act(() => hook.result.current.handlePagesLoaded("floor-1", 36));

  return { ...hook, transformRef, layerNaturalRef, setTransform, applyLiveTransform };
}

function renderMultiFloorNavigationHarness(
  offsetTop: { current: number },
  initialFloors = multiFloorFixture,
) {
  const viewport = document.createElement("div");
  const layer = document.createElement("div");
  const target = document.createElement("div");
  target.dataset.pageKey = "floor-2:0";
  const initialTargetAsset =
    initialFloors[1]?.floor_assets.find(
      (asset) => asset.id === initialFloors[1]?.active_asset_id,
    ) ?? initialFloors[1]?.floor_assets[0];
  if (initialTargetAsset?.format === "pdf") {
    target.dataset.pdfAssetId = initialTargetAsset.id;
  }
  Object.defineProperties(target, {
    offsetTop: { get: () => offsetTop.current },
    offsetLeft: { value: 0 },
    offsetWidth: { value: 800 },
    offsetParent: { value: layer },
  });
  layer.append(target);
  document.body.append(viewport, layer);
  Object.defineProperties(viewport, {
    clientWidth: { value: 1_000 },
    clientHeight: { value: 628 },
  });
  Object.defineProperties(layer, {
    offsetWidth: { value: 1_632 },
    offsetHeight: { value: 7_000 },
    scrollWidth: { value: 1_632 },
    scrollHeight: { value: 7_000 },
  });

  const transformRef = {
    current: { tx: 0, ty: 24, scale: 1 } satisfies ViewerTransform,
  };
  const layerNaturalRef = { current: { w: 1_632, h: 7_000 } };
  const setTransform: Dispatch<SetStateAction<ViewerTransform>> = vi.fn(
    (update: SetStateAction<ViewerTransform>) => {
      transformRef.current =
        typeof update === "function" ? update(transformRef.current) : update;
    },
  );
  const hook = renderHook(
    ({ floors }: { floors: FloorRecord[] }) =>
      useViewerPageNavigation({
      isActive: true,
      initialActivePageKey: "floor-1:0",
      isEmpty: false,
      floors,
      nodes: [],
      viewportRef: { current: viewport },
      zoomLayerRef: { current: layer },
      transformScale: 1,
      transformRef,
      layerNaturalRef,
      userMovedRef: { current: false },
      setTransform,
      applyLiveTransform: vi.fn(),
      setZoomMode: vi.fn() as Dispatch<SetStateAction<ZoomMode>>,
      notifyViewerInteraction: vi.fn(),
      }),
    { initialProps: { floors: initialFloors } },
  );
  act(() => hook.result.current.handlePagesLoaded("floor-1", 3));
  act(() => hook.result.current.handlePagesLoaded("floor-2", 2));
  return { ...hook, transformRef, setTransform };
}

describe("useViewerPageNavigation", () => {
  beforeEach(() => {
    mocks.capturePdfRenderer.mockImplementation(
      (
        floorId: string,
        identity: { assetId: string; documentKey: string },
      ) => rendererSnapshot({ floorId, ...identity }),
    );
    mocks.arePdfRendererSnapshotsCurrent.mockReturnValue(true);
    mocks.preparePdfPage.mockImplementation(
      (_snapshot: unknown, pageIndex: number) =>
        Promise.resolve(exactGeometry(pageIndex)),
    );
    mocks.preparePdfFloor.mockResolvedValue(exactGeometry(0));
  });

  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    window.localStorage.clear();
    resetPageSpread();
    vi.clearAllMocks();
  });

  it("does not replace a user’s later navigation while a phone target waits for exact geometry", async () => {
    const { result, setTransform } = renderNavigationHarness({ offsets: { 19: 3000 }, layerHeight: { current: 7000 } });
    const pending = deferredGeometry();
    mocks.preparePdfPage.mockReturnValueOnce(pending.promise);
    let current = true;
    const jump = result.current.handleJump(floor.id, 19, () => current);
    current = false;
    pending.resolve(exactGeometry(19));
    await expect(jump).resolves.toBe(false);
    expect(mocks.setActivePageKey).not.toHaveBeenCalled();
    expect(setTransform).not.toHaveBeenCalled();
    await act(() => result.current.handleJump(floor.id, 19, () => true));
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:19");
    expect(setTransform).toHaveBeenCalledOnce();
  });

  it("glides to a typed page on a phone, landing a long jump one screen short first", async () => {
    phone.on = true;
    const frames: Array<(now: number) => void> = [];
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    try {
      const { result, setTransform, applyLiveTransform, transformRef } = renderNavigationHarness({ offsets: { 19: 18_000 }, layerHeight: { current: 40_000 } });
      await act(() => result.current.handlePageNumberChange(20));
      expect(setTransform).not.toHaveBeenCalled();
      // A jump this far lands one screen (628px) short first.
      const first = applyLiveTransform.mock.calls[0][0] as ViewerTransform;
      expect(first.ty + 18_000).toBeCloseTo(24 + 628);
      for (let i = 0; i < 30 && frames.length; i += 1) {
        clock += 16;
        const due = frames.splice(0);
        act(() => due.forEach((callback) => callback(clock)));
      }
      expect(transformRef.current.ty + 18_000).toBe(24);
      expect(applyLiveTransform).toHaveBeenLastCalledWith(transformRef.current, { immediate: true });
    } finally {
      phone.on = false;
      vi.restoreAllMocks();
    }
  });

  it("steps a full spread with Page Down and keeps direct page jumps", async () => {
    setPageSpread("double");
    setPageScroll("paged");
    const { result } = renderNavigationHarness({ offsets: { 1: 0, 2: 800 }, layerHeight: { current: 1_600 } });
    fireEvent.keyDown(document.body, { key: "PageDown" });
    await waitFor(() => expect(mocks.setActivePageKey).toHaveBeenCalledWith("floor-1:2"));
    await act(() => result.current.handlePageNumberChange(2));
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:1");
  });

  it("waits for exact mixed-page geometry before measuring an immediate page 20 jump", async () => {
    const offsets = { 19: 18_168 };
    const layerHeight = { current: 33_360 };
    const { result, setTransform, layerNaturalRef, transformRef } =
      renderNavigationHarness({ offsets, layerHeight });
    const preparation = deferredGeometry();
    mocks.preparePdfPage.mockReturnValue(preparation.promise);

    let jump: Promise<boolean | undefined> | undefined;
    act(() => {
      jump = result.current.handlePageNumberChange(20);
    });

    expect(result.current.sheetEntries[19]?.pageIndex).toBe(19);
    expect(mocks.preparePdfPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ floorId: "floor-1", assetId: "asset-1" }),
      19,
    );
    expect(mocks.setActivePageKey).not.toHaveBeenCalled();
    expect(setTransform).not.toHaveBeenCalled();

    // 36 pages alternate 1056px and 1200px heights. Page 20 starts after
    // 10 landscape pages, 9 portrait pages, and 19 24px gaps.
    offsets[19] = 21_816;
    layerHeight.current = 41_448;
    await act(async () => {
      preparation.resolve(exactGeometry(19));
      await jump;
    });

    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:19");
    expect(layerNaturalRef.current.h).toBe(41_448);
    expect(transformRef.current.ty + 21_816).toBe(24);
  });

  it("refuses to measure a PDF jump when preceding geometry is incomplete", async () => {
    const { result, setTransform } = renderNavigationHarness({
      offsets: { 19: 18_168 },
      layerHeight: { current: 33_360 },
    });
    mocks.preparePdfPage.mockResolvedValue({
      ...exactGeometry(19),
      exact: false,
      missingPageIndices: [7],
    });

    await act(async () => {
      await result.current.handlePageNumberChange(20);
    });

    expect(setTransform).not.toHaveBeenCalled();
    expect(mocks.setActivePageKey).not.toHaveBeenCalled();
  });

  it("lets the latest page jump win when geometry preparations resolve out of order", async () => {
    const offsets = { 9: 10_248, 19: 21_816 };
    const { result, transformRef, setTransform } = renderNavigationHarness({
      offsets,
      layerHeight: { current: 41_448 },
    });
    const pageTen = deferredGeometry();
    const pageTwenty = deferredGeometry();
    mocks.preparePdfPage.mockImplementation(
      (_snapshot: unknown, pageIndex: number) =>
        pageIndex === 19 ? pageTwenty.promise : pageTen.promise,
    );

    let olderJump: Promise<boolean | undefined> | undefined;
    let latestJump: Promise<boolean | undefined> | undefined;
    act(() => {
      olderJump = result.current.handlePageNumberChange(20);
      latestJump = result.current.handlePageNumberChange(10);
    });

    await act(async () => {
      pageTen.resolve(exactGeometry(9));
      await latestJump;
    });
    expect(transformRef.current.ty + offsets[9]).toBe(24);
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:9");
    expect(setTransform).toHaveBeenCalledTimes(1);

    await act(async () => {
      pageTwenty.resolve(exactGeometry(19));
      await olderJump;
    });
    expect(transformRef.current.ty + offsets[9]).toBe(24);
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:9");
    expect(setTransform).toHaveBeenCalledTimes(1);
  });

  it("hydrates every preceding active PDF floor before measuring a later floor", async () => {
    const offsetTop = { current: 3_000 };
    const { result, transformRef, setTransform } =
      renderMultiFloorNavigationHarness(offsetTop);
    const precedingFloor = deferredGeometry();
    mocks.preparePdfFloor.mockReturnValue(precedingFloor.promise);

    let jump: Promise<boolean | undefined> | undefined;
    act(() => {
      jump = result.current.handlePageNumberChange(4);
    });

    expect(mocks.preparePdfFloor).toHaveBeenCalledWith(
      expect.objectContaining({
        floorId: "floor-1",
        assetId: "floor-1-active-pdf",
      }),
    );
    expect(mocks.preparePdfPage).not.toHaveBeenCalledWith(
      expect.objectContaining({ floorId: "floor-2" }),
      0,
    );
    expect(setTransform).not.toHaveBeenCalled();

    offsetTop.current = 4_200;
    await act(async () => {
      precedingFloor.resolve(exactGeometry(2));
      await jump;
    });

    expect(transformRef.current.ty + offsetTop.current).toBe(24);
    expect(setTransform).toHaveBeenCalledTimes(1);
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-2:0");
  });

  it("refuses a later-floor jump when preceding PDF geometry is not current", async () => {
    const { result, setTransform } = renderMultiFloorNavigationHarness({
      current: 4_200,
    });
    mocks.preparePdfFloor.mockResolvedValue({
      ...exactGeometry(2),
      current: false,
      exact: false,
    });

    await act(async () => {
      await result.current.handlePageNumberChange(4);
    });

    expect(mocks.preparePdfFloor).toHaveBeenCalledWith(
      expect.objectContaining({ floorId: "floor-1" }),
    );
    expect(setTransform).not.toHaveBeenCalled();
    expect(mocks.setActivePageKey).not.toHaveBeenCalledWith("floor-2:0");
  });

  it("settles a superseded jump without waiting for its geometry read", async () => {
    const offsets = { 9: 10_248, 19: 21_816 };
    const { result, transformRef, setTransform } = renderNavigationHarness({
      offsets,
      layerHeight: { current: 41_448 },
    });
    const pageTwenty = deferredGeometry();
    mocks.preparePdfPage.mockImplementation(
      (_snapshot: unknown, pageIndex: number) =>
        pageIndex === 19
          ? pageTwenty.promise
          : Promise.resolve(exactGeometry(pageIndex)),
    );

    let olderJump: Promise<boolean | undefined> | undefined;
    await act(async () => {
      olderJump = result.current.handlePageNumberChange(20);
      await result.current.handlePageNumberChange(10);
    });
    expect(transformRef.current.ty + offsets[9]).toBe(24);
    expect(setTransform).toHaveBeenCalledTimes(1);

    const oldSettlement = await Promise.race([
      olderJump,
      new Promise<"timed-out">((resolve) => {
        window.setTimeout(() => resolve("timed-out"), 50);
      }),
    ]);
    expect(oldSettlement).toBe(false);
  });

  it("aborts a pending jump when an earlier floor switches PDF assets", async () => {
    const pdfTargetFloors: FloorRecord[] = [
      multiFloorFixture[0]!,
      {
        ...multiFloorFixture[1]!,
        active_asset_id: "floor-2-inactive-pdf",
      },
    ];
    const switchedFloors: FloorRecord[] = [
      {
        ...pdfTargetFloors[0]!,
        active_asset_id: "floor-1-replacement-pdf",
        floor_assets: [
          ...pdfTargetFloors[0]!.floor_assets,
          {
            id: "floor-1-replacement-pdf",
            kind: "floor_plan",
            format: "pdf",
            storage_path: "walkthrough/floor-1-replacement.pdf",
            original_filename: "floor-1-replacement.pdf",
            width: null,
            height: null,
            signedUrl: "/api/floor-assets/floor-1-replacement-pdf/file",
          },
        ],
      },
      pdfTargetFloors[1]!,
    ];
    const targetPreparation = deferredGeometry();
    let targetPreparationCalls = 0;
    mocks.preparePdfPage.mockImplementation(
      (_snapshot: unknown, pageIndex: number) => {
        targetPreparationCalls += 1;
        return targetPreparationCalls === 1
          ? targetPreparation.promise
          : Promise.resolve(exactGeometry(pageIndex));
      },
    );
    const { result, rerender, setTransform } =
      renderMultiFloorNavigationHarness({ current: 4_200 }, pdfTargetFloors);

    let oldJump: Promise<boolean | undefined> | undefined;
    act(() => {
      oldJump = result.current.handlePageNumberChange(4);
    });
    await vi.waitFor(() => expect(mocks.preparePdfPage).toHaveBeenCalledTimes(1));

    rerender({ floors: switchedFloors });
    const oldSettlement = await Promise.race([
      oldJump,
      new Promise<"timed-out">((resolve) => {
        window.setTimeout(() => resolve("timed-out"), 50);
      }),
    ]);
    expect(oldSettlement).toBe(false);
    expect(setTransform).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.handlePageNumberChange(4);
    });
    expect(mocks.capturePdfRenderer).toHaveBeenCalledWith("floor-1", {
      assetId: "floor-1-replacement-pdf",
      documentKey: "/api/floor-assets/floor-1-replacement-pdf/file",
    });
    expect(setTransform).toHaveBeenCalledTimes(1);
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-2:0");
  });

  it("revalidates every prepared renderer generation before DOM measurement", async () => {
    const pdfTargetFloors: FloorRecord[] = [
      multiFloorFixture[0]!,
      {
        ...multiFloorFixture[1]!,
        active_asset_id: "floor-2-inactive-pdf",
      },
    ];
    const targetPreparation = deferredGeometry();
    mocks.preparePdfPage.mockReturnValue(targetPreparation.promise);
    const { result, setTransform } = renderMultiFloorNavigationHarness(
      { current: 4_200 },
      pdfTargetFloors,
    );

    let jump: Promise<boolean | undefined> | undefined;
    act(() => {
      jump = result.current.handlePageNumberChange(4);
    });
    await vi.waitFor(() => expect(mocks.preparePdfPage).toHaveBeenCalledTimes(1));
    mocks.arePdfRendererSnapshotsCurrent.mockReturnValue(false);
    await act(async () => {
      targetPreparation.resolve(exactGeometry(0));
      await jump;
    });

    expect(mocks.arePdfRendererSnapshotsCurrent).toHaveBeenCalledWith([
      expect.objectContaining({ floorId: "floor-1", generation: 1 }),
      expect.objectContaining({ floorId: "floor-2", generation: 1 }),
    ]);
    expect(setTransform).not.toHaveBeenCalled();
    expect(mocks.setActivePageKey).not.toHaveBeenCalledWith("floor-2:0");
  });
});

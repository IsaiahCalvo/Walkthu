// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { Dispatch, SetStateAction } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { PdfPageGeometryPreparationResult } from "./use-pdf-page-geometry";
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
  isActive = true,
}: {
  offsets: Record<number, number>;
  layerHeight: { current: number };
  isActive?: boolean;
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

  const applyLiveTransform = vi.fn();
  const hook = renderHook(() =>
    useViewerPageNavigation({
      isActive,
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

  return { ...hook, viewport, layer, transformRef, layerNaturalRef, setTransform, applyLiveTransform };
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
    vi.clearAllMocks();
  });

  it.each([37,84])("lands public page1/page2 jumps below the current %ipx chrome room",async inset=>{
    const {result,viewport,transformRef}=renderNavigationHarness({offsets:{0:24,1:840},layerHeight:{current:3000}});
    const root=document.createElement('div'),row=document.createElement('div'),main=document.createElement('div');root.dataset.testid='walkthrough-viewer';row.dataset.testid='viewer-tool-subrow-slot';main.className='survey-toolbar-main';main.style.cssText='height:36px;border-bottom:1px solid';root.append(main,row,viewport);document.body.append(root);
    viewport.getBoundingClientRect=()=>({top:70,bottom:698,left:0,right:1000,width:1000,height:628}) as DOMRect;
    row.getBoundingClientRect=()=>({top:70,bottom:70+(inset===37?0:inset),left:0,right:1000,width:1000,height:inset}) as DOMRect;
    transformRef.current={tx:0,ty:0,scale:.75};
    for(const [pageIndex,offset] of [[1,840],[0,24]]){
      await act(async()=>{expect(await result.current.handleJump('floor-1',pageIndex!)).toBe(true);});
      expect(transformRef.current.ty+offset!*.75).toBeCloseTo(inset+16);
      expect(transformRef.current.scale).toBe(.75);
    }
    await act(async()=>{await result.current.handleJumpToSearchResult({id:'fallback',sheetKey:'floor-1:0',floorId:'floor-1',pageIndex:0,sheetNumber:1,matchIndex:0,length:4,snippet:'test',snippetMatchIndex:0,rectangles:[],bounds:null});});
    expect(transformRef.current.ty).toBe(0);
    const saved={activePageKey:'floor-1:0',transform:{tx:77,ty:-123,scale:.75},zoomMode:'custom' as const,selectedPageKeys:['floor-1:0'],pageOffset:{left:0,top:24}};
    act(()=>result.current.beginPageViewChange());
    await act(async()=>{await result.current.restorePageView(saved,[{floorId:'floor-1',assetId:'asset-1',pageIndex:0},{floorId:'floor-1',assetId:'asset-1',pageIndex:1}]);});
    expect(transformRef.current).toEqual(saved.transform);
  });

  it("centers the active viewer's real mixed-size search bounds beside its rail", async () => {
    const {result,viewport,layer,transformRef,applyLiveTransform}=renderNavigationHarness({offsets:{0:24,1:1101.333},layerHeight:{current:1941.333}});
    const root=document.createElement('div'),rail=document.createElement('div');
    root.dataset.testid='walkthrough-viewer';rail.dataset.testid='floor-rail';root.append(rail,viewport);viewport.append(layer);document.body.append(root);
    viewport.getBoundingClientRect=()=>({left:0,right:1000,top:0,bottom:628,width:1000,height:628}) as DOMRect;
    rail.getBoundingClientRect=()=>({left:0,right:260,top:0,bottom:628,width:260,height:628}) as DOMRect;
    transformRef.current={tx:0,ty:0,scale:1};
    for(const [i,p] of [...layer.children].entries()){
      const box=i===0?{left:0,top:24,width:800,height:1056}:{left:-416,top:1101.333,width:1632,height:816};
      p.getBoundingClientRect=()=>({...box,right:box.left+box.width,bottom:box.top+box.height}) as DOMRect;
      Object.defineProperty(p,'offsetHeight',{value:box.height});
    }
    // A cached hidden viewer can have the same page key, but different geometry.
    const hidden=document.createElement('div');hidden.dataset.pageKey='floor-1:0';hidden.dataset.pdfAssetId='another-asset';document.body.prepend(hidden);
    await act(async()=>{await result.current.handleJumpToSearchResult({id:'match',sheetKey:'floor-1:0',floorId:'floor-1',pageIndex:0,sheetNumber:1,matchIndex:0,length:10,snippet:'pages. Use',snippetMatchIndex:0,rectangles:[],lineHeight:13,bounds:{x:53,y:149,width:352,height:60,centerX:229,centerY:179}});});
    const next=applyLiveTransform.mock.calls[0]![0];
    expect(next.scale*4/3).toBeCloseTo(18/13);
    expect(next.tx+229*next.scale).toBeCloseTo(630);
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith('floor-1:0');
  });

  it("restores stable portrait identity and exact camera after visiting its copy",async()=>{
    const {result,transformRef,setTransform}=renderNavigationHarness({offsets:{0:0,1:816,1000001:816},layerHeight:{current:2400}});
    const snapshot={activePageKey:"floor-1:0",transform:{tx:210,ty:24,scale:.75},zoomMode:"custom" as const,selectedPageKeys:["floor-1:0"],pageOffset:{left:0,top:0}};
    await act(async()=>{await result.current.handleJump("floor-1",1000001);});
    expect(transformRef.current.ty).not.toBeCloseTo(16 * 4 / 3);
    act(()=>result.current.beginPageViewChange());
    await act(async()=>{await result.current.restorePageView(snapshot,[{floorId:"floor-1",assetId:"asset-1",pageIndex:0},{floorId:"floor-1",assetId:"asset-1",pageIndex:1}]);});
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:0");
    expect(transformRef.current).toEqual(snapshot.transform);expect(setTransform).toHaveBeenLastCalledWith(snapshot.transform);
  });
  it("keeps the same page view after reorder and cancels an older async jump",async()=>{
    const offsets={0:900,1:0};
    const {result,transformRef}=renderNavigationHarness({offsets,layerHeight:{current:1800}});
    const slow=deferredGeometry();mocks.preparePdfPage.mockReturnValueOnce(slow.promise);
    let jump:Promise<boolean|undefined>;act(()=>{jump=result.current.handleJump("floor-1",1);});
    act(()=>result.current.beginPageViewChange());
    const view={activePageKey:"floor-1:0",transform:{tx:100,ty:24,scale:.5},zoomMode:"custom" as const,selectedPageKeys:["floor-1:0"],pageOffset:{left:0,top:0}};
    await act(async()=>{await result.current.restorePageView(view,[{floorId:"floor-1",assetId:"asset-1",pageIndex:1},{floorId:"floor-1",assetId:"asset-1",pageIndex:0}]);slow.resolve(exactGeometry(1));await jump;});
    expect(transformRef.current).toEqual({tx:100,ty:-426,scale:.5});
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:0");
  });

  it.each(["undo", "copy"] as const)("keeps %s restoration in charge when outside page and search jumps arrive during exact geometry",async(phase)=>{
    const {result,transformRef,setTransform}=renderNavigationHarness({offsets:{0:0,1:816,1000001:816},layerHeight:{current:2400}});
    const view={activePageKey:"floor-1:0",transform:{tx:210,ty:24,scale:.75},zoomMode:"custom" as const,selectedPageKeys:["floor-1:0"],pageOffset:{left:0,top:0}};
    const geometry=deferredGeometry();mocks.preparePdfPage.mockReturnValueOnce(geometry.promise);
    act(()=>result.current.beginPageViewChange());
    let restored!:ReturnType<typeof result.current.restorePageView>;
    act(()=>{restored=result.current.restorePageView(view,[{floorId:"floor-1",assetId:"asset-1",pageIndex:0},{floorId:"floor-1",assetId:"asset-1",pageIndex:1},{floorId:"floor-1",assetId:"asset-1",pageIndex:1000001,sourcePageIndex:0}],phase==="copy"?["floor-1:1000001"]:undefined);});
    await waitFor(()=>expect(mocks.preparePdfPage).toHaveBeenCalledOnce());
    await act(async()=>{
      expect(await result.current.handleJump("floor-1",1)).toBe(false);
      await result.current.handleJumpToSearchResult({id:'fallback-while-held',sheetKey:'floor-1:1',floorId:'floor-1',pageIndex:1,sheetNumber:2,matchIndex:0,length:4,snippet:'test',snippetMatchIndex:0,rectangles:[],bounds:null});
      await result.current.handleJumpToSearchResult({id:"late-search",sheetKey:"floor-1:1",floorId:"floor-1",pageIndex:1,sheetNumber:2,matchIndex:0,length:4,snippet:"test",snippetMatchIndex:0,rectangles:[],bounds:{x:20,y:30,width:40,height:10,centerX:40,centerY:35}});
    });
    expect(mocks.preparePdfPage).toHaveBeenCalledOnce();expect(setTransform).not.toHaveBeenCalled();
    await act(async()=>{geometry.resolve(exactGeometry(phase==="copy"?1000001:0));await restored;});
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith(phase==="copy"?"floor-1:1000001":"floor-1:0");
    if(phase==="undo")expect(transformRef.current).toEqual(view.transform);
    else expect((await restored).transform).toEqual(transformRef.current);
    expect(result.current.activeSearchResultId).toBeNull();
    act(()=>result.current.endPageViewChange());
    await act(async()=>{expect(await result.current.handleJump("floor-1",1)).toBe(true);});
  });

  it("does not restore camera or page selection in a hidden viewer",async()=>{
    const {result,setTransform}=renderNavigationHarness({offsets:{0:0,1:816},layerHeight:{current:1800},isActive:false});
    const view={activePageKey:"floor-1:0",transform:{tx:100,ty:24,scale:.5},zoomMode:"fit-page" as const,selectedPageKeys:["floor-1:0"]};
    act(()=>result.current.beginPageViewChange());
    await act(async()=>{await result.current.restorePageView(view,[{floorId:"floor-1",assetId:"asset-1",pageIndex:0}]);});
    expect(setTransform).not.toHaveBeenCalled();expect(mocks.setActivePageKey).not.toHaveBeenCalled();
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
    expect(transformRef.current.ty + 21_816).toBeCloseTo(16 * 4 / 3);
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
    expect(transformRef.current.ty + offsets[9]).toBeCloseTo(16 * 4 / 3);
    expect(mocks.setActivePageKey).toHaveBeenLastCalledWith("floor-1:9");
    expect(setTransform).toHaveBeenCalledTimes(1);

    await act(async () => {
      pageTwenty.resolve(exactGeometry(19));
      await olderJump;
    });
    expect(transformRef.current.ty + offsets[9]).toBeCloseTo(16 * 4 / 3);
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

    expect(transformRef.current.ty + offsetTop.current).toBeCloseTo(16 * 4 / 3);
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
    expect(transformRef.current.ty + offsets[9]).toBeCloseTo(16 * 4 / 3);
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

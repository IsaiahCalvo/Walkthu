// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { useEffect, type MutableRefObject } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readViewerSession, writeViewerSession } from "./viewer-session";
import { useViewerToolState } from "./use-viewer-tool-state";
import { useActivePageObserver } from "./use-active-page-observer";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";
import type { ViewerTransform } from "./viewer-transform";
import {
  usePersistViewerSession,
  useInitialViewerSession,
  useViewerTransformSession,
} from "./use-viewer-transform-session";

type TransformHarnessApi = {
  applyLiveTransform: (next: ViewerTransform) => void;
  setTransform: ReturnType<typeof useViewerTransformSession>["setTransform"];
  transform: ViewerTransform;
  transformRef: MutableRefObject<ViewerTransform>;
  userMovedRef: MutableRefObject<boolean>;
};

describe("useViewerTransformSession", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("applies live transforms to the DOM before syncing React state", () => {
    const latestTransformSession: { current: TransformHarnessApi | null } = {
      current: null,
    };
    render(
      <TransformHarness
        onSession={(session) => {
          latestTransformSession.current = session;
        }}
      />,
    );

    const next = { tx: 12, ty: -8, scale: 2 };
    act(() => {
      latestTransformSession.current?.applyLiveTransform(next);
    });

    expect(screen.getByTestId("zoom-layer").style.transform).toBe(
      "translate(12px, -8px) scale(2)",
    );
    expect(latestTransformSession.current?.transformRef.current).toEqual(next);
    expect(latestTransformSession.current?.userMovedRef.current).toBe(true);
    expect(screen.getByTestId("scale").textContent).toBe("1");

    act(() => {
      vi.advanceTimersByTime(799);
    });
    expect(screen.getByTestId("scale").textContent).toBe("1");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId("scale").textContent).toBe("2");
    expect(latestTransformSession.current?.transform).toEqual(next);
  });

  it("does not let a link restore's delayed sync overwrite a newer page jump", () => {
    let current!: TransformHarnessApi;
    render(<TransformHarness onSession={session => { current = session; }} />);
    const restoredPageTwo = { tx: 0, ty: -900, scale: 1 };
    const jumpedPageOne = { tx: 0, ty: 24, scale: 1 };
    // Match the real Link exit ordering, then complete a newer rail jump.
    act(() => { current.setTransform(restoredPageTwo); current.applyLiveTransform(restoredPageTwo); });
    act(() => { vi.advanceTimersByTime(400); current.setTransform(jumpedPageOne); });
    expect(current.transform).toEqual(jumpedPageOne);
    expect(screen.getByTestId("zoom-layer").style.transform).toBe("translate(0px, 24px) scale(1)");
    act(() => vi.advanceTimersByTime(1000));
    expect(current.transform, "newer page jump survives the restored view's delayed commit").toEqual(jumpedPageOne);
    expect(current.transformRef.current).toEqual(jumpedPageOne);
    expect(screen.getByTestId("zoom-layer").style.transform).toBe("translate(0px, 24px) scale(1)");
  });

  it("allows a fresh live update after an authoritative functional transform", () => {
    let current!: TransformHarnessApi;
    render(<TransformHarness onSession={session => { current = session; }} />);
    act(() => current.applyLiveTransform({ tx: -20, ty: -30, scale: 3 }));
    act(() => current.setTransform(previous => ({ ...previous, tx: 17, ty: 23 })));
    expect(current.transform).toEqual({ tx: 17, ty: 23, scale: 1 });
    act(() => vi.advanceTimersByTime(800));
    expect(current.transform).toEqual({ tx: 17, ty: 23, scale: 1 });
    const fresh = { tx: 44, ty: 55, scale: 2 };
    act(() => current.applyLiveTransform(fresh));
    act(() => vi.advanceTimersByTime(799));
    expect(current.transform).toEqual({ tx: 17, ty: 23, scale: 1 });
    expect(current.transformRef.current).toEqual(fresh);
    act(() => vi.advanceTimersByTime(1));
    expect(current.transform).toEqual(fresh);
    expect(screen.getByTestId("zoom-layer").style.transform).toBe("translate(44px, 55px) scale(2)");
  });

  it("cancels a pending live synchronization on unmount", () => {
    let current!: TransformHarnessApi;
    const view = render(<TransformHarness onSession={session => { current = session; }} />);
    const initialTimers = vi.getTimerCount();
    act(() => current.applyLiveTransform({ tx: 10, ty: 20, scale: 2 }));
    expect(vi.getTimerCount()).toBe(initialTimers + 1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(initialTimers);
    act(() => vi.advanceTimersByTime(800));
    expect(vi.getTimerCount()).toBe(initialTimers);
  });

  it("debounces persisted viewer session writes", () => {
    vi.setSystemTime(new Date("2026-05-30T12:00:00.000Z"));
    const firstTransform = { tx: 1, ty: 2, scale: 1 };
    const secondTransform = { tx: 3, ty: 4, scale: 2 };

    const { rerender } = render(
      <PersistHarness activeTool="select" transform={firstTransform} />,
    );
    act(() => {
      vi.advanceTimersByTime(50);
    });
    rerender(<PersistHarness activeTool="pan" transform={secondTransform} />);

    act(() => {
      vi.advanceTimersByTime(99);
    });
    expect(readViewerSession("walkthrough-1", { min: 0.25, max: 14 })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(readViewerSession("walkthrough-1", { min: 0.25, max: 14 })).toEqual({
      activeTool: "pan",
      zoomMode: "custom",
      activePageKey: "floor-1:0",
      transform: secondTransform,
      updatedAt: new Date("2026-05-30T12:00:00.000Z").getTime() + 150,
    });
  });
});

type RestorationApi = ReturnType<typeof useViewerTransformSession> & ReturnType<typeof useViewerToolState> & ReturnType<typeof useActivePageObserver>;
type RenderedView = Pick<RestorationApi, "transform" | "zoomMode" | "activeTool" | "activePageKey">;
const savedView = { activeTool: "pan" as const, zoomMode: "custom" as const,
  activePageKey: "floor-a:2", transform: { tx: 208, ty: -24, scale: 1.5 } };
function RestoringHarness({ id, readonly = false, onApi, onRender }: { id: string; readonly?: boolean;
  onApi?: (api: RestorationApi) => void; onRender?: (view: RenderedView) => void }) {
  const restoration = useInitialViewerSession(id);
  const tools = useViewerToolState({ initialTool: restoration.snapshot?.activeTool ?? "select", readonly,
    isActive: restoration.ready, restoration });
  const session = useViewerTransformSession({ initialViewerSession: restoration.snapshot, restoration });
  const { viewportRef, zoomLayerRef, userMovedRef, layerNaturalRef, viewportSizeRef,
    transformRef, setTransform, transform } = session;
  const page = useActivePageObserver({ initialActivePageKey: restoration.snapshot?.activePageKey ?? null,
    isEmpty: true, pdfPageCounts: {}, floors: [], viewportRef: session.viewportRef,
    zoomLayerRef: session.zoomLayerRef, restoration });
  usePersistViewerSession({ enabled: restoration.ready && session.sessionRestored, walkthroughId: id,
    activeTool: tools.activeTool, zoomMode: session.zoomMode, activePageKey: page.activePageKey, transform: session.transform });
  useViewerInitialCentering({ viewportRef, zoomLayerRef, userMovedRef, layerNaturalRef,
    viewportSizeRef, transformRef, setTransform, enabled: restoration.ready && session.sessionRestored });
  useEffect(() => { onApi?.({ ...session, ...tools, ...page }); }, [onApi, session, tools, page]);
  onRender?.({ transform: { ...session.transform }, zoomMode: session.zoomMode,
    activeTool: tools.activeTool, activePageKey: page.activePageKey });
  return <div ref={viewportRef}>
    <div ref={zoomLayerRef} data-testid="restored-layer" style={{ position: "absolute", top: 0, left: 0,
      transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`, transformOrigin: "0 0" }} />
    <output data-testid="restored-tool">{tools.activeTool}</output>
  </div>;
}

describe("hydration-safe viewer session restoration", () => {
  beforeEach(() => {
    window.sessionStorage.clear(); vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("hydrates identical default markup, keeps the server canvas, then restores and persists all saved view fields", async () => {
    vi.useRealTimers(); writeViewerSession("hydrating", savedView);
    const originalWindow = window, serverViews: RenderedView[] = [];
    let html = "";
    try {
      vi.stubGlobal("window", undefined);
      html = renderToString(<RestoringHarness id="hydrating" onRender={view => serverViews.push(view)} />);
    } finally { vi.stubGlobal("window", originalWindow); }
    const host = document.createElement("div"); host.innerHTML = html; document.body.append(host);
    const serverCanvas = host.querySelector('[data-testid="restored-layer"]');
    const clientViews: RenderedView[] = [], recovered: unknown[] = [];
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const writes = vi.spyOn(Storage.prototype, "setItem");
    let root: Root | undefined;
    try {
      await act(async () => { root = hydrateRoot(host, <RestoringHarness id="hydrating" onRender={view => clientViews.push(view)} />,
        { onRecoverableError: error => recovered.push(error) }); });
      expect(clientViews[0]).toEqual(serverViews[0]);
      expect(clientViews[0]).toEqual({ transform: { tx: 0, ty: 0, scale: 1 }, zoomMode: "fit-page", activeTool: "select", activePageKey: null });
      expect(clientViews.at(-1)).toEqual(savedView);
      expect(host.querySelector('[data-testid="restored-layer"]')).toBe(serverCanvas);
      expect((serverCanvas as HTMLElement).style.transform).toBe("translate(208px, -24px) scale(1.5)");
      await waitFor(() => expect(writes.mock.calls.length).toBeGreaterThan(0));
      for (const [key, value] of writes.mock.calls) if (key === "walkthrough.viewerSession.v1:hydrating") {
        expect(JSON.parse(value)).toMatchObject(savedView);
      }
      expect(recovered).toEqual([]); expect(errors).not.toHaveBeenCalled();
    } finally { await act(async () => root?.unmount()); host.remove(); }
  });

  it("restores once per scope, preserves edits, cancels an old live-sync timer, and never writes a previous view into a new scope", () => {
    writeViewerSession("a", savedView);
    const b = { activeTool: "eraser" as const, zoomMode: "fit-width" as const,
      activePageKey: "floor-b:1", transform: { tx: -40, ty: -80, scale: 3 } };
    writeViewerSession("b", b);
    let current!: RestorationApi;
    const onApi = (api: RestorationApi) => { current = api; };
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const { rerender } = render(<RestoringHarness id="a" onApi={onApi} />);
    expect(current.transform).toEqual(savedView.transform);
    act(() => { current.setActiveTool("pen"); current.setTransform({ tx: 300, ty: -10, scale: 2 });
      current.setZoomMode("fit-height"); current.setActivePageKey("floor-a:4"); });
    rerender(<RestoringHarness id="a" onApi={onApi} />);
    expect(current.activeTool).toBe("pen"); expect(current.activePageKey).toBe("floor-a:4");
    expect(current.transform).toEqual({ tx: 300, ty: -10, scale: 2 }); expect(current.zoomMode).toBe("fit-height");
    act(() => current.applyLiveTransform({ tx: 999, ty: 888, scale: 4 }));
    rerender(<RestoringHarness id="b" onApi={onApi} />);
    expect(current).toMatchObject(b);
    act(() => vi.advanceTimersByTime(1000));
    expect(current).toMatchObject(b);
    for (const [key, value] of writes.mock.calls) if (key === "walkthrough.viewerSession.v1:b") expect(JSON.parse(value)).toMatchObject(b);
    expect(readViewerSession("b", { min: .25, max: 14 })).toMatchObject(b);
    rerender(<RestoringHarness id="empty" onApi={onApi} />);
    expect(current).toMatchObject({ transform: { tx: 0, ty: 0, scale: 1 }, zoomMode: "fit-page", activeTool: "select", activePageKey: null });
    act(() => vi.advanceTimersByTime(100));
    expect(readViewerSession("empty", { min: .25, max: 14 })).toMatchObject({ transform: { tx: 0, ty: 0, scale: 1 }, activePageKey: null });
  });

  it("normalizes a restored mutation tool in readonly without losing saved transform, zoom or page", () => {
    writeViewerSession("readonly", { ...savedView, activeTool: "pen" });
    let current!: RestorationApi;
    const { rerender } = render(<RestoringHarness id="readonly" readonly onApi={api => { current = api; }} />);
    expect(current.activeTool).toBe("select"); expect(current.transform).toEqual(savedView.transform);
    expect(current.zoomMode).toBe(savedView.zoomMode); expect(current.activePageKey).toBe(savedView.activePageKey);
    rerender(<RestoringHarness id="readonly" onApi={api => { current = api; }} />);
    expect(current.activeTool).toBe("select");
  });

  it("restores live DOM pan when the new scope saved the same React transform", () => {
    writeViewerSession("same-a", savedView);
    writeViewerSession("same-b", savedView);
    let current!: RestorationApi;
    const onApi = (api: RestorationApi) => { current = api; };
    const { rerender } = render(<RestoringHarness id="same-a" onApi={onApi} />);
    act(() => current.applyLiveTransform({ tx: 999, ty: 888, scale: 4 }));
    expect(screen.getByTestId("restored-layer").style.transform).toBe("translate(999px, 888px) scale(4)");
    rerender(<RestoringHarness id="same-b" onApi={onApi} />);
    expect(screen.getByTestId("restored-layer").style.transform).toBe("translate(208px, -24px) scale(1.5)");
    act(() => vi.advanceTimersByTime(1000));
    expect(current.transform).toEqual(savedView.transform);
    expect(screen.getByTestId("restored-layer").style.transform).toBe("translate(208px, -24px) scale(1.5)");
  });
});

function TransformHarness({
  onSession,
}: {
  onSession: (session: TransformHarnessApi) => void;
}) {
  const {
    applyLiveTransform,
    setTransform,
    transform,
    transformRef,
    userMovedRef,
    zoomLayerRef,
  } = useViewerTransformSession({
    initialViewerSession: null,
  });

  useEffect(() => {
    onSession({
      applyLiveTransform,
      setTransform,
      transform,
      transformRef,
      userMovedRef,
    });
  }, [applyLiveTransform, onSession, setTransform, transform, transformRef, userMovedRef]);

  return (
    <>
      <div ref={zoomLayerRef} data-testid="zoom-layer"
        style={{ transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})` }} />
      <output data-testid="scale">{transform.scale}</output>
    </>
  );
}

function PersistHarness({
  activeTool,
  transform,
}: {
  activeTool: "select" | "pan";
  transform: ViewerTransform;
}) {
  usePersistViewerSession({
    walkthroughId: "walkthrough-1",
    activeTool,
    zoomMode: "custom",
    activePageKey: "floor-1:0",
    transform,
  });
  return null;
}

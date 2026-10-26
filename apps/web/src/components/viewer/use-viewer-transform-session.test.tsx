// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect, type Dispatch,type SetStateAction,type MutableRefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readViewerSession } from "./viewer-session";
import type { ViewerTransform } from "./viewer-transform";
import type { ViewerSessionSnapshot } from "./viewer-session";
import {
  usePersistViewerSession,
  useViewerTransformSession,
} from "./use-viewer-transform-session";

type TransformHarnessApi = {
  applyLiveTransform: (next: ViewerTransform) => void;
  setTransform:Dispatch<SetStateAction<ViewerTransform>>;
  transform: ViewerTransform;
  transformRef: MutableRefObject<ViewerTransform>;
  userMovedRef: MutableRefObject<boolean>;
  zoomDisplayStore: ReturnType<typeof useViewerTransformSession>["zoomDisplayStore"];
  transformStore: ReturnType<typeof useViewerTransformSession>["transformStore"];
};

describe("useViewerTransformSession", () => {
  it.each(["fit-page","custom"] as const)("refits a saved fit-page view while preserving a custom camera: %s",zoomMode=>{
    const api:{current:TransformHarnessApi|null}={current:null};
    render(<TransformHarness initialViewerSession={{activeTool:"pan",zoomMode,activePageKey:"floor:0",transform:{tx:123,ty:456,scale:.5},updatedAt:0}} onSession={value=>{api.current=value;}}/>);
    expect(api.current!.userMovedRef.current).toBe(zoomMode==="custom");
    expect(api.current!.transform).toEqual({tx:123,ty:456,scale:.5});
  });
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("composes a state update from the live pan while React is still behind",()=>{
   const api:{current:TransformHarnessApi|null}={current:null};
   render(<TransformHarness onSession={value=>{api.current=value;}}/>);
   act(()=>api.current!.applyLiveTransform({tx:100,ty:-600,scale:1}));
   expect(api.current!.transform.tx).toBe(0);
   act(()=>api.current!.setTransform(prev=>({...prev,tx:prev.tx+1})));
   expect(api.current!.transformRef.current).toEqual({tx:101,ty:-600,scale:1});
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
    const scaleChanged = vi.fn();
    const moved = vi.fn();
    const unsubscribeTransform = latestTransformSession.current?.transformStore.subscribe(moved);
    const unsubscribe = latestTransformSession.current?.zoomDisplayStore.subscribe(scaleChanged);
    act(() => {
      latestTransformSession.current?.applyLiveTransform(next);
    });

    expect(screen.getByTestId("zoom-layer").style.transform).toBe(
      "translate(12px, -8px) scale(2)",
    );
    expect(latestTransformSession.current?.transformRef.current).toEqual(next);
    expect(latestTransformSession.current?.zoomDisplayStore.getScale()).toBe(2);
    expect(scaleChanged).toHaveBeenCalledTimes(1);
    expect(moved).toHaveBeenCalledTimes(1);
    unsubscribe?.();
    expect(latestTransformSession.current?.userMovedRef.current).toBe(true);
    expect(screen.getByTestId("scale").textContent).toBe("1");

    act(() => {
      vi.advanceTimersByTime(119);
    });
    expect(screen.getByTestId("scale").textContent).toBe("1");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId("scale").textContent).toBe("2");
    expect(latestTransformSession.current?.transform).toEqual(next);
    expect(moved).toHaveBeenCalledTimes(1);
    act(() => latestTransformSession.current?.applyLiveTransform({ ...next, ty: -28 }));
    expect(moved).toHaveBeenCalledTimes(2);
    unsubscribeTransform?.();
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

function TransformHarness({
  onSession,
  initialViewerSession=null,
}: {
  onSession: (session: TransformHarnessApi) => void;
  initialViewerSession?: ViewerSessionSnapshot | null;
}) {
  const {
    applyLiveTransform,
    setTransform,
    transform,
    transformRef,
    userMovedRef,
    zoomLayerRef,
    zoomDisplayStore,
    transformStore,
  } = useViewerTransformSession({
    initialViewerSession,
  });

  useEffect(() => {
    onSession({
      applyLiveTransform,
      setTransform,
      transform,
      transformRef,
      userMovedRef,
      zoomDisplayStore,
      transformStore,
    });
  }, [applyLiveTransform, setTransform,onSession, transform, transformRef, userMovedRef, zoomDisplayStore, transformStore]);

  return (
    <>
      <div ref={zoomLayerRef} data-testid="zoom-layer" />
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

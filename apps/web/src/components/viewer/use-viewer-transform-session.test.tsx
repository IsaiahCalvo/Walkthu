// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect, type MutableRefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readViewerSession } from "./viewer-session";
import type { ViewerTransform } from "./viewer-transform";
import {
  usePersistViewerSession,
  useViewerTransformSession,
} from "./use-viewer-transform-session";

type TransformHarnessApi = {
  applyLiveTransform: (next: ViewerTransform) => void;
  transform: ViewerTransform;
  transformRef: MutableRefObject<ViewerTransform>;
  userMovedRef: MutableRefObject<boolean>;
  zoomDisplayStore: ReturnType<typeof useViewerTransformSession>["zoomDisplayStore"];
  transformStore: ReturnType<typeof useViewerTransformSession>["transformStore"];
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
}: {
  onSession: (session: TransformHarnessApi) => void;
}) {
  const {
    applyLiveTransform,
    transform,
    transformRef,
    userMovedRef,
    zoomLayerRef,
    zoomDisplayStore,
    transformStore,
  } = useViewerTransformSession({
    initialViewerSession: null,
  });

  useEffect(() => {
    onSession({
      applyLiveTransform,
      transform,
      transformRef,
      userMovedRef,
      zoomDisplayStore,
      transformStore,
    });
  }, [applyLiveTransform, onSession, transform, transformRef, userMovedRef, zoomDisplayStore, transformStore]);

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

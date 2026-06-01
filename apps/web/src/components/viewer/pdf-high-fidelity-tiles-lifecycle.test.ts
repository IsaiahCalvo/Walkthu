import { describe, expect, it, vi } from "vitest";
import {
  clearPdfHighFidelityTileWork,
  createPdfHighFidelityTileScheduler,
  createPdfHighFidelityRenderRequest,
  createPdfHighFidelityTile,
  replacePdfHighFidelityTiles,
  revokePdfHighFidelityTileUrls,
  type PdfHighFidelityTile,
  type PdfRenderTask,
} from "./pdf-high-fidelity-tiles-lifecycle";
import type { HighFidelityTileSpec } from "./pdf-high-fidelity-tiles";

function tile(objectUrl: string): PdfHighFidelityTile {
  return {
    key: "tile",
    left: 1,
    top: 2,
    width: 3,
    height: 4,
    displayedScale: 2,
    rasterScale: 3,
    bitmapWidth: 300,
    bitmapHeight: 400,
    objectUrl,
  };
}

function spec(): HighFidelityTileSpec {
  return {
    key: "10:20:110:220:200",
    leftPx: 10,
    topPx: 20,
    rightPx: 110,
    bottomPx: 220,
    priority: 5,
    naturalLeft: 5,
    naturalTop: 10,
    naturalWidth: 50,
    naturalHeight: 100,
    screenLeft: 5,
    screenTop: 10,
    screenWidth: 50,
    screenHeight: 100,
    rasterScale: 3,
    bitmapWidth: 150,
    bitmapHeight: 300,
  };
}

describe("PDF high-fidelity tile lifecycle helpers", () => {
  it("debounces scheduled tile renders and clears the active timer on dispose", () => {
    const render = vi.fn();
    const clearWork = vi.fn();
    const clearTimer = vi.fn();
    const timers = new Map<number, { callback: () => void; delayMs: number }>();
    let nextTimerId = 1;
    const scheduler = createPdfHighFidelityTileScheduler({
      interactionIdleMs: 250,
      now: () => 0,
      render,
      clearWork,
      setTimer: (callback, delayMs) => {
        const id = nextTimerId;
        nextTimerId += 1;
        timers.set(id, { callback, delayMs });
        return id;
      },
      clearTimer: (timer) => {
        clearTimer(timer);
        timers.delete(timer);
      },
    });

    scheduler.schedule(80);
    scheduler.schedule(120);

    expect(clearTimer).toHaveBeenCalledWith(1);
    expect(timers.get(2)?.delayMs).toBe(120);
    const activeTimer = timers.get(2);
    timers.delete(2);
    activeTimer?.callback();
    expect(render).toHaveBeenCalledTimes(1);

    scheduler.schedule(60);
    scheduler.dispose();
    expect(clearTimer).toHaveBeenCalledWith(3);
    expect(timers.size).toBe(0);
    expect(clearWork).not.toHaveBeenCalled();
  });

  it("delays tile rendering while viewer interaction is settling", () => {
    let now = 100;
    let nextTimerId = 1;
    const render = vi.fn();
    const clearWork = vi.fn();
    const clearTimer = vi.fn();
    const scheduledDelays: number[] = [];
    const scheduler = createPdfHighFidelityTileScheduler({
      interactionIdleMs: 250,
      now: () => now,
      render,
      clearWork,
      setTimer: (callback, delayMs) => {
        scheduledDelays.push(delayMs);
        return nextTimerId++;
      },
      clearTimer,
    });

    scheduler.handleViewerInteraction();
    expect(clearWork).toHaveBeenCalledWith("viewer-interaction");
    expect(scheduledDelays).toEqual([250]);

    now = 200;
    expect(scheduler.scheduleUntilIdle()).toBe(true);
    expect(scheduledDelays).toEqual([250, 150]);

    now = 351;
    expect(scheduler.scheduleUntilIdle()).toBe(false);
    scheduler.dispose();
  });

  it("revokes every tile object URL on teardown", () => {
    const revokeObjectUrl = vi.fn();

    revokePdfHighFidelityTileUrls({
      tiles: [tile("blob:first"), tile("blob:second")],
      revokeObjectUrl,
    });

    expect(revokeObjectUrl).toHaveBeenCalledTimes(2);
    expect(revokeObjectUrl).toHaveBeenNthCalledWith(1, "blob:first");
    expect(revokeObjectUrl).toHaveBeenNthCalledWith(2, "blob:second");
  });

  it("replaces stale tile URLs while retaining reused tile URLs", () => {
    const revokeObjectUrl = vi.fn();
    const previousTiles = [
      tile("blob:stale"),
      { ...tile("blob:retained"), key: "retained" },
    ];
    const nextTiles = [
      { ...tile("blob:retained"), key: "retained" },
      { ...tile("blob:fresh"), key: "fresh" },
    ];

    expect(
      replacePdfHighFidelityTiles({
        previousTiles,
        updater: nextTiles,
        revokeObjectUrl,
      }),
    ).toEqual(nextTiles);
    expect(revokeObjectUrl).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:stale");
  });

  it("clears queued renders and active render tasks", () => {
    const queuedCancel = vi.fn();
    const taskCancel = vi.fn();
    const throwingTaskCancel = vi.fn(() => {
      throw new Error("already canceled");
    });
    const queuedRenders = new Set([{ cancel: queuedCancel }]);
    const renderTasks = new Set<PdfRenderTask>([
      { promise: Promise.resolve(), cancel: taskCancel },
      { promise: Promise.resolve(), cancel: throwingTaskCancel },
    ]);

    clearPdfHighFidelityTileWork({
      queuedRenders,
      renderTasks,
      reason: "stale-region",
    });

    expect(queuedCancel).toHaveBeenCalledWith("stale-region");
    expect(taskCancel).toHaveBeenCalledTimes(1);
    expect(throwingTaskCancel).toHaveBeenCalledTimes(1);
    expect(queuedRenders.size).toBe(0);
    expect(renderTasks.size).toBe(0);
  });

  it("builds the PDF render viewport scale and tile transform", () => {
    expect(
      createPdfHighFidelityRenderRequest({ spec: spec(), dpiFactor: 2 }),
    ).toEqual({
      viewportScale: 6,
      transform: [1, 0, 0, 1, -15, -30],
    });
  });

  it("creates display tile state from a planned tile spec", () => {
    expect(
      createPdfHighFidelityTile({
        spec: spec(),
        displayedScale: 2,
        objectUrl: "blob:tile",
      }),
    ).toEqual({
      key: "10:20:110:220:200",
      left: 5,
      top: 10,
      width: 50,
      height: 100,
      displayedScale: 2,
      rasterScale: 3,
      bitmapWidth: 150,
      bitmapHeight: 300,
      objectUrl: "blob:tile",
    });
  });
});

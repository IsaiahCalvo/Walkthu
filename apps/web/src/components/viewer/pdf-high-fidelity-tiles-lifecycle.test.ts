import { describe, expect, it, vi } from "vitest";
import {
  clearPdfHighFidelityTileWork,
  createPdfHighFidelityTileScheduler,
  createPdfHighFidelityRenderRequest,
  createPdfHighFidelityTile,
  releasePdfHighFidelityTileCanvases,
  releasePdfRasterCanvas,
  replacePdfHighFidelityTiles,
  type PdfHighFidelityTile,
  type PdfRenderTask,
} from "./pdf-high-fidelity-tiles-lifecycle";
import type { HighFidelityTileSpec } from "./pdf-high-fidelity-tiles";

function fakeCanvas(label: string): HTMLCanvasElement {
  return { label, width: 300, height: 400 } as unknown as HTMLCanvasElement;
}

function tile(canvas: HTMLCanvasElement): PdfHighFidelityTile {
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
    canvas,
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

  it("frees the raster backing store when releasing a canvas", () => {
    const canvas = fakeCanvas("released");

    releasePdfRasterCanvas(canvas);

    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("releases every tile canvas on teardown", () => {
    const releaseCanvas = vi.fn();
    const first = fakeCanvas("first");
    const second = fakeCanvas("second");

    releasePdfHighFidelityTileCanvases({
      tiles: [tile(first), tile(second)],
      releaseCanvas,
    });

    expect(releaseCanvas).toHaveBeenCalledTimes(2);
    expect(releaseCanvas).toHaveBeenNthCalledWith(1, first);
    expect(releaseCanvas).toHaveBeenNthCalledWith(2, second);
  });

  it("releases stale tile canvases while retaining reused tile canvases", () => {
    const releaseCanvas = vi.fn();
    const stale = fakeCanvas("stale");
    const retained = fakeCanvas("retained");
    const fresh = fakeCanvas("fresh");
    const previousTiles = [
      tile(stale),
      { ...tile(retained), key: "retained" },
    ];
    const nextTiles = [
      { ...tile(retained), key: "retained" },
      { ...tile(fresh), key: "fresh" },
    ];

    expect(
      replacePdfHighFidelityTiles({
        previousTiles,
        updater: nextTiles,
        releaseCanvas,
      }),
    ).toEqual(nextTiles);
    expect(releaseCanvas).toHaveBeenCalledTimes(1);
    expect(releaseCanvas).toHaveBeenCalledWith(stale);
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
    const canvas = fakeCanvas("tile");
    expect(
      createPdfHighFidelityTile({
        spec: spec(),
        displayedScale: 2,
        canvas,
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
      canvas,
    });
  });
});

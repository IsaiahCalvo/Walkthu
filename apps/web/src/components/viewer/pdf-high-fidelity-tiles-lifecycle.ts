import type { HighFidelityTileSpec } from "./pdf-high-fidelity-tiles";
import type { PdfRenderQueueTicket } from "./pdf-render-queue";

type PdfHighFidelitySchedulerTimer = number;

export type PdfHighFidelityTileScheduler = {
  dispose: () => void;
  handleViewerInteraction: () => void;
  schedule: (delayMs: number) => void;
  scheduleUntilIdle: () => boolean;
};

export type PdfRenderTask = {
  promise: Promise<void>;
  cancel: () => void;
};

export type PdfHighFidelityTile = {
  key: string;
  left: number;
  top: number;
  width: number;
  height: number;
  displayedScale: number;
  rasterScale: number;
  bitmapWidth: number;
  bitmapHeight: number;
  canvas: HTMLCanvasElement;
};

export type PdfHighFidelityTileUpdater =
  | PdfHighFidelityTile[]
  | ((prev: PdfHighFidelityTile[]) => PdfHighFidelityTile[]);

// Zeroing the backing store frees raster memory deterministically instead of
// waiting for GC (Safari in particular can retain canvas memory long after the
// node detaches). Zeroing blanks the canvas immediately, so callers must only
// release canvases that are no longer mounted — i.e. after React has committed
// the replacement and the host effect detached the old node, never during a
// render pass or state updater.
export function releasePdfRasterCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

// Overlay canvases stretch to their host box. Styled once at creation so the
// adopting component never mutates the canvas it receives as a prop.
export function stylePdfRasterCanvasForOverlay(canvas: HTMLCanvasElement) {
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
}

export function createPdfHighFidelityTileScheduler({
  interactionIdleMs,
  now,
  render,
  clearWork,
  setTimer,
  clearTimer,
}: {
  interactionIdleMs: number;
  now: () => number;
  render: () => void;
  clearWork: (reason: string) => void;
  setTimer: (callback: () => void, delayMs: number) => PdfHighFidelitySchedulerTimer;
  clearTimer: (timer: PdfHighFidelitySchedulerTimer) => void;
}): PdfHighFidelityTileScheduler {
  let timer: PdfHighFidelitySchedulerTimer | null = null;
  let interactionBusyUntil = 0;

  function schedule(delayMs: number) {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      render();
    }, delayMs);
  }

  return {
    dispose() {
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
    },
    handleViewerInteraction() {
      interactionBusyUntil = now() + interactionIdleMs;
      clearWork("viewer-interaction");
      schedule(interactionIdleMs);
    },
    schedule,
    scheduleUntilIdle() {
      const remainingMs = interactionBusyUntil - now();
      if (remainingMs <= 0) return false;
      schedule(remainingMs);
      return true;
    },
  };
}

export function replacePdfHighFidelityTiles({
  previousTiles,
  updater,
  releaseCanvas,
}: {
  previousTiles: PdfHighFidelityTile[];
  updater: PdfHighFidelityTileUpdater;
  releaseCanvas: (canvas: HTMLCanvasElement) => void;
}): PdfHighFidelityTile[] {
  const nextTiles =
    typeof updater === "function" ? updater(previousTiles) : updater;
  const retainedCanvases = new Set(nextTiles.map((tile) => tile.canvas));
  for (const tile of previousTiles) {
    if (!retainedCanvases.has(tile.canvas)) {
      releaseCanvas(tile.canvas);
    }
  }
  return nextTiles;
}

export function releasePdfHighFidelityTileCanvases({
  tiles,
  releaseCanvas,
}: {
  tiles: PdfHighFidelityTile[];
  releaseCanvas: (canvas: HTMLCanvasElement) => void;
}) {
  for (const tile of tiles) {
    releaseCanvas(tile.canvas);
  }
}

export function clearPdfHighFidelityTileWork({
  queuedRenders,
  renderTasks,
  reason,
}: {
  queuedRenders: Set<PdfRenderQueueTicket>;
  renderTasks: Set<PdfRenderTask>;
  reason: string;
}) {
  for (const queued of queuedRenders) queued.cancel(reason);
  queuedRenders.clear();
  for (const task of renderTasks) {
    try {
      task.cancel();
    } catch {
      // Ignore stale tile cancellation.
    }
  }
  renderTasks.clear();
}

export function createPdfHighFidelityTile({
  spec,
  displayedScale,
  canvas,
}: {
  spec: HighFidelityTileSpec;
  displayedScale: number;
  canvas: HTMLCanvasElement;
}): PdfHighFidelityTile {
  return {
    key: spec.key,
    left: spec.screenLeft,
    top: spec.screenTop,
    width: spec.screenWidth,
    height: spec.screenHeight,
    displayedScale,
    rasterScale: spec.rasterScale,
    bitmapWidth: spec.bitmapWidth,
    bitmapHeight: spec.bitmapHeight,
    canvas,
  };
}

export function createPdfHighFidelityRenderRequest({
  spec,
  dpiFactor,
}: {
  spec: HighFidelityTileSpec;
  dpiFactor: number;
}) {
  return {
    viewportScale: spec.rasterScale * dpiFactor,
    transform: [
      1,
      0,
      0,
      1,
      -spec.naturalLeft * spec.rasterScale,
      -spec.naturalTop * spec.rasterScale,
    ],
  };
}

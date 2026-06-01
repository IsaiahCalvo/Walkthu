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
  objectUrl: string;
};

export type PdfHighFidelityTileUpdater =
  | PdfHighFidelityTile[]
  | ((prev: PdfHighFidelityTile[]) => PdfHighFidelityTile[]);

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
  revokeObjectUrl,
}: {
  previousTiles: PdfHighFidelityTile[];
  updater: PdfHighFidelityTileUpdater;
  revokeObjectUrl: (objectUrl: string) => void;
}): PdfHighFidelityTile[] {
  const nextTiles =
    typeof updater === "function" ? updater(previousTiles) : updater;
  const retainedUrls = new Set(nextTiles.map((tile) => tile.objectUrl));
  for (const tile of previousTiles) {
    if (!retainedUrls.has(tile.objectUrl)) {
      revokeObjectUrl(tile.objectUrl);
    }
  }
  return nextTiles;
}

export function revokePdfHighFidelityTileUrls({
  tiles,
  revokeObjectUrl,
}: {
  tiles: PdfHighFidelityTile[];
  revokeObjectUrl: (objectUrl: string) => void;
}) {
  for (const tile of tiles) {
    revokeObjectUrl(tile.objectUrl);
  }
}

export function canvasToPngBlob(
  canvas: HTMLCanvasElement,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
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
  objectUrl,
}: {
  spec: HighFidelityTileSpec;
  displayedScale: number;
  objectUrl: string;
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
    objectUrl,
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

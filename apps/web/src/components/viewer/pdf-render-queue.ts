type QueuedPdfRender = {
  id: number;
  label: string;
  started: boolean;
  canceled: boolean;
  enqueuedAt: number;
  runStartedAt: number | null;
  run: () => Promise<void>;
};

export type PdfRenderQueueTicket = {
  cancel: (reason?: string) => void;
};

export type PdfRenderQueue = {
  enqueue: (label: string, run: () => Promise<void>) => PdfRenderQueueTicket;
};

type PdfRenderQueueOptions = {
  concurrency?: number;
  debugLogs?: boolean;
  now?: () => number;
};

export function createPdfRenderQueue({
  concurrency = 1,
  debugLogs = false,
  now = () => performance.now(),
}: PdfRenderQueueOptions = {}): PdfRenderQueue {
  let nextId = 1;
  let activeCount = 0;
  const queue: QueuedPdfRender[] = [];

  function log(event: string, extra: Record<string, unknown> = {}) {
    if (!debugLogs) return;
    console.log("[pdf:render-queue]", {
      event,
      queueSize: queue.length,
      activeRenderCount: activeCount,
      ...extra,
    });
  }

  function pump() {
    while (activeCount < concurrency && queue.length > 0) {
      const next = queue.shift();
      if (!next) return;
      if (next.canceled) {
        log("skip-canceled-before-start", {
          id: next.id,
          label: next.label,
        });
        continue;
      }

      next.started = true;
      next.runStartedAt = now();
      activeCount += 1;
      log("start", {
        id: next.id,
        label: next.label,
        waitMs: Math.round((next.runStartedAt - next.enqueuedAt) * 10) / 10,
      });
      void next
        .run()
        .catch((err) => {
          if (!next.canceled) {
            console.warn("[pdf:render-queue:error]", {
              id: next.id,
              label: next.label,
              err,
            });
          }
        })
        .finally(() => {
          const finishedAt = now();
          activeCount = Math.max(0, activeCount - 1);
          log("complete", {
            id: next.id,
            label: next.label,
            durationMs:
              next.runStartedAt === null
                ? null
                : Math.round((finishedAt - next.runStartedAt) * 10) / 10,
            totalMs: Math.round((finishedAt - next.enqueuedAt) * 10) / 10,
            canceled: next.canceled,
          });
          pump();
        });
    }
  }

  return {
    enqueue(label, run) {
      const item: QueuedPdfRender = {
        id: nextId++,
        label,
        started: false,
        canceled: false,
        enqueuedAt: now(),
        runStartedAt: null,
        run,
      };
      queue.push(item);
      log("enqueue", { id: item.id, label });
      pump();

      return {
        cancel: (reason = "stale") => {
          if (item.canceled) return;
          item.canceled = true;
          if (!item.started) {
            const idx = queue.indexOf(item);
            if (idx >= 0) queue.splice(idx, 1);
          }
          log("cancel", {
            id: item.id,
            label,
            reason,
            started: item.started,
            waitMs: item.started
              ? null
              : Math.round((now() - item.enqueuedAt) * 10) / 10,
          });
        },
      };
    },
  };
}

// pdf.js rasterizes on its worker thread, so a small amount of overlap lets
// neighbouring pages and the detail tile sharpen together after a zoom settle
// without starving main-thread compositing.
const SHARED_PDF_RENDER_CONCURRENCY = 3;

const sharedPdfRenderQueue = createPdfRenderQueue({
  concurrency: SHARED_PDF_RENDER_CONCURRENCY,
});

export function enqueuePdfRender(
  label: string,
  run: () => Promise<void>,
): PdfRenderQueueTicket {
  return sharedPdfRenderQueue.enqueue(label, run);
}

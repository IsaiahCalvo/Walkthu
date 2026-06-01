import type { PdfErrorReason } from "@embedpdf/models";
import type { RenderCapability } from "@embedpdf/plugin-render/react";

export type PdfRenderTask = ReturnType<RenderCapability["renderPage"]>;

export type QueuedPdfRender = {
  abort: (reason: PdfErrorReason) => void;
  abortQueued: () => void;
};

type RenderQueueJob = {
  id: string;
  documentId: string;
  label: "preview" | "full";
  pageIndex: number;
  start: () => PdfRenderTask | null;
  priority: number;
  aborted: boolean;
};

const MAX_PARALLEL_RENDER_TASKS = 1;
const renderQueue: RenderQueueJob[] = [];
const activeRenderTasks = new Map<string, PdfRenderTask>();

function pumpRenderQueue() {
  while (activeRenderTasks.size < MAX_PARALLEL_RENDER_TASKS) {
    renderQueue.sort((a, b) => a.priority - b.priority);
    const job = renderQueue.shift();
    if (!job) return;
    if (job.aborted) continue;

    const task = job.start();
    if (task) {
      activeRenderTasks.set(job.id, task);
      continue;
    }
  }
}

export function enqueuePdfRender({
  documentId,
  id,
  label,
  pageIndex,
  priority,
  start,
}: {
  documentId: string;
  id: string;
  label: "preview" | "full";
  pageIndex: number;
  priority: number;
  start: (finish: () => void) => PdfRenderTask | null;
}): QueuedPdfRender {
  if (label === "full") {
    for (let index = renderQueue.length - 1; index >= 0; index -= 1) {
      const queued = renderQueue[index];
      if (
        queued.documentId === documentId &&
        queued.pageIndex === pageIndex &&
        queued.label === "preview"
      ) {
        queued.aborted = true;
        renderQueue.splice(index, 1);
      }
    }
  }

  for (let index = renderQueue.length - 1; index >= 0; index -= 1) {
    if (renderQueue[index].id === id) {
      renderQueue.splice(index, 1);
    }
  }

  const job = {
    id,
    documentId,
    label,
    pageIndex,
    priority,
    aborted: false,
    start: () => start(() => {
      activeRenderTasks.delete(id);
      queueMicrotask(pumpRenderQueue);
    }),
  };
  renderQueue.push(job);
  queueMicrotask(pumpRenderQueue);

  return {
    abortQueued: () => {
      if (job.aborted) return;
      const queuedIndex = renderQueue.findIndex((queuedJob) => queuedJob.id === id);
      if (queuedIndex >= 0) {
        job.aborted = true;
        renderQueue.splice(queuedIndex, 1);
      }
    },
    abort: (reason) => {
      if (job.aborted) return;
      job.aborted = true;
      const queuedIndex = renderQueue.findIndex((queuedJob) => queuedJob.id === id);
      if (queuedIndex >= 0) {
        renderQueue.splice(queuedIndex, 1);
        return;
      }
      activeRenderTasks.get(id)?.abort(reason);
    },
  };
}

export function resetPrototypeRenderQueueForTest() {
  renderQueue.splice(0, renderQueue.length);
  activeRenderTasks.clear();
}

export function getPrototypeRenderQueueSnapshotForTest() {
  return {
    activeIds: Array.from(activeRenderTasks.keys()),
    queued: renderQueue.map((job) => ({
      id: job.id,
      documentId: job.documentId,
      label: job.label,
      pageIndex: job.pageIndex,
      priority: job.priority,
      aborted: job.aborted,
    })),
  };
}

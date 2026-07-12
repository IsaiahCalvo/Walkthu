import type { PdfPageSize } from "./pdf-base-scale-model";
import { PDF_DPI_FACTOR } from "./pdf-render-math";
import { settlePromiseUnlessAborted } from "./abortable-promise";

export const PDF_GEOMETRY_MAX_CONCURRENCY = 4;

function positiveInteger(value: number, fallback: number) {
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

export type PdfPageGeometryPriority = "foreground" | "background";

type ScheduledGeometryTask = {
  run: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  priority: PdfPageGeometryPriority;
  state: "queued" | "running" | "settled";
};

type ScheduledGeometryRead<T> = {
  promise: Promise<T>;
  promote: () => void;
};

export type PdfPageGeometryScheduler = {
  schedule: <T>(
    priority: PdfPageGeometryPriority,
    run: () => Promise<T>,
  ) => ScheduledGeometryRead<T>;
};

export function createPdfPageGeometryScheduler({
  concurrency = PDF_GEOMETRY_MAX_CONCURRENCY,
}: {
  concurrency?: number;
} = {}): PdfPageGeometryScheduler {
  const maxConcurrency = positiveInteger(
    concurrency,
    PDF_GEOMETRY_MAX_CONCURRENCY,
  );
  const foregroundQueue: ScheduledGeometryTask[] = [];
  const backgroundQueue: ScheduledGeometryTask[] = [];
  let activeLoads = 0;

  const pump = () => {
    while (activeLoads < maxConcurrency) {
      const next = foregroundQueue.shift() ?? backgroundQueue.shift();
      if (!next) return;
      next.state = "running";
      activeLoads += 1;
      void Promise.resolve()
        .then(next.run)
        .then(next.resolve, next.reject)
        .finally(() => {
          next.state = "settled";
          activeLoads = Math.max(0, activeLoads - 1);
          pump();
        });
    }
  };

  return {
    schedule<T>(
      priority: PdfPageGeometryPriority,
      run: () => Promise<T>,
    ): ScheduledGeometryRead<T> {
      let task!: ScheduledGeometryTask;
      const promise = new Promise<T>((resolve, reject) => {
        task = {
          run,
          resolve: (value) => resolve(value as T),
          reject,
          priority,
          state: "queued",
        };
        if (priority === "foreground") foregroundQueue.push(task);
        else backgroundQueue.push(task);
        pump();
      });
      return {
        promise,
        promote: () => {
          if (task.state !== "queued" || task.priority !== "background") {
            return;
          }
          const queuedIndex = backgroundQueue.indexOf(task);
          if (queuedIndex === -1) return;
          backgroundQueue.splice(queuedIndex, 1);
          task.priority = "foreground";
          foregroundQueue.push(task);
          pump();
        },
      };
    },
  };
}

const sharedPdfPageGeometryScheduler = createPdfPageGeometryScheduler();

export type PdfGeometryDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getViewport: (input: { scale: number }) => {
      width: number;
      height: number;
    };
  }>;
};

export type PdfPageGeometryLoadResult = {
  sizes: Record<number, PdfPageSize>;
  requestedPageIndices: number[];
  failedPageIndices: number[];
  complete: boolean;
  exact: boolean;
  stale: boolean;
};

export type PdfPageGeometryCache = {
  entries: Map<
    number,
    {
      promise: Promise<PdfPageSize | null>;
      priority: PdfPageGeometryPriority;
      promote: () => void;
    }
  >;
  scheduler: PdfPageGeometryScheduler;
  isCurrent: () => boolean;
};

export function createPdfPageGeometryCache({
  maxConcurrency,
  scheduler,
  isCurrent = () => true,
}: {
  maxConcurrency?: number;
  scheduler?: PdfPageGeometryScheduler;
  isCurrent?: () => boolean;
} = {}): PdfPageGeometryCache {
  return {
    entries: new Map(),
    scheduler:
      scheduler ??
      (maxConcurrency === undefined
        ? sharedPdfPageGeometryScheduler
        : createPdfPageGeometryScheduler({ concurrency: maxConcurrency })),
    isCurrent,
  };
}

function readPageSize(
  document: PdfGeometryDocument,
  pageIndex: number,
  cache?: PdfPageGeometryCache,
  signal?: AbortSignal,
  priority: PdfPageGeometryPriority = "foreground",
  isStale: () => boolean = () => false,
): ScheduledGeometryRead<PdfPageSize | null> {
  const scheduledRead = (
    cache?.scheduler ?? sharedPdfPageGeometryScheduler
  ).schedule(priority, async () => {
    if (signal?.aborted || isStale() || (cache && !cache.isCurrent())) {
      return null;
    }
    const page = await document.getPage(pageIndex + 1);
    if (signal?.aborted || isStale() || (cache && !cache.isCurrent())) {
      return null;
    }
    const viewport = page.getViewport({ scale: PDF_DPI_FACTOR });
    if (
      !Number.isFinite(viewport.width) ||
      viewport.width <= 0 ||
      !Number.isFinite(viewport.height) ||
      viewport.height <= 0
    ) {
      return null;
    }
    return { width: viewport.width, height: viewport.height };
  });
  return {
    promote: scheduledRead.promote,
    promise: (async () => {
      try {
        const settledRead = await settlePromiseUnlessAborted(
          scheduledRead.promise,
          signal,
        );
        return settledRead.aborted ? null : settledRead.value;
      } catch {
        return null;
      }
    })(),
  };
}

function loadPageSize(
  document: PdfGeometryDocument,
  pageIndex: number,
  cache?: PdfPageGeometryCache,
  signal?: AbortSignal,
  priority: PdfPageGeometryPriority = "foreground",
  isStale: () => boolean = () => false,
) {
  const cached = cache?.entries.get(pageIndex);
  if (cached) {
    if (priority === "foreground" && cached.priority === "background") {
      cached.promote();
    }
    return cached.promise;
  }

  const pageRead = readPageSize(
    document,
    pageIndex,
    cache,
    signal,
    priority,
    isStale,
  );
  const pending = pageRead.promise.then((size) => {
    if (
      size === null &&
      cache?.entries.get(pageIndex)?.promise === pending
    ) {
      // Failed and stale reads are never considered ready. A later explicit
      // preparation can retry a transient PDF.js proxy failure.
      cache.entries.delete(pageIndex);
    }
    return size;
  });
  cache?.entries.set(pageIndex, {
    promise: pending,
    priority,
    promote: pageRead.promote,
  });
  return pending;
}

async function loadPageSizeForRequest(
  document: PdfGeometryDocument,
  pageIndex: number,
  cache: PdfPageGeometryCache | undefined,
  signal: AbortSignal | undefined,
  priority: PdfPageGeometryPriority,
  isStale: () => boolean,
) {
  const inheritedBackgroundRead =
    priority === "foreground" &&
    cache?.entries.get(pageIndex)?.priority === "background";
  const size = await loadPageSize(
    document,
    pageIndex,
    cache,
    signal,
    priority,
    isStale,
  );
  if (
    size ||
    !inheritedBackgroundRead ||
    signal?.aborted ||
    isStale() ||
    (cache && !cache.isCurrent())
  ) {
    return size;
  }

  // An inactive background caller may have owned the cached queued read.
  // Foreground navigation retries once after that canceled entry is evicted.
  return loadPageSize(
    document,
    pageIndex,
    cache,
    signal,
    priority,
    isStale,
  );
}

function loadResult({
  sizes,
  requestedPageIndices,
  failedPageIndices,
  complete,
}: {
  sizes: Record<number, PdfPageSize>;
  requestedPageIndices: number[];
  failedPageIndices: number[];
  complete: boolean;
}): PdfPageGeometryLoadResult {
  return {
    sizes,
    requestedPageIndices,
    failedPageIndices,
    complete,
    exact: complete && failedPageIndices.length === 0,
    stale: !complete,
  };
}

export async function loadPdfPageGeometry({
  document,
  isStale,
  firstPageIndex = 1,
  lastPageIndex = document.numPages - 1,
  cache,
  signal,
  concurrency = PDF_GEOMETRY_MAX_CONCURRENCY,
  priority = "foreground",
  yieldBetweenBatches,
}: {
  document: PdfGeometryDocument;
  isStale: () => boolean;
  firstPageIndex?: number;
  lastPageIndex?: number;
  cache?: PdfPageGeometryCache;
  signal?: AbortSignal;
  concurrency?: number;
  priority?: PdfPageGeometryPriority;
  yieldBetweenBatches?: () => Promise<void>;
}): Promise<PdfPageGeometryLoadResult> {
  const sizes: Record<number, PdfPageSize> = {};
  const failedPageIndices: number[] = [];
  const firstIndex = Math.max(0, firstPageIndex);
  const lastIndex = Math.min(document.numPages - 1, lastPageIndex);
  const requestedPageIndices =
    lastIndex < firstIndex
      ? []
      : Array.from(
          { length: lastIndex - firstIndex + 1 },
          (_, offset) => firstIndex + offset,
        );
  const batchSize = positiveInteger(
    concurrency,
    PDF_GEOMETRY_MAX_CONCURRENCY,
  );

  // Background callers start after page one supplies the document-wide
  // fallback. A jump can include page one when it needs exact geometry sooner.
  for (let offset = 0; offset < requestedPageIndices.length; offset += batchSize) {
    if (signal?.aborted || isStale()) {
      return loadResult({
        sizes,
        requestedPageIndices,
        failedPageIndices,
        complete: false,
      });
    }
    const batch = requestedPageIndices.slice(offset, offset + batchSize);
    const batchSizes = await Promise.all(
      batch.map((pageIndex) =>
        loadPageSizeForRequest(
          document,
          pageIndex,
          cache,
          signal,
          priority,
          isStale,
        ),
      ),
    );
    if (signal?.aborted || isStale()) {
      return loadResult({
        sizes,
        requestedPageIndices,
        failedPageIndices,
        complete: false,
      });
    }
    batch.forEach((pageIndex, index) => {
      const size = batchSizes[index];
      if (size) sizes[pageIndex] = size;
      else failedPageIndices.push(pageIndex);
    });

    const hasAnotherBatch = offset + batchSize < requestedPageIndices.length;
    if (hasAnotherBatch && yieldBetweenBatches) {
      await yieldBetweenBatches();
      if (signal?.aborted || isStale()) {
        return loadResult({
          sizes,
          requestedPageIndices,
          failedPageIndices,
          complete: false,
        });
      }
    }
  }

  return loadResult({
    sizes,
    requestedPageIndices,
    failedPageIndices,
    complete: true,
  });
}

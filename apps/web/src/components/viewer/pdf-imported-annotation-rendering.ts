import { inMarksTurn } from "./pdf-marks-turn";
import { readOriginalBoxPaint, type BoxPaint } from "./pdf-imported-shape-source-paint";
import { traceOperations } from "@/lib/appearance-paths";
import { importedPathKind, readImportedMark, type MarkReading } from "@/lib/imported-mark-shape";
import { PT_PER_PAGE_PX } from "./markup-units";
import { readImportedShapeFrame, type ImportedShapeFrame } from "@/lib/imported-shape-frame";

// Pinned pdf.js 5.x public enum values. Keeping these tiny constants local avoids
// eagerly evaluating the browser-only pdf.js bundle in Node-based model tests.
export const PDF_ANNOTATION_MODE_DISABLE = 0;
export const PDF_ANNOTATION_MODE_ENABLE = 1;
export const PDF_OP_DEPENDENCY = 1;
export const PDF_OP_BEGIN_ANNOTATION = 80;
export const PDF_OP_END_ANNOTATION = 81;
export const MAX_PDF_ANNOTATION_APPEARANCES_PER_PAGE = 1_000;
export const MAX_PDF_ANNOTATION_OPERATOR_COUNT = 1_000_000;
export const MAX_PDF_ANNOTATION_APPEARANCE_PASSES = 12;
export const MAX_PDF_ANNOTATION_ATLAS_PIXELS = 24_000_000;
export const MAX_PDF_ANNOTATION_TOTAL_RENDER_PIXELS = 48_000_000;
export const PDF_ANNOTATION_APPEARANCE_DEADLINE_MS = 8_000;

const PDF_DPI_FACTOR = 96 / 72;
const MAX_ATLAS_EDGE = 15_000;
const TARGET_APPEARANCE_RASTER_SCALE = 2;

const controlledAnnotationSubtypes = new Set([
  "circle",
  "freetext",
  "highlight",
  "ink",
  "line",
  "polygon",
  "polyline",
  "redact",
  "square",
  "squiggly",
  "stamp",
  "strikeout",
  "underline",
]);

export type PdfAnnotationOperationRange = {
  start: number;
  end: number;
};

type AnnotationBox = {
  subtype?: string;
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  sourceBox?: { left: number; top: number; width: number; height: number };
  inkPaths?: Array<Array<{ x: number; y: number }>>;
  lineCorners?: [{ x: number; y: number }, { x: number; y: number }];
  metadata?: { lineEndings?: string[] };
};

type PdfAnnotationOperatorList = {
  fnArray: number[];
  argsArray: unknown[];
};

type PdfAnnotationAppearanceViewport = {
  rotation?: number;
  width: number;
  height: number;
  convertToViewportPoint?: (x: number, y: number) => number[];
};

type PdfAnnotationAppearanceRenderTask = {
  promise: Promise<void>;
  cancel: () => void;
};

export type PdfAnnotationAppearancePage = {
  getOperatorList: (params: {
    intent: string;
    annotationMode: number;
  }) => Promise<PdfAnnotationOperatorList>;
  getViewport: (params: { scale: number }) => PdfAnnotationAppearanceViewport;
  render: (params: {
    annotationMode: number;
    background: string;
    canvas: HTMLCanvasElement;
    canvasContext: CanvasRenderingContext2D;
    operationsFilter: (index: number) => boolean;
    viewport: PdfAnnotationAppearanceViewport;
  }) => PdfAnnotationAppearanceRenderTask;
};

export type PdfImportedAnnotationAppearance = {
  sourceFrame?: ImportedShapeFrame;
  centerPainted?: boolean;
  originalPaint?: Partial<BoxPaint>;
  /** What the picture says of a pen mark, a line or a mark on words. */
  reading?: MarkReading;
  canvas: HTMLCanvasElement;
  rasterScale: number;
};

export type PdfImportedAnnotationAppearanceResult = {
  appearances: Map<string, PdfImportedAnnotationAppearance>;
  passCount: number;
  rasterScale: number;
  unsupportedIds: string[];
};

function abortError(message = "PDF annotation appearance rendering was canceled.") {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortError();
}

/**
 * A place another app marked for redaction. Nothing is covered yet, so it always
 * shows as our own redactions do. Its own picture may be missing, or a black box
 * that hides words the file still holds (Survey, pdfRedactionSafety.js).
 */
export const isWaitingRedaction = (subtype: string | undefined) => subtype?.toLowerCase() === "redact";

export function isControlledImportedPdfAnnotation(subtype: string | undefined) {
  return controlledAnnotationSubtypes.has(subtype?.toLowerCase() ?? "");
}

export function annotationOperationRanges(
  fnArray: number[],
  argsArray: unknown[],
): Map<string, PdfAnnotationOperationRange> {
  const ranges = new Map<string, PdfAnnotationOperationRange>();
  let active: { id: string; start: number } | null = null;
  for (let index = 0; index < fnArray.length; index += 1) {
    if (fnArray[index] === PDF_OP_BEGIN_ANNOTATION) {
      const args = argsArray[index];
      const id = Array.isArray(args) ? args[0] : null;
      active = typeof id === "string" ? { id, start: index } : null;
      continue;
    }
    if (fnArray[index] === PDF_OP_END_ANNOTATION && active) {
      ranges.set(active.id, { start: active.start, end: index });
      active = null;
    }
  }
  return ranges;
}

/** Reads a pen mark's or a line's picture, in the units of its source box. */
export function readAppearanceMark(
  ops: PdfAnnotationOperatorList,
  range: PdfAnnotationOperationRange,
  annotation: AnnotationBox,
  viewport: PdfAnnotationAppearanceViewport,
): MarkReading | null {
  const kind = importedPathKind(annotation.subtype ?? "");
  if (!kind || !viewport.convertToViewportPoint) return null;
  const { left, top } = sourceAppearanceBox(annotation);
  // A page can say that its own unit is more than a point; lines are read in points.
  const [x0, y0] = viewport.convertToViewportPoint(0, 0);
  const [x1, y1] = viewport.convertToViewportPoint(1, 0);
  const unit = Math.hypot(x1! - x0!, y1! - y0!) / PDF_DPI_FACTOR || 1;
  const painted = traceOperations(ops, range.start, range.end)?.map((path) => ({
    ...path,
    width: path.width * unit,
    dash: path.dash.map((run) => run * unit),
    runs: path.runs.map((run) => ({
      ...run,
      points: run.points.map((point) => {
        const [x, y] = viewport.convertToViewportPoint!(point.x, point.y);
        return { x: x! - left, y: y! - top };
      }),
    })),
  }));
  return painted
    ? readImportedMark(kind, painted, {
        corners: annotation.lineCorners,
        endings: annotation.metadata?.lineEndings,
        inkCount: annotation.inkPaths?.length,
      })
    : null;
}

/** What a mark's picture says of its paint, for the bar and for a new colour. */
function paintOf(reading: MarkReading): Partial<BoxPaint> {
  const { color, opacity, widthPt, lineStyle, fillColor, fillOpacity, ends } = reading;
  return {
    color, opacity, lineStyle, fillColor, fillOpacity, ends,
    ...(widthPt ? { widthPx: Math.min(200, widthPt / PT_PER_PAGE_PX) } : {}),
  };
}

function sourceAppearanceBox(annotation: AnnotationBox) {
  return annotation.sourceBox ?? annotation;
}

function boxesOverlap(leftAnnotation: AnnotationBox, rightAnnotation: AnnotationBox) {
  const left = sourceAppearanceBox(leftAnnotation);
  const right = sourceAppearanceBox(rightAnnotation);
  return (
    left.left < right.left + right.width &&
    left.left + left.width > right.left &&
    left.top < right.top + right.height &&
    left.top + left.height > right.top
  );
}

export function planAnnotationAppearancePasses<T extends AnnotationBox>(
  annotations: T[],
): T[][] {
  const passes: T[][] = [];
  for (const annotation of annotations) {
    const pass = passes.find((candidate) =>
      candidate.every((placed) => !boxesOverlap(placed, annotation)),
    );
    if (pass) pass.push(annotation);
    else passes.push([annotation]);
  }
  return passes;
}

async function waitForRenderTask({
  task,
  signal,
  timeoutMs,
}: {
  task: PdfAnnotationAppearanceRenderTask;
  signal?: AbortSignal;
  timeoutMs: number;
}) {
  throwIfAborted(signal);
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      callback();
    };
    const cancel = (error: Error) => {
      try {
        task.cancel();
      } catch {
        // A completed pdf.js render no longer needs cancellation.
      }
      finish(() => reject(error));
    };
    const onAbort = () => cancel(abortError());
    const timer = window.setTimeout(
      () => cancel(abortError("PDF annotation appearance rendering timed out.")),
      Math.max(timeoutMs, 1),
    );
    signal?.addEventListener("abort", onAbort, { once: true });
    void task.promise.then(
      () => finish(resolve),
      (error) => finish(() => reject(error)),
    );
  });
}

async function waitForBoundedPromise<T>({
  promise,
  signal,
  timeoutMs,
}: {
  promise: Promise<T>;
  signal?: AbortSignal;
  timeoutMs: number;
}) {
  throwIfAborted(signal);
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      callback();
    };
    const onAbort = () => finish(() => reject(abortError()));
    const timer = window.setTimeout(
      () =>
        finish(() =>
          reject(abortError("PDF annotation appearance loading timed out.")),
        ),
      Math.max(timeoutMs, 1),
    );
    signal?.addEventListener("abort", onAbort, { once: true });
    void promise.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error)),
    );
  });
}

function boundedRasterScale(viewport: PdfAnnotationAppearanceViewport) {
  const pagePixels = viewport.width * viewport.height;
  const longestEdge = Math.max(viewport.width, viewport.height);
  if (!Number.isFinite(pagePixels) || pagePixels <= 0 || longestEdge <= 0) return 0;
  return Math.min(
    TARGET_APPEARANCE_RASTER_SCALE,
    Math.sqrt(MAX_PDF_ANNOTATION_ATLAS_PIXELS / pagePixels),
    MAX_ATLAS_EDGE / longestEdge,
  );
}

type AppearanceRequest = {
  page: PdfAnnotationAppearancePage;
  annotations: AnnotationBox[];
  signal?: AbortSignal;
  now?: () => number;
};

export function renderImportedPdfAnnotationAppearances(
  request: AppearanceRequest,
): Promise<PdfImportedAnnotationAppearanceResult> {
  return inMarksTurn(() => renderAppearancesNow(request), request.signal);
}

async function renderAppearancesNow({
  page,
  annotations,
  signal,
  now = () => performance.now(),
}: AppearanceRequest): Promise<PdfImportedAnnotationAppearanceResult> {
  throwIfAborted(signal);
  const startedAt = now();
  const boundedAnnotations = annotations.slice(
    0,
    MAX_PDF_ANNOTATION_APPEARANCES_PER_PAGE,
  );
  const unsupportedIds = annotations
    .slice(MAX_PDF_ANNOTATION_APPEARANCES_PER_PAGE)
    .map((annotation) => annotation.id);
  const operatorList = await waitForBoundedPromise({
    promise: page.getOperatorList({
      intent: "display",
      annotationMode: PDF_ANNOTATION_MODE_ENABLE,
    }),
    signal,
    timeoutMs: PDF_ANNOTATION_APPEARANCE_DEADLINE_MS,
  });
  throwIfAborted(signal);
  if (
    operatorList.fnArray.length !== operatorList.argsArray.length ||
    operatorList.fnArray.length > MAX_PDF_ANNOTATION_OPERATOR_COUNT
  ) {
    return {
      appearances: new Map(),
      passCount: 0,
      rasterScale: 0,
      unsupportedIds: annotations.map((annotation) => annotation.id),
    };
  }
  if (now() - startedAt >= PDF_ANNOTATION_APPEARANCE_DEADLINE_MS) {
    return {
      appearances: new Map(),
      passCount: 0,
      rasterScale: 0,
      unsupportedIds: annotations.map((annotation) => annotation.id),
    };
  }
  const ranges = annotationOperationRanges(
    operatorList.fnArray,
    operatorList.argsArray,
  );
  const renderable = boundedAnnotations.filter((annotation) => {
    if (ranges.has(annotation.id)) return true;
    unsupportedIds.push(annotation.id);
    return false;
  });
  const naturalViewport = page.getViewport({ scale: PDF_DPI_FACTOR });
  const rasterScale = boundedRasterScale(naturalViewport);
  if (rasterScale <= 0) {
    unsupportedIds.push(...renderable.map((annotation) => annotation.id));
    return {
      appearances: new Map(),
      passCount: 0,
      rasterScale: 0,
      unsupportedIds,
    };
  }
  const viewport = page.getViewport({
    scale: PDF_DPI_FACTOR * rasterScale,
  });
  const atlasWidth = Math.max(1, Math.ceil(viewport.width));
  const atlasHeight = Math.max(1, Math.ceil(viewport.height));
  const atlasPixels = atlasWidth * atlasHeight;
  const passLimit = Math.max(
    1,
    Math.min(
      MAX_PDF_ANNOTATION_APPEARANCE_PASSES,
      Math.floor(MAX_PDF_ANNOTATION_TOTAL_RENDER_PIXELS / atlasPixels),
    ),
  );
  const plannedPasses = planAnnotationAppearancePasses(renderable);
  const passes = plannedPasses.slice(0, passLimit);
  for (const pass of plannedPasses.slice(passLimit)) {
    unsupportedIds.push(...pass.map((annotation) => annotation.id));
  }

  const appearances = new Map<string, PdfImportedAnnotationAppearance>();
  let executedPassCount = 0;
  appearancePasses: for (
    let passIndex = 0;
    passIndex < passes.length;
    passIndex += 1
  ) {
    const pass = passes[passIndex];
    throwIfAborted(signal);
    const elapsedMs = now() - startedAt;
    if (elapsedMs >= PDF_ANNOTATION_APPEARANCE_DEADLINE_MS) {
      for (const remainingPass of passes.slice(passIndex)) {
        unsupportedIds.push(...remainingPass.map((annotation) => annotation.id));
      }
      break;
    }
    const includedOperations = new Uint8Array(operatorList.fnArray.length);
    for (const annotation of pass) {
      const range = ranges.get(annotation.id);
      if (!range) continue;
      includedOperations.fill(1, range.start, range.end + 1);
    }
    const atlas = document.createElement("canvas");
    atlas.width = atlasWidth;
    atlas.height = atlasHeight;
    const context = atlas.getContext("2d", { alpha: true });
    if (!context) {
      unsupportedIds.push(...pass.map((annotation) => annotation.id));
      atlas.width = 0;
      atlas.height = 0;
      continue;
    }
    const task = page.render({
      annotationMode: PDF_ANNOTATION_MODE_ENABLE,
      background: "rgba(0,0,0,0)",
      canvas: atlas,
      canvasContext: context,
      operationsFilter: (index) =>
        operatorList.fnArray[index] === PDF_OP_DEPENDENCY ||
        includedOperations[index] === 1,
      viewport,
    });
    try {
      await waitForRenderTask({
        task,
        signal,
        timeoutMs: PDF_ANNOTATION_APPEARANCE_DEADLINE_MS - elapsedMs,
      });
      executedPassCount += 1;
      for (
        let annotationIndex = 0;
        annotationIndex < pass.length;
        annotationIndex += 1
      ) {
        throwIfAborted(signal);
        if (now() - startedAt >= PDF_ANNOTATION_APPEARANCE_DEADLINE_MS) {
          unsupportedIds.push(
            ...pass.slice(annotationIndex).map((annotation) => annotation.id),
          );
          for (const remainingPass of passes.slice(passIndex + 1)) {
            unsupportedIds.push(
              ...remainingPass.map((annotation) => annotation.id),
            );
          }
          break appearancePasses;
        }
        const annotation = pass[annotationIndex]!;
        const sourceBox = sourceAppearanceBox(annotation);
        const sourceX = Math.max(0, Math.floor(sourceBox.left * rasterScale));
        const sourceY = Math.max(0, Math.floor(sourceBox.top * rasterScale));
        const sourceWidth = Math.min(
          atlasWidth - sourceX,
          Math.max(1, Math.ceil(sourceBox.width * rasterScale)),
        );
        const sourceHeight = Math.min(
          atlasHeight - sourceY,
          Math.max(1, Math.ceil(sourceBox.height * rasterScale)),
        );
        if (sourceWidth <= 0 || sourceHeight <= 0) {
          unsupportedIds.push(annotation.id);
          continue;
        }
        const isBox = /^(square|circle)$/i.test(annotation.subtype ?? "");
        const range = ranges.get(annotation.id)!;
        const reading = readAppearanceMark(operatorList, range, annotation, naturalViewport);
        const sourceFrame = isBox
          ? readImportedShapeFrame(operatorList, range.start, sourceBox, naturalViewport.rotation ?? 0)
          : undefined;
        const canvas = document.createElement("canvas");
        canvas.width = sourceFrame ? Math.min(MAX_ATLAS_EDGE, Math.max(1, Math.ceil(sourceFrame.width * rasterScale))) : sourceWidth;
        canvas.height = sourceFrame ? Math.min(MAX_ATLAS_EDGE, Math.max(1, Math.ceil(sourceFrame.height * rasterScale))) : sourceHeight;
        canvas.style.display = "block";
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        const cropContext = canvas.getContext("2d", { alpha: true });
        if (!cropContext) {
          unsupportedIds.push(annotation.id);
          canvas.width = 0;
          canvas.height = 0;
          continue;
        }
        if (sourceFrame) {
          // The atlas includes the tilt. Undo it in the crop so the editable
          // CSS box can apply the current angle once, including after resize.
          cropContext.translate(canvas.width / 2, canvas.height / 2);
          cropContext.scale(canvas.width / sourceFrame.width, canvas.height / sourceFrame.height);
          cropContext.rotate(-sourceFrame.rotation * Math.PI / 180);
          cropContext.drawImage(
            atlas, sourceX, sourceY, sourceWidth, sourceHeight,
            sourceX / rasterScale - sourceBox.left - sourceBox.width / 2,
            sourceY / rasterScale - sourceBox.top - sourceBox.height / 2,
            sourceWidth / rasterScale, sourceHeight / rasterScale,
          );
        } else {
          cropContext.drawImage(atlas, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, sourceWidth, sourceHeight);
        }
        // PDF.js omits /IC on its public square/circle objects; their transparent
        // appearance tells us whether the middle can actually be picked.
        const center = isBox && cropContext.getImageData
          ? cropContext.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data
          : undefined;
        appearances.set(annotation.id, { canvas, rasterScale, ...(sourceFrame ? { sourceFrame } : {}),
          ...(center ? {centerPainted: Boolean(center[3])} : {}),
          ...(isBox ? {originalPaint:readOriginalBoxPaint(operatorList,range.start,range.end,center)} : {}),
          ...(reading ? {
            reading,
            originalPaint: paintOf(reading),
            ...(importedPathKind(annotation.subtype ?? "") === "polygon" ? { centerPainted: (reading.fillColor ?? "none") !== "none" } : {}),
          } : {}),
        });
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        for (const appearance of appearances.values()) {
          appearance.canvas.width = 0;
          appearance.canvas.height = 0;
        }
        appearances.clear();
        throw error;
      }
      executedPassCount += 1;
      unsupportedIds.push(...pass.map((annotation) => annotation.id));
    } finally {
      atlas.width = 0;
      atlas.height = 0;
    }
  }

  return {
    appearances,
    passCount: executedPassCount,
    rasterScale,
    unsupportedIds: Array.from(new Set(unsupportedIds)),
  };
}

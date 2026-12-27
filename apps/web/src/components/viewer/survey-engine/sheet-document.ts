// One "sheet document" for the Survey page engine: every page Walkthru shows,
// in the order it shows them, from every floor's file (KAL-953).
//
// Survey's engine (vendor/survey-viewer, PdfjsViewerContainer) takes either a
// file to open or a ready-made document: anything with `numPages` and
// `getPage(n)`, the way Survey's own page views work
// (src/utils/pageViewDocument.js). Walkthru's floors are separate files, and a
// floor can be a photo, so this builds that document object:
//   - a page of a floor's PDF is that file's own page (nothing parsed twice),
//     turned by the page's view turn;
//   - a blank page draws white at its picked size, with its paper's lines;
//   - a photo floor is one page that draws the photo.
// A new object is made whenever the pages, their order or their turns change,
// and the engine lays the new one out (its raster cache keys on the object).

import { composeTransforms, drawPaperOnCanvas, pagePaperMarks } from "@/vendor/survey-viewer/src/utils/blankPagePaper.js";
import { normalizeQuarterTurn, type QuarterTurn } from "./coords";

/** The part of a pdf.js document this uses. */
export type PdfDocLike = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
};

/** The part of a pdf.js page this uses (and passes on). */
export type PdfPageLike = {
  rotate: number;
  pageNumber: number;
  getViewport: (options: { scale: number; rotation?: number }) => ViewportLike;
  [key: string]: unknown;
};

export type ViewportLike = {
  width: number;
  height: number;
  scale: number;
  rotation: number;
  transform: number[];
  [key: string]: unknown;
};

/** A decoded photo floor: drawn at `width` x `height` CSS px (0.75 pt each). */
export type SheetImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
};

export type SheetPageSpec =
  | { key: string; kind: "pdf"; floorId: string; sourcePageIndex: number; turn?: number }
  | {
      key: string;
      kind: "blank";
      floorId: string;
      /** The picked size; without one the page takes its source page's size. */
      widthPt?: number;
      heightPt?: number;
      /** The paper whose lines it shows (Survey's Template page). */
      paper?: string;
      sourcePageIndex?: number;
      turn?: number;
    }
  | { key: string; kind: "image"; floorId: string; turn?: number };

export type SheetDocumentInput = {
  pages: readonly SheetPageSpec[];
  floorDocs: ReadonlyMap<string, PdfDocLike>;
  floorImages?: ReadonlyMap<string, SheetImage>;
  /** Names what the pages are, for the engine's caches. */
  fingerprint: string;
  /** False keeps no small pictures of the pages on this device. */
  keepPreviews?: boolean;
  /** Told a file page's size, its own /Rotate applied, when the page is read. */
  onFilePageSize?: (floorId: string, sourcePageIndex: number, size: { width: number; height: number }) => void;
};

export type SheetDocument = PdfDocLike & {
  fingerprints: [string, null];
  /** The Walkthru page key ("floorId:pageIndex") of page n (1-based). */
  pageKeyAt: (pageNumber: number) => string | null;
  /** Page number (1-based) of a page key, or 0. */
  pageNumberOf: (pageKey: string) => number;
  /** The view turn of page n (1-based). */
  turnAt: (pageNumber: number) => QuarterTurn;
  /** The file page n (1-based) comes from; null for a blank page or a photo. */
  sourceDocAt: (pageNumber: number) => PdfDocLike | null;
  /**
   * The file, page of it and view turn the engine's drawing workers draw page
   * n (1-based) from (Survey's utils/pagePreviewSource.js); null for a blank
   * page or a photo.
   */
  previewSourceAt: (pageNumber: number) => { doc: PdfDocLike; page: number; rot: QuarterTurn } | null;
  /** Read by the engine: false keeps no page previews on this device. */
  keepPreviews: boolean;
  specs: readonly SheetPageSpec[];
  getOutline: () => Promise<null>;
  getDestination: () => Promise<null>;
  getPageIndex: () => Promise<number>;
  destroy: () => Promise<void>;
};

const IMAGE_PT_PER_PX = 0.75;
const normalizeRotation = (value: number) => ((Math.round(value) % 360) + 360) % 360;

type ViewportOptions = { scale?: number; rotation?: number; offsetX?: number; offsetY?: number; dontFlip?: boolean };

/** pdf.js's own viewport maths for a page of `width` x `height` points. */
export function sheetViewport(width: number, height: number, options: ViewportOptions = {}): ViewportLike {
  const scale = Number(options.scale) || 1;
  const rotation = normalizeRotation(options.rotation ?? 0);
  const offsetX = options.offsetX ?? 0;
  const offsetY = options.offsetY ?? 0;
  // As pdf.js PageViewport: [x0, y0, x1, y1] = [0, 0, width, height].
  let a: number, b: number, c: number, d: number;
  switch (rotation) {
    case 90:
      a = 0; b = 1; c = 1; d = 0;
      break;
    case 180:
      a = -1; b = 0; c = 0; d = 1;
      break;
    case 270:
      a = 0; b = -1; c = -1; d = 0;
      break;
    default:
      a = 1; b = 0; c = 0; d = -1;
  }
  if (options.dontFlip) {
    c = -c;
    d = -d;
  }
  const centerX = width / 2;
  const centerY = height / 2;
  let offsetCanvasX: number;
  let offsetCanvasY: number;
  let vw: number;
  let vh: number;
  if (a === 0) {
    offsetCanvasX = Math.abs(centerY - 0) * scale + offsetX;
    offsetCanvasY = Math.abs(centerX - 0) * scale + offsetY;
    vw = height * scale;
    vh = width * scale;
  } else {
    offsetCanvasX = Math.abs(centerX - 0) * scale + offsetX;
    offsetCanvasY = Math.abs(centerY - 0) * scale + offsetY;
    vw = width * scale;
    vh = height * scale;
  }
  const transform = [
    a * scale,
    b * scale,
    c * scale,
    d * scale,
    offsetCanvasX - a * scale * centerX - c * scale * centerY,
    offsetCanvasY - b * scale * centerX - d * scale * centerY,
  ];
  const viewport: ViewportLike = {
    width: vw,
    height: vh,
    scale,
    rotation,
    offsetX,
    offsetY,
    viewBox: [0, 0, width, height],
    userUnit: 1,
    rawDims: { pageWidth: width, pageHeight: height, pageX: 0, pageY: 0 },
    transform,
    clone: (next: ViewportOptions = {}) => sheetViewport(width, height, { ...options, ...next }),
    convertToViewportPoint: (x: number, y: number) => [
      transform[0] * x + transform[2] * y + transform[4],
      transform[1] * x + transform[3] * y + transform[5],
    ],
    convertToPdfPoint: (x: number, y: number) => {
      const det = transform[0] * transform[3] - transform[1] * transform[2];
      const px = x - transform[4];
      const py = y - transform[5];
      return [(transform[3] * px - transform[2] * py) / det, (-transform[1] * px + transform[0] * py) / det];
    },
  };
  return viewport;
}

type RenderOptions = {
  canvasContext?: CanvasRenderingContext2D;
  viewport?: ViewportLike;
  transform?: number[] | null;
};

function emptyTextStream() {
  return typeof ReadableStream === "function"
    ? new ReadableStream({ start: (controller) => controller.close() })
    : null;
}

/** A page Walkthru draws itself: blank paper, or a photo over it. */
function makeDrawnPage(
  pageNumber: number,
  width: number,
  height: number,
  turn: QuarterTurn,
  image: SheetImage | null,
  paper?: string,
): PdfPageLike {
  const lines = paper ? pagePaperMarks(paper, { width, height }) : [];
  const page: PdfPageLike = {
    pageNumber,
    rotate: turn,
    view: [0, 0, width, height],
    userUnit: 1,
    ref: null,
    isPureXfa: false,
    getViewport: (options: ViewportOptions = {}) =>
      sheetViewport(width, height, { ...options, rotation: options.rotation ?? turn }),
    render: ({ canvasContext: ctx, viewport, transform }: RenderOptions = {}) => {
      try {
        if (ctx && viewport) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
          if (lines.length) {
            const own = Array.isArray(transform) && transform.length === 6 ? transform : [1, 0, 0, 1, 0, 0];
            drawPaperOnCanvas(ctx, lines, composeTransforms(own, viewport.transform));
          }
          if (image) {
            if (Array.isArray(transform) && transform.length === 6) {
              ctx.transform(transform[0], transform[1], transform[2], transform[3], transform[4], transform[5]);
            }
            const t = viewport.transform;
            ctx.transform(t[0], t[1], t[2], t[3], t[4], t[5]);
            // PDF space runs bottom up; the photo's top row sits at y = height.
            ctx.transform(1, 0, 0, -1, 0, height);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(image.source, 0, 0, width, height);
          }
          ctx.restore();
        }
      } catch {
        // A drawn page never fails to render.
      }
      return { promise: Promise.resolve(), cancel() {}, onContinue: null };
    },
    getTextContent: async () => ({ items: [], styles: {}, lang: null }),
    streamTextContent: emptyTextStream,
    getAnnotations: async () => [],
    getStructTree: async () => null,
    getJSActions: async () => ({}),
    getOperatorList: async () => ({ fnArray: [], argsArray: [], lastChunk: true }),
    cleanup: () => true,
  };
  return page;
}

/** A floor's own page, numbered and turned as the sheet shows it. */
function wrapPdfPage(page: PdfPageLike, pageNumber: number, turn: QuarterTurn): PdfPageLike {
  if (!turn && page.pageNumber === pageNumber) return page;
  const rotate = normalizeRotation((page.rotate || 0) + turn);
  return new Proxy(page, {
    get(target, prop) {
      if (prop === "rotate") return rotate;
      if (prop === "pageNumber") return pageNumber;
      if (prop === "getViewport") {
        return (options: ViewportOptions = {}) =>
          target.getViewport({ ...options, scale: options.scale ?? 1, rotation: options.rotation ?? rotate });
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export function createSheetDocument({
  pages,
  floorDocs,
  floorImages = new Map(),
  fingerprint,
  keepPreviews = true,
  onFilePageSize,
}: SheetDocumentInput): SheetDocument {
  const specs = pages.slice();
  const cache = new Map<number, Promise<PdfPageLike>>();
  const byKey = new Map(specs.map((spec, index) => [spec.key, index + 1]));

  const load = (pageNumber: number): Promise<PdfPageLike> => {
    const spec = specs[pageNumber - 1];
    if (!Number.isInteger(pageNumber) || !spec) {
      return Promise.reject(new Error(`Invalid page request: ${pageNumber}`));
    }
    const turn = normalizeQuarterTurn(spec.turn ?? 0);
    if (spec.kind === "blank") {
      if (spec.widthPt && spec.heightPt) {
        return Promise.resolve(makeDrawnPage(pageNumber, spec.widthPt, spec.heightPt, turn, null, spec.paper));
      }
      const source = floorDocs.get(spec.floorId);
      if (!source) return Promise.resolve(makeDrawnPage(pageNumber, 612, 792, turn, null, spec.paper));
      return source.getPage((spec.sourcePageIndex ?? 0) + 1).then((page) => {
        const size = page.getViewport({ scale: 1 });
        return makeDrawnPage(pageNumber, size.width, size.height, turn, null, spec.paper);
      });
    }
    if (spec.kind === "image") {
      const image = floorImages.get(spec.floorId) ?? null;
      const width = (image?.width ?? 816) * IMAGE_PT_PER_PX;
      const height = (image?.height ?? 1056) * IMAGE_PT_PER_PX;
      if (image) onFilePageSize?.(spec.floorId, 0, { width, height });
      return Promise.resolve(makeDrawnPage(pageNumber, width, height, turn, image));
    }
    const doc = floorDocs.get(spec.floorId);
    if (!doc) return Promise.reject(new Error(`Floor ${spec.floorId} is not open`));
    return doc.getPage(spec.sourcePageIndex + 1).then((page) => {
      if (onFilePageSize) {
        const { width, height } = page.getViewport({ scale: 1 });
        onFilePageSize(spec.floorId, spec.sourcePageIndex, { width, height });
      }
      return wrapPdfPage(page, pageNumber, turn);
    });
  };

  return {
    numPages: specs.length,
    fingerprints: [fingerprint, null],
    keepPreviews,
    specs,
    getPage(pageNumber: number) {
      const n = Number(pageNumber);
      const hit = cache.get(n);
      if (hit) return hit;
      const promise = load(n);
      cache.set(n, promise);
      promise.catch(() => cache.delete(n));
      return promise;
    },
    pageKeyAt: (pageNumber) => specs[pageNumber - 1]?.key ?? null,
    pageNumberOf: (pageKey) => byKey.get(pageKey) ?? 0,
    turnAt: (pageNumber) => normalizeQuarterTurn(specs[pageNumber - 1]?.turn ?? 0),
    sourceDocAt: (pageNumber) => {
      const spec = specs[pageNumber - 1];
      return spec?.kind === "pdf" ? (floorDocs.get(spec.floorId) ?? null) : null;
    },
    previewSourceAt: (pageNumber) => {
      const spec = specs[pageNumber - 1];
      const doc = spec?.kind === "pdf" ? floorDocs.get(spec.floorId) : null;
      return spec?.kind === "pdf" && doc
        ? { doc, page: spec.sourcePageIndex + 1, rot: normalizeQuarterTurn(spec.turn ?? 0) }
        : null;
    },
    // No bookmarks: Walkthru's floors have their own rail.
    getOutline: async () => null,
    getDestination: async () => null,
    getPageIndex: async () => 0,
    // The floors' files belong to use-sheet-document, which closes them.
    destroy: async () => {
      cache.clear();
    },
  };
}

export type EnginePageGeometry = {
  /** The page as Walkthru boxes it: upright (no view turn), /Rotate applied, in points. */
  widthPt: number;
  heightPt: number;
  /** The file page's own /Rotate (Walkthru's data-page-rotation). */
  pageRotation: number;
  turn: QuarterTurn;
};

export async function readPageGeometry(doc: SheetDocument, pageNumber: number): Promise<EnginePageGeometry> {
  const page = await doc.getPage(pageNumber);
  const turn = doc.turnAt(pageNumber);
  const pageRotation = ((((page.rotate || 0) - turn) % 360) + 360) % 360;
  const upright = page.getViewport({ scale: 1, rotation: pageRotation });
  return { widthPt: upright.width, heightPt: upright.height, pageRotation, turn };
}

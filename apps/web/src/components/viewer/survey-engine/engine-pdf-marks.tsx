"use client";

// What came with the PDF, on one of the engine's pages. Survey's engine draws
// the page with a signature, a button or a watermark in it and no other
// annotation, because each app draws the rest itself: here the marks you can pick (rectangles, ink, text
// highlights...), what can't be edited (filled form fields, notes), and links.

import "./engine-pdf-marks.css";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { DEFAULT_LAYER_ID } from "@/lib/annotation-layers";
import PdfjsLinkLayer from "@/vendor/survey-viewer/src/components/PdfjsLinkLayer.jsx";
import { isDrawnWithThePage } from "@/vendor/survey-viewer/src/utils/pdfFormPaint.js";
import { PdfImportedAnnotationOverlay } from "../pdf-imported-annotation-overlay";
import {
  isControlledImportedPdfAnnotation,
  renderImportedPdfAnnotationAppearances,
  type PdfImportedAnnotationAppearance,
} from "../pdf-imported-annotation-rendering";
import { useImportedPdfAnnotationEditPageScope } from "../pdf-imported-annotation-overlay-edit-context";
import { mapPdfAnnotation, type PdfImportedAnnotation } from "../pdf-imported-annotations";
import { FormFieldLayer, useLiveFormWidgets } from "../form-fields/form-field-layer";
import type { FormWidgets } from "../form-fields/pdf-form-fields";
import { useFileMarksHidden } from "../layers/file-marks-hidden";
import { publishPagePdfMarks } from "../pdf-marks-picture";
import { PdfRasterCanvasHost } from "../pdf-raster-canvas";
import {
  hasImportedPaint,
  importedPaintPaths,
  resolveImportedPaint,
  supportsImportedPaint,
} from "../selection/imported-mark-paint";
import { usePdfImportedAnnotations } from "../use-pdf-imported-annotations";
import type { ToolId } from "../viewer-toolbar";
import { ENGINE_PT_PER_CSS_PX } from "./coords";
import type { PdfDocLike, SheetDocument } from "./sheet-document";
import { uprightPdfPage, type UprightPdfPage } from "./upright-pdf-page";

const CSS_PX_PER_PT = 1 / ENGINE_PT_PER_CSS_PX;
/** Pages this far outside the view keep their marks drawn. */
const KEEP_NEAR_PX = 1600;

function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let at = node.parentElement; at; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

export function EnginePdfMarks({
  sheet,
  pageNumber,
  pageKey,
  floorId,
  assetId,
  pageIndex,
  sourcePageIndex,
  pageRotation,
  width,
  height,
  frameStyle,
  boxStyle,
  activeTool,
  textSelect,
  links,
  onOpenPage,
}: {
  sheet: SheetDocument;
  /** The page's place in the sheet, from 1. */
  pageNumber: number;
  pageKey: string;
  floorId: string;
  /** The floor's file, which the values of its form fields hang off. */
  assetId: string | null;
  pageIndex: number;
  /** The file page it shows: its own, or the one it is a copy of. */
  sourcePageIndex: number;
  /** The file's own turn; the user's turn is the box's. */
  pageRotation: number;
  width: number;
  height: number;
  /** How the page's marks lie on the page: the zoomed frame, and the turned box in it. */
  frameStyle: CSSProperties;
  boxStyle: CSSProperties;
  activeTool: ToolId;
  textSelect: boolean;
  links: boolean;
  onOpenPage: (pageNumber: number) => void;
}) {
  const probeRef = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [page, setPage] = useState<UprightPdfPage | null>(null);

  useEffect(() => {
    const probe = probeRef.current;
    if (!probe) return;
    setHost(probe.closest<HTMLElement>(".survey-pdfjs-page-div"));
    const observer = new IntersectionObserver(([entry]) => setNear(Boolean(entry?.isIntersecting)), {
      root: scrollParent(probe),
      rootMargin: `${KEEP_NEAR_PX}px`,
    });
    observer.observe(probe);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near || page) return;
    let cancelled = false;
    sheet.getPage(pageNumber).then(
      (loaded) => {
        if (!cancelled) setPage(uprightPdfPage(loaded, pageRotation));
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [near, page, pageNumber, pageRotation, sheet]);

  const marks = usePdfImportedAnnotations({
    floorId,
    pageIndex,
    pageKey,
    viewportScale: CSS_PX_PER_PT,
    retainAnnotationAppearances: near,
  });
  const { annotations, annotationAppearances, loadAnnotationAppearances, setSelectedAnnotationIds } = marks;
  const hidden = useFileMarksHidden();
  useEffect(() => {
    if (hidden) setSelectedAnnotationIds([]);
  }, [hidden, setSelectedAnnotationIds]);
  // The phone's bundled plan can't save a change to these, so there they only show.
  const canPick = useImportedPdfAnnotationEditPageScope(pageKey) !== null && !textSelect;
  useEffect(() => {
    if (near && page) void loadAnnotationAppearances(page);
  }, [loadAnnotationAppearances, near, page]);
  // Pictures of the page (its thumbnail, the Home card) show the marks as they are here.
  useEffect(() => {
    if (!near || !page || hidden || !annotationAppearances.size) return;
    return publishPagePdfMarks(pageKey, "marks", { marks: annotations, appearances: annotationAppearances, width, height });
  }, [annotationAppearances, annotations, height, hidden, near, page, pageKey, width]);

  // Survey's link layer reads one page and, for a link inside the file, the
  // file's own list of places.
  const linkSource = useMemo(() => {
    const file: PdfDocLike | null = links ? sheet.sourceDocAt(pageNumber) : null;
    if (!page || !file) return null;
    const asked = file as PdfDocLike & {
      getDestination?: (name: string) => Promise<unknown>;
      getPageIndex?: (ref: unknown) => Promise<number>;
    };
    return {
      numPages: file.numPages,
      getPage: async () => page,
      getDestination: async (name: string) => (await asked.getDestination?.(name)) ?? null,
      getPageIndex: async (ref: unknown) => (await asked.getPageIndex?.(ref)) ?? 0,
    };
  }, [links, page, pageNumber, sheet]);
  const file = near && assetId ? sheet.sourceDocAt(pageNumber) : null;
  const formWidgets = useLiveFormWidgets(file);
  const openFilePage = useCallback(
    (filePage: number) => {
      const target = sheet.pageNumberOf(`${floorId}:${filePage - 1}`);
      if (target) onOpenPage(target);
    },
    [floorId, onOpenPage, sheet],
  );

  const [highlights, highlightIds] = useMemo(() => {
    const all = marks.annotations.filter(isHighlight);
    return [all.filter((mark) => !mark.hidden), new Set(all.map((mark) => mark.id))];
  }, [marks.annotations]);

  return (
    <>
      <div ref={probeRef} aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
      {near && page ? (
        <>
          <PdfHighlights
            host={host}
            frameStyle={frameStyle}
            boxStyle={boxStyle}
            highlights={hidden ? [] : highlights}
            appearances={marks.annotationAppearances}
          />
          <FixedPdfMarks page={page} pageKey={pageKey} width={width} height={height} live={formWidgets} fieldsOnly={hidden} />
          {file && assetId && formWidgets ? (
            <FormFieldLayer
              file={file}
              widgets={formWidgets}
              filePage={sourcePageIndex + 1}
              assetId={assetId}
              live={textSelect || activeTool === "pan" || activeTool === "select"}
            />
          ) : null}
          <PdfjsLinkLayer
            pdf={linkSource}
            pageNumber={sourcePageIndex + 1}
            interactive={!textSelect && (activeTool === "pan" || activeTool === "select")}
            onInternalNavigate={openFilePage}
          />
          {hidden ? null : <PdfImportedAnnotationOverlay
            sourcePageIndex={sourcePageIndex}
            width={width}
            height={height}
            // The box zooms as a whole, in the engine's CSS.
            userScale={1}
            pageKey={pageKey}
            // Text select owns its drags: the page's words lie under the marks.
            activeTool={canPick ? activeTool : "pan"}
            annotations={marks.annotations}
            annotationAppearances={marks.annotationAppearances}
            paintedByPageIds={highlightIds}
            unsupportedAppearanceIds={marks.unsupportedAppearanceIds}
            selectedAnnotationId={marks.selectedAnnotationId}
            selectedAnnotationIds={marks.selectedAnnotationIds}
            onSelectionChange={marks.setSelectedAnnotationIds}
            onAnnotationsChange={marks.setAnnotations}
          />}
        </>
      ) : null}
    </>
  );
}

const isFormField = (mark: PdfImportedAnnotation) => mark.subtype.toLowerCase() === "widget";
const isHighlight = (mark: PdfImportedAnnotation) => mark.subtype.toLowerCase() === "highlight";

/**
 * The pictures of the PDF's highlights, in a second box laid over the page the
 * same way as the first, so they tint the words instead of covering them.
 * Picking them is still the overlay's work.
 */
function PdfHighlights({
  host,
  frameStyle,
  boxStyle,
  highlights,
  appearances,
}: {
  host: HTMLElement | null;
  frameStyle: CSSProperties;
  boxStyle: CSSProperties;
  highlights: PdfImportedAnnotation[];
  appearances: ReadonlyMap<string, PdfImportedAnnotationAppearance>;
}) {
  if (!host || !highlights.length) return null;
  return createPortal(
    <div data-pdf-highlights aria-hidden style={{ ...frameStyle, zIndex: 1, pointerEvents: "none" }}>
      <div style={boxStyle}>
        {highlights.map((mark) => {
          const appearance = appearances.get(mark.copySourceId ?? mark.id);
          const style: CSSProperties = {
            position: "absolute",
            left: mark.left,
            top: mark.top,
            width: mark.width,
            height: mark.height,
            transform: `rotate(${mark.rotation}deg)`,
          };
          if (supportsImportedPaint(mark) && hasImportedPaint(mark.style)) {
            const paint = resolveImportedPaint(mark, appearance?.originalPaint);
            const { solid, outline, strokeWidth } = importedPaintPaths(mark, paint);
            return (
              <svg key={mark.id} data-pdf-highlight={mark.id} data-mark-layer={DEFAULT_LAYER_ID} viewBox={`0 0 ${mark.width} ${mark.height}`} style={style}>
                {solid ? <path d={solid} fill={paint.color} fillOpacity={paint.opacity} /> : null}
                {outline ? <path d={outline} fill="none" stroke={paint.color} strokeOpacity={paint.opacity} strokeWidth={strokeWidth} /> : null}
              </svg>
            );
          }
          return appearance ? (
            <PdfRasterCanvasHost
              key={mark.id}
              copy={Boolean(mark.copySourceId)}
              canvas={appearance.canvas}
              data-pdf-highlight={mark.id}
              data-mark-layer={DEFAULT_LAYER_ID}
              style={style}
            />
          ) : null;
        })}
      </div>
    </div>,
    host,
  );
}

/**
 * Notes and other marks Walkthru shows but can't edit, and the form fields
 * where they are not live. A signature, a button and a watermark come with the
 * page's own picture (`isDrawnWithThePage`).
 */
function FixedPdfMarks({
  page,
  pageKey,
  width,
  height,
  live,
  fieldsOnly,
}: {
  page: UprightPdfPage;
  pageKey: string;
  width: number;
  height: number;
  /** Form fields on the page as real ones: their pictures stay off it. */
  live: FormWidgets | null;
  /** The marks are hidden with their layer: only the form fields show. */
  fieldsOnly: boolean;
}) {
  const [drawnAll, setDrawn] = useState<
    Array<{ mark: PdfImportedAnnotation; appearance: PdfImportedAnnotationAppearance }>
  >([]);
  useEffect(() => {
    const abort = new AbortController();
    const canvases: HTMLCanvasElement[] = [];
    void (async () => {
      const marks = (await page.getAnnotations({ intent: "display" }))
        .filter((raw) => !isControlledImportedPdfAnnotation(raw.subtype) && raw.subtype !== "Popup" && !isDrawnWithThePage(raw))
        .map((raw, index) => mapPdfAnnotation(raw, index, page, pageKey, CSS_PX_PER_PT))
        .filter((mark): mark is PdfImportedAnnotation => mark !== null);
      if (!marks.length || abort.signal.aborted) return;
      const { appearances } = await renderImportedPdfAnnotationAppearances({
        page,
        annotations: marks,
        signal: abort.signal,
      });
      for (const { canvas } of appearances.values()) canvases.push(canvas);
      setDrawn(
        marks.flatMap((mark) => {
          const appearance = appearances.get(mark.id);
          return appearance ? [{ mark, appearance }] : [];
        }),
      );
    })().catch((err: unknown) => {
      if (!abort.signal.aborted) console.warn("[pdf:fixed-marks:load-failed]", { pageKey, err });
    });
    return () => {
      abort.abort();
      for (const canvas of canvases) canvas.width = canvas.height = 0;
    };
  }, [page, pageKey]);
  const drawn = useMemo(
    () => (fieldsOnly ? drawnAll.filter(({ mark }) => isFormField(mark)) : drawnAll),
    [drawnAll, fieldsOnly],
  );
  useEffect(() => {
    if (!drawn.length) return;
    return publishPagePdfMarks(pageKey, "fixed", {
      marks: drawn.map(({ mark }) => mark),
      appearances: new Map(drawn.map(({ mark, appearance }) => [mark.id, appearance])),
      width,
      height,
    });
  }, [drawn, height, pageKey, width]);
  if (!drawn.length) return null;
  return (
    <div data-pdf-fixed-marks aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ zIndex: 5 }}>
      {drawn.filter(({ mark }) => !live?.has(mark.id)).map(({ mark, appearance }) => (
        <PdfRasterCanvasHost
          key={mark.id}
          canvas={appearance.canvas}
          data-pdf-fixed-mark={mark.subtype}
          data-mark-layer={isFormField(mark) ? undefined : DEFAULT_LAYER_ID}
          style={{ position: "absolute", left: mark.left, top: mark.top, width: mark.width, height: mark.height }}
        />
      ))}
    </div>
  );
}

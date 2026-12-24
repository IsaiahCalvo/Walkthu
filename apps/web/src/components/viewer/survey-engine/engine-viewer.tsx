"use client";

// The plan's pages under Survey's page engine (KAL-953, Nightly
// "survey-page-engine"). Survey's PdfjsViewerContainer draws the pages,
// scrolls, pans, pinches, zooms and sharpens them, exactly as Survey does.
// Walkthru's own layers (Nodes, marks, search hits) stay Walkthru's: each
// engine page gets one Walkthru page box ([data-page-key]) inside the
// engine's per-page overlay host, and Walkthru's layers find their boxes by
// key as they always have (pin-layer/page-wrapper-portal.tsx).
//
// The box keeps Walkthru's page geometry: the upright page at 96/72 CSS px
// per point (as react-pdf drew it), turned by the page's view turn inside a
// frame the turned size, scaled to the engine page by the engine's own
// `--survey-page-scale` (1 px per point at 100%) times 0.75, in CSS, so it
// follows every engine layout in the same frame.

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  PdfjsViewerContainer,
  type SurveyEngineHandle,
  type SurveyEnginePageChange,
  type SurveyEngineZoomChange,
} from "@/vendor/survey-viewer";
import type { RailSearchResult } from "../floor-rail-model";
import { SearchHighlightOverlay } from "../pdf-search-highlight-overlay";
import { registerTextPage, type TextPage } from "../text-highlight/page-text-registry";
import type { ToolId } from "../viewer-toolbar";
import { ENGINE_PT_PER_CSS_PX } from "./coords";
import { EnginePdfMarks } from "./engine-pdf-marks";
import { ENGINE_UNDER_PANELS, EngineSideRoom } from "./engine-side-room";
import { installEditCancelOnPinch } from "./edit-cancel-on-pinch";
import { readPageGeometry, type EnginePageGeometry, type SheetDocument, type SheetPageSpec } from "./sheet-document";

const CSS_PX_PER_PT = 1 / ENGINE_PT_PER_CSS_PX;

export type SheetPageInfo = {
  spec: SheetPageSpec;
  pageIndex: number;
  /** The floor's active asset id, for PDF floors. */
  assetId: string | null;
  /** A copy shows another page of its file (pdf-renderer-pages.tsx). */
  copyOf: number | null;
  blank: boolean;
};

/** One Walkthru page box inside one engine page's overlay host. */
const SheetPageHost = memo(function SheetPageHost({
  sheet,
  pageNumber,
  info,
  geometry,
  activeTool,
  pdfLinks,
  searchResults,
  activeSearchResultId,
  textSelect,
  onOpenPage,
}: {
  sheet: SheetDocument;
  pageNumber: number;
  info: SheetPageInfo;
  activeTool: ToolId;
  pdfLinks: boolean;
  onOpenPage: (pageNumber: number) => void;
  textSelect: boolean;
  geometry: EnginePageGeometry;
  searchResults: RailSearchResult[] | undefined;
  activeSearchResultId: string | null;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  // Survey's pageReveal.css keeps a page's drawing hidden until its marks
  // layer is on the page; Walkthru's layers mount into this box.
  useLayoutEffect(() => {
    const page = boxRef.current?.closest<HTMLElement>(".survey-pdfjs-page-div");
    if (!page) return;
    page.setAttribute("data-marks-layer", "walkthru");
    page.setAttribute("data-walkthru-page-key", info.spec.key);
    return () => {
      page.removeAttribute("data-walkthru-page-key");
    };
  }, [info.spec.key]);

  const width = geometry.widthPt * CSS_PX_PER_PT;
  const height = geometry.heightPt * CSS_PX_PER_PT;
  const quarter = geometry.turn === 90 || geometry.turn === 270;
  const frameWidth = quarter ? height : width;
  const frameHeight = quarter ? width : height;
  const { spec } = info;
  const isImage = spec.kind === "image";
  const frameStyle: CSSProperties = {
    position: "absolute",
    left: 0,
    top: 0,
    width: frameWidth,
    height: frameHeight,
    transformOrigin: "0 0",
    transform: `scale(calc(var(--survey-page-scale, 1) * ${ENGINE_PT_PER_CSS_PX}))`,
  };
  const boxStyle: CSSProperties = {
    position: "absolute",
    width,
    height,
    left: (frameWidth - width) / 2,
    top: (frameHeight - height) / 2,
    transform: geometry.turn ? `rotate(${geometry.turn}deg)` : undefined,
    transformOrigin: "center",
  };
  return (
    <div
      data-page-frame={spec.key}
      style={{
        ...frameStyle,
        "--page-box-scale": `calc(var(--survey-page-scale, 1) * ${ENGINE_PT_PER_CSS_PX})`,
        pointerEvents: "none",
      } as CSSProperties}
    >
      <div
        ref={boxRef}
        data-page-key={spec.key}
        data-page-index={info.copyOf === null && !info.blank ? info.pageIndex : undefined}
        data-copy-of={info.copyOf ?? undefined}
        data-blank-page={info.blank ? "" : undefined}
        data-page-rotation={isImage ? undefined : geometry.pageRotation}
        data-view-rotation={geometry.turn || undefined}
        data-page-width-pt={isImage ? undefined : geometry.widthPt}
        data-page-height-pt={isImage ? undefined : geometry.heightPt}
        data-pdf-asset-id={info.assetId ?? undefined}
        data-pdf-page-inline-offset={isImage ? undefined : 0}
        data-survey-engine-page=""
        style={{
          ...boxStyle,
          // The engine's canvas is the page: this box only carries the layers.
          backgroundColor: "transparent",
          overflow: "visible",
          // In text select the drag goes through to the engine's text layer.
          pointerEvents: textSelect ? "none" : "auto",
        }}
      >
        {spec.kind === "pdf" ? (
          <EnginePdfMarks
            sheet={sheet}
            pageNumber={pageNumber}
            pageKey={spec.key}
            floorId={spec.floorId}
            pageIndex={info.pageIndex}
            sourcePageIndex={spec.sourcePageIndex}
            pageRotation={geometry.pageRotation}
            width={width}
            height={height}
            frameStyle={frameStyle}
            boxStyle={boxStyle}
            activeTool={activeTool}
            textSelect={textSelect}
            links={pdfLinks}
            onOpenPage={onOpenPage}
          />
        ) : null}
        {searchResults?.length ? (
          <SearchHighlightOverlay
            width={width}
            height={height}
            // Matches are in this box's own units (4/3 px a point); the box
            // zooms as a whole.
            userScale={1}
            highlights={searchResults}
            activeSearchResultId={activeSearchResultId}
          />
        ) : null}
        {isImage ? null : (
          <>
            {/* Paper and Page grid (paper-overlays.ts, page-grid.ts): hidden
                unless <html> turns them on, as on the react-pdf pages. */}
            <div
              data-pdf-page-paper
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ zIndex: 4, "--page-paper-px-per-pt": CSS_PX_PER_PT } as CSSProperties}
            />
            <div
              data-pdf-page-grid
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ zIndex: 4, "--page-grid-px-per-pt": CSS_PX_PER_PT } as CSSProperties}
            />
          </>
        )}
      </div>
    </div>
  );
});

export type EngineViewerProps = {
  viewerId: string;
  document: SheetDocument | null;
  pages: ReadonlyMap<string, SheetPageInfo>;
  tabActive: boolean;
  activeTool: ToolId;
  /** The PDF's own links open on a click (the phone's bundled plan has no way to open one). */
  pdfLinks?: boolean;
  textSelect: boolean;
  /** Whose text selection the engine's text layers hold (selection-mode.tsx). */
  selectionOwner: string | null;
  engineRef: MutableRefObject<SurveyEngineHandle | null>;
  searchResultsByPage: Record<string, RailSearchResult[]>;
  activeSearchResultId: string | null;
  onDocumentLoaded?: () => void;
  onPageChanged?: (pageNumber: number) => void;
  onZoomChanged?: (scale: number, fitMode: SurveyEngineZoomChange["fitMode"]) => void;
  onZoomPhase?: (phase: "gesture-start" | "settle", source?: string) => void;
  onPageRendered?: (pageNumber: number) => void;
};

export function EngineViewer({
  viewerId,
  document: sheet,
  pages,
  tabActive,
  activeTool,
  pdfLinks = true,
  textSelect,
  selectionOwner,
  engineRef,
  searchResultsByPage,
  activeSearchResultId,
  onDocumentLoaded,
  onPageChanged,
  onZoomChanged,
  onZoomPhase,
  onPageRendered,
}: EngineViewerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const editCancelRef = useRef<ReturnType<typeof installEditCancelOnPinch> | null>(null);
  const [overlayHosts, setOverlayHosts] = useState<Record<number, HTMLElement>>({});
  const failedPages = useRef<{ doc: SheetDocument | null; pages: Set<number> }>({ doc: null, pages: new Set() });
  const [geometry, setGeometry] = useState<{ doc: SheetDocument | null; pages: Record<number, EnginePageGeometry> }>({
    doc: null,
    pages: {},
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const cancel = installEditCancelOnPinch(host);
    editCancelRef.current = cancel;
    return () => {
      cancel.uninstall();
      editCancelRef.current = null;
    };
  }, []);

  // Text picked with Select's text mode is Walkthru's (selection-mode.tsx
  // reads [data-pdf-text-selection-layer]); the engine's pdf.js text layers
  // carry that mark while the mode is on.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !textSelect || !selectionOwner) return;
    const mark = () => {
      host.querySelectorAll<HTMLElement>(".pdfjsTextLayer").forEach((layer) => {
        if (layer.dataset.pdfTextSelectionLayer !== selectionOwner) {
          layer.dataset.pdfTextSelectionLayer = selectionOwner;
        }
      });
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(host, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [selectionOwner, textSelect]);

  // Each page's box size, read from its page once the engine lays it out.
  useEffect(() => {
    if (!sheet) return;
    let cancelled = false;
    const wanted = Object.keys(overlayHosts)
      .map(Number)
      .filter((n) => !(geometry.doc === sheet && geometry.pages[n]));
    if (!wanted.length) return;
    // Failures are kept per sheet document; a new document asks again.
    if (failedPages.current.doc !== sheet) failedPages.current = { doc: sheet, pages: new Set() };
    const failed = failedPages.current.pages;
    const fresh = wanted.filter((n) => !failed.has(n));
    if (!fresh.length) return;
    void Promise.all(
      fresh.map((n) =>
        Promise.all([readPageGeometry(sheet, n), sheet.getPage(n)]).then(
          ([g, page]) => {
            // The text marks and the measurement labels read the page's words.
            const pageKey = sheet.pageKeyAt(n);
            if (pageKey && !cancelled) {
              // Marks sit on the upright page, whatever way the user turned it.
              const upright = (options: { scale: number }) => page.getViewport({ ...options, rotation: g.pageRotation });
              const words = page as unknown as TextPage;
              registerTextPage(pageKey, { getTextContent: () => words.getTextContent(), getViewport: upright });
            }
            return [n, g] as const;
          },
          () => null,
        ),
      ),
    ).then((results) => {
      if (cancelled) return;
      // A page that can't be read (a broken page, an index past the end)
      // is asked once, so its failure never loops this effect.
      fresh.forEach((n, i) => {
        if (!results[i]) failed.add(n);
      });
      if (!results.some(Boolean)) return;
      setGeometry((prev) => {
        const pagesNow = prev.doc === sheet ? { ...prev.pages } : {};
        for (const result of results) if (result) pagesNow[result[0]] = result[1];
        return { doc: sheet, pages: pagesNow };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [geometry, overlayHosts, sheet]);

  useEffect(() => {
    if (!sheet) return;
    return () => sheet.specs.forEach((spec) => registerTextPage(spec.key, null));
  }, [sheet]);

  const callbacks = useRef({ onDocumentLoaded, onPageChanged, onZoomChanged, onZoomPhase, onPageRendered });
  useEffect(() => {
    callbacks.current = { onDocumentLoaded, onPageChanged, onZoomChanged, onZoomPhase, onPageRendered };
  });

  // The engine's overlay hosts, one per page div (mounted or not), found in
  // the DOM. The engine's own onPageContainersChange only fires when its
  // mounted window moves, so a page div that arrives with the page sizes is
  // picked up here too, at most once a frame.
  const scanFrameRef = useRef<number | null>(null);
  const scanOverlayHosts = useCallback(() => {
    if (scanFrameRef.current !== null) return;
    scanFrameRef.current = requestAnimationFrame(() => {
      scanFrameRef.current = null;
      const host = hostRef.current;
      if (!host) return;
      const next: Record<number, HTMLElement> = {};
      host.querySelectorAll<HTMLElement>('[data-pdfjs-page-overlay-host="true"]').forEach((overlay) => {
        const n = Number(overlay.getAttribute("data-overlay-page"));
        if (Number.isInteger(n) && n > 0) next[n] = overlay;
      });
      setOverlayHosts((prev) => {
        const a = Object.keys(prev);
        const b = Object.keys(next);
        if (a.length === b.length && b.every((k) => prev[Number(k)] === next[Number(k)])) return prev;
        return next;
      });
    });
  }, []);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    scanOverlayHosts();
    const observer = new MutationObserver(scanOverlayHosts);
    observer.observe(host, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (scanFrameRef.current !== null) cancelAnimationFrame(scanFrameRef.current);
      scanFrameRef.current = null;
    };
  }, [scanOverlayHosts]);
  const handlePageContainers = useCallback(() => scanOverlayHosts(), [scanOverlayHosts]);
  const handlePageChanged = useCallback((event: SurveyEnginePageChange) => {
    callbacks.current.onPageChanged?.(event.currentPageNumber);
  }, []);
  const handleZoomChanged = useCallback((event: SurveyEngineZoomChange) => {
    callbacks.current.onZoomChanged?.(event.raw.scale, event.fitMode);
  }, []);
  const handleZoomPhase = useCallback((phase: "gesture-start" | "settle", detail?: unknown) => {
    // A pinch or wheel zoom takes the plan away from a half-drawn edit.
    if (phase === "gesture-start") editCancelRef.current?.cancelAll();
    callbacks.current.onZoomPhase?.(phase, (detail as { source?: string } | undefined)?.source);
  }, []);
  const handleLoaded = useCallback(() => callbacks.current.onDocumentLoaded?.(), []);
  const handleRendered = useCallback(
    (event: { pageNumber: number }) => callbacks.current.onPageRendered?.(event.pageNumber),
    [],
  );

  const openPage = useCallback(
    (pageNumber: number) => {
      engineRef.current?.goToPage(pageNumber);
    },
    [engineRef],
  );

  const portals = useMemo(() => {
    if (!sheet || geometry.doc !== sheet) return null;
    return Object.entries(overlayHosts).map(([key, overlay]) => {
      const n = Number(key);
      const pageKey = sheet.pageKeyAt(n);
      const info = pageKey ? pages.get(pageKey) : undefined;
      const g = geometry.pages[n];
      if (!info || !g) return null;
      return createPortal(
        <SheetPageHost
          sheet={sheet}
          pageNumber={n}
          activeTool={activeTool}
          pdfLinks={pdfLinks}
          onOpenPage={openPage}
          info={info}
          geometry={g}
          searchResults={searchResultsByPage[pageKey!]}
          activeSearchResultId={activeSearchResultId}
          textSelect={textSelect}
        />,
        overlay,
        `${pageKey}@${n}`,
      );
    });
  }, [activeSearchResultId, activeTool, geometry, openPage, overlayHosts, pages, pdfLinks, searchResultsByPage, sheet, textSelect]);

  // Survey's keys skip a viewer behind another tab (utils/tabBehind.js);
  // Walkthru's tab shell only hides it, so the host says so (data-tab-behind).
  return (
    <div
      ref={hostRef}
      data-survey-page-engine=""
      data-testid="survey-page-engine"
      data-tab-behind={tabActive ? undefined : ""}
      className="absolute inset-y-0"
      style={ENGINE_UNDER_PANELS}
    >
      <EngineSideRoom />
      <PdfjsViewerContainer
        ref={(handle) => {
          engineRef.current = handle;
        }}
        id={viewerId}
        documentSource={sheet}
        interactionMode={textSelect ? "TextSelection" : activeTool === "pan" ? "Pan" : "Annotation"}
        textSelectionLayerActive={textSelect}
        textSelectionLayerInteractive={textSelect}
        tabActive={tabActive}
        style={{ position: "absolute", inset: 0 }}
        onDocumentLoaded={handleLoaded}
        onPageChanged={handlePageChanged}
        onZoomChanged={handleZoomChanged}
        onZoomPhase={handleZoomPhase}
        onPageRendered={handleRendered}
        onPageContainersChange={handlePageContainers}
      />
      {portals}
    </div>
  );
}

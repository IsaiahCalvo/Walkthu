"use client";

// The viewer's page and zoom model under Survey's page engine (KAL-953): the
// same shape as useViewerPageNavigation + useViewerZoomControls, so the rail,
// the page field, the zoom chip, search and the Markups list drive the engine
// the way they drive the react-pdf viewer. The engine owns where the view is;
// this only asks it (goToPage, focusPageRect, magnificationModule) and
// listens (onPageChanged, onZoomChanged, the live zoom event).

import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { PageOrderReference } from "@/lib/page-order";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import type { SurveyEngineHandle } from "@/vendor/survey-viewer";
import { deriveSheetEntries, type RailSearchResult } from "../floor-rail-model";
import { spreadIndex, spreadStart, usePageScroll, usePageSpread } from "../page-spread";
import { pinJumpCenter } from "../pin-layer/pin-coords";
import { createLiveScale } from "../viewer-live-scale";
import {
  findSheetEntryByPageNumber,
  getActiveSheetEntry,
  groupSearchResultsByPage,
  updatePdfPageCounts,
  type PdfPageCounts,
} from "../viewer-sheet-navigation";
import { SEARCH_RESULT_MIN_SCALE } from "../viewer-dom-navigation";
import { zoomGlideOn, zoomStepFactor } from "../use-viewer-zoom-controls";
import type { ZoomMode } from "../zoom-controls-model";
import { ENGINE_PT_PER_CSS_PX, fractionToEnginePoint, walkthruScaleToEngineScale } from "./coords";
import type { SheetDocument } from "./sheet-document";
import { hasPagesLaidOut, keepSheetView, nearestPageLeft, pageDrawnWidth, restorePageOffset, sameSpot, type KeptSheetView } from "./sheet-view-keeper";

/** A search hit or a picked mark reads at Walkthru's 150% at least (engine 200%). */
export const ENGINE_FOCUS_MIN_SCALE = walkthruScaleToEngineScale(SEARCH_RESULT_MIN_SCALE);

type EngineRef = MutableRefObject<SurveyEngineHandle | null>;

/** As use-viewer-page-navigation.ts: in the Paged view the arrows turn the page. */
/** Frames to watch for a late zoom after a page change (about a fifth of a second). */
const VIEW_SETTLE_FRAMES = 12;

const PAGE_STEP_KEYS: Partial<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  PageDown: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
  PageUp: -1,
};

function boxOf(pageKey: string): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const key = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(pageKey) : pageKey;
  return document.querySelector<HTMLElement>(`[data-survey-engine-page][data-page-key="${key}"]`);
}

/** A point on a Walkthru page box (its own CSS px, upright) to engine page points. */
function boxPointToEngine(box: HTMLElement, x: number, y: number, turn: number) {
  const width = box.offsetWidth || 1;
  const height = box.offsetHeight || 1;
  return fractionToEnginePoint(
    { xPct: x / width, yPct: y / height },
    { width: width * ENGINE_PT_PER_CSS_PX, height: height * ENGINE_PT_PER_CSS_PX },
    (((turn % 360) + 360) % 360) as 0 | 90 | 180 | 270,
  );
}

export function useEngineNavigation({
  isActive,
  engineRef,
  sheetRef,
  floors,
  nodes,
  pageOrder,
  initialActivePageKey,
  initialZoomMode,
  initialZoomPct = null,
}: {
  isActive: boolean;
  engineRef: EngineRef;
  /** The sheet the engine shows (use-sheet-document.ts), read when asked. */
  sheetRef: MutableRefObject<SheetDocument | null>;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  pageOrder: readonly PageOrderReference[];
  initialActivePageKey: string | null;
  initialZoomMode: ZoomMode;
  /** The engine zoom (Survey's %) the tab last showed, for a custom zoom. */
  initialZoomPct?: number | null;
}) {
  const spread = usePageSpread();
  const [pdfPageCounts, setPdfPageCounts] = useState<PdfPageCounts>({});
  const [searchResults, setSearchResults] = useState<RailSearchResult[]>([]);
  const [activeSearchResultId, setActiveSearchResultId] = useState<string | null>(null);
  const [activePageKey, setActivePageKey] = useState<string | null>(initialActivePageKey);
  const [scale, setScale] = useState(1);
  const [zoomMode, setZoomMode] = useState<ZoomMode>(initialZoomMode);
  const [liveScale] = useState(() => createLiveScale(1));
  const searchResultsByPage = useMemo(() => groupSearchResultsByPage(searchResults), [searchResults]);
  const sheetEntries = useMemo(
    () => deriveSheetEntries(floors, nodes, pdfPageCounts, pageOrder),
    [floors, nodes, pdfPageCounts, pageOrder],
  );
  const activeSheetEntry = useMemo(
    () => getActiveSheetEntry(sheetEntries, activePageKey),
    [activePageKey, sheetEntries],
  );
  const activePageKeyRef = useRef(activePageKey);
  useEffect(() => {
    activePageKeyRef.current = activePageKey;
  }, [activePageKey]);
  const openingRef = useRef({ zoomMode: initialZoomMode, zoomPct: initialZoomPct });
  const zoomModeRef = useRef(zoomMode);
  useEffect(() => {
    zoomModeRef.current = zoomMode;
  }, [zoomMode]);

  const handlePagesLoaded = useCallback((floorId: string, pageCount: number) => {
    setPdfPageCounts((prev) => updatePdfPageCounts(prev, floorId, pageCount));
  }, []);
  // The react-pdf renderers register here; the engine has none.
  const handleRendererReady = useCallback(() => {}, []);

  // ---- engine -> Walkthru -------------------------------------------------
  const onEnginePageChanged = useCallback(
    (pageNumber: number) => {
      const key = sheetRef.current?.pageKeyAt(pageNumber);
      if (key) setActivePageKey(key);
    },
    [sheetRef],
  );
  const onEngineZoomChanged = useCallback(
    (next: number, fitMode: "fit" | "fitw" | "fith" | null) => {
      liveScale.set(next);
      // The engine has already drawn the new zoom; the rest of the viewer
      // catches up in a transition, so its re-render never shares a frame
      // with the end of a pinch (it cost a dropped frame on phones).
      startTransition(() => {
        setScale(next);
        if (fitMode === "fit") setZoomMode("fit-page");
        else if (fitMode === "fitw") setZoomMode("fit-width");
        else if (fitMode === "fith") setZoomMode("fit-height");
      });
    },
    [liveScale],
  );
  // A pinch, a wheel zoom or a zoom button is a zoom of your own.
  // A zoom the app asked for itself (a fit) starts with the same signal, and
  // when it changes nothing no zoom event follows to say it was a fit: only a
  // pinch or a wheel is yours, as in Survey's PDFViewer (handlePdfjsZoomPhase).
  const onEngineZoomPhase = useCallback((phase: "gesture-start" | "settle", source?: string) => {
    if (source === "imperative") return;
    // In a transition, as above: the viewer's re-render must not hold up
    // the pinch's first frames.
    if (phase === "gesture-start") startTransition(() => setZoomMode("custom"));
  }, []);
  const onEngineLiveZoom = useCallback((next: number) => liveScale.set(next), [liveScale]);

  // The document laid out: land on the page the session remembers.
  const landedForRef = useRef<SheetDocument | null>(null);
  // A page turned, moved, added or deleted: the view to come back to.
  const keptViewRef = useRef<KeptSheetView | null>(null);
  const keepView = useCallback(() => {
    const doc = sheetRef.current;
    const engine = engineRef.current;
    const key = activePageKeyRef.current;
    // Two changes in a row keep the first one's view until it is back.
    if (!doc || !engine || !key || landedForRef.current !== doc || keptViewRef.current) return;
    keptViewRef.current = keepSheetView(engine, doc, key, zoomModeRef.current);
  }, [engineRef, sheetRef]);
  const returnToView = useCallback(
    (doc: SheetDocument, engine: SurveyEngineHandle, kept: KeptSheetView) => {
      const key = nearestPageLeft(kept, doc);
      if (!key) return;
      setActivePageKey(key);
      const n = doc.pageNumberOf(key);
      const zoom = engine.magnificationModule;
      // The engine lays its pages out over the next frames, then the zoom.
      let tries = 0;
      const zooming = () => kept.zoomMode === "custom" && Math.abs(engine.getZoomValue() - kept.zoomPct) > 1;
      const step = (run: () => boolean) => {
        requestAnimationFrame(() => {
          if (sheetRef.current !== doc) return;
          tries += 1;
          if (!run() && tries < 60) step(run);
        });
      };
      step(() => {
        if (engine.goToPage(n) === false) return false;
        if (kept.zoomMode === "custom") zoom.zoomTo(kept.zoomPct);
        else if (kept.zoomMode === "fit-width") zoom.fitToWidth();
        else if (kept.zoomMode === "fit-height") zoom.fitToHeight();
        else zoom.fitToPage();
        setZoomMode(kept.zoomMode);
        step(() => {
          if (zooming() && tries < 59) return false;
          engine.goToPage(n);
          const offset = sameSpot(kept, doc, key) ? kept.offset : null;
          if (!offset) {
            keptViewRef.current = null;
            return true;
          }
          restorePageOffset(engine, n, offset);
          // A zoom is laid out a few frames after it is asked for, and lands
          // the page itself then: put the spot back when the page's size changes.
          let width = pageDrawnWidth(engine, n);
          let frames = 0;
          tries = 0;
          step(() => {
            const next = pageDrawnWidth(engine, n);
            if (next !== width) restorePageOffset(engine, n, offset);
            width = next;
            frames += 1;
            if (frames < VIEW_SETTLE_FRAMES) return false;
            keptViewRef.current = null;
            return true;
          });
          return true;
        });
        return true;
      });
    },
    [sheetRef],
  );
  const onEngineDocumentLoaded = useCallback(() => {
    const doc = sheetRef.current;
    const engine = engineRef.current;
    if (!doc || !engine) return;
    setScale(engine.getZoomValue() / 100);
    liveScale.set(engine.getZoomValue() / 100);
    const opened = landedForRef.current !== null;
    landedForRef.current = doc;
    if (opened) {
      if (keptViewRef.current) returnToView(doc, engine, keptViewRef.current);
      return;
    }
    // The view this tab last had: its zoom first, then its page.
    const opening = openingRef.current;
    if (opening.zoomMode === "fit-width") engine.magnificationModule.fitToWidth();
    else if (opening.zoomMode === "fit-height") engine.magnificationModule.fitToHeight();
    else if (opening.zoomMode === "custom" && opening.zoomPct) engine.magnificationModule.zoomTo(opening.zoomPct);
    else if (opening.zoomMode === "fit-page") {
      // Survey's PDFViewer asks for Fit page right after the document loads
      // (handlePdfjsDocumentLoad, triggerInitialFitPageIfPending). The
      // engine's own opening scale is drawn without remembering it as a fit,
      // so without this ask the page never refits when the phone's header,
      // dock or a panel takes its band a moment later, or when the viewer
      // gets its size late, and a reloaded plan could stay cut off for a
      // few frames (Lens, Dec 18). Asked on the next task, as Survey does,
      // and only while nothing has changed the zoom since.
      window.setTimeout(() => {
        if (zoomModeRef.current !== "fit-page") return;
        engineRef.current?.magnificationModule.fitToPage();
      }, 0);
    }
    const n = activePageKeyRef.current ? doc.pageNumberOf(activePageKeyRef.current) : 0;
    if (n > 1) {
      engine.goToPage(n);
      // The engine lays its pages out over the next frames. Until then there
      // is nothing to scroll: the jump above only names the page, and the plan
      // stayed on page 1 under a counter that said another.
      let tries = 0;
      const land = () => {
        if (sheetRef.current !== doc || (tries += 1) > 120) return;
        if (hasPagesLaidOut(engine)) engine.goToPage(n);
        else requestAnimationFrame(land);
      };
      requestAnimationFrame(land);
    } else if (doc.pageKeyAt(1)) setActivePageKey(doc.pageKeyAt(1));
  }, [engineRef, liveScale, returnToView, sheetRef]);

  // ---- Walkthru -> engine -------------------------------------------------
  const pageNumberOf = useCallback(
    (floorId: string, pageIndex: number) => sheetRef.current?.pageNumberOf(`${floorId}:${pageIndex}`) ?? 0,
    [sheetRef],
  );

  const handleJump = useCallback(
    async (floorId: string, pageIndex: number, _stillRequested?: () => boolean, glide = false) => {
      const engine = engineRef.current;
      const n = pageNumberOf(floorId, pageIndex);
      if (!engine || !n) return false;
      setActivePageKey(`${floorId}:${pageIndex}`);
      return engine.goToPage(n, glide ? { smooth: true } : undefined) !== false;
    },
    [engineRef, pageNumberOf],
  );
  const handleGlideJump = useCallback(
    (floorId: string, pageIndex: number) => handleJump(floorId, pageIndex, undefined, true),
    [handleJump],
  );

  /** Centre a point of a page (engine points) at a reading zoom. */
  const focusPoint = useCallback(
    (n: number, x: number, y: number) => {
      const engine = engineRef.current;
      if (!engine) return false;
      const current = engine.getZoomValue() / 100;
      const ok = engine.focusPageRect(
        n,
        { x: x - 4, y: y - 4, width: 8, height: 8 },
        { animate: zoomGlideOn(), scale: Math.max(current, ENGINE_FOCUS_MIN_SCALE) },
      );
      if (ok !== false) setZoomMode("custom");
      return ok !== false;
    },
    [engineRef],
  );

  const handleJumpToPagePoint = useCallback(
    async (
      floorId: string,
      pageIndex: number,
      point: { xPct: number; yPct: number },
      kind: "markup" | "node" = "markup",
    ) => {
      const key = `${floorId}:${pageIndex}`;
      const n = pageNumberOf(floorId, pageIndex);
      const box = boxOf(key);
      if (!n || !box) return handleJump(floorId, pageIndex);
      const turn = sheetRef.current?.turnAt(n) ?? 0;
      setActivePageKey(key);
      if (kind === "node") {
        // Nodes keep page-rotation-aware fractions. pinJumpCenter measures
        // the turned spot from the box's unturned corner, which sits
        // offsetLeft / offsetTop into the turned frame (engine-viewer.tsx).
        const center = pinJumpCenter(box, point);
        return focusPoint(
          n,
          (box.offsetLeft + center.centerX) * ENGINE_PT_PER_CSS_PX,
          (box.offsetTop + center.centerY) * ENGINE_PT_PER_CSS_PX,
        );
      }
      const at = boxPointToEngine(box, point.xPct * box.offsetWidth, point.yPct * box.offsetHeight, turn);
      return focusPoint(n, at.x, at.y);
    },
    [focusPoint, handleJump, pageNumberOf, sheetRef],
  );

  const handleJumpToSearchResult = useCallback(
    async (result: RailSearchResult) => {
      const n = pageNumberOf(result.floorId, result.pageIndex);
      const box = boxOf(result.sheetKey);
      if (!result.bounds || !n || !box) {
        const jumped = await handleJump(result.floorId, result.pageIndex);
        if (jumped) setActiveSearchResultId(result.id);
        return;
      }
      const turn = sheetRef.current?.turnAt(n) ?? 0;
      const at = boxPointToEngine(box, result.bounds.centerX, result.bounds.centerY, turn);
      setActiveSearchResultId(result.id);
      setActivePageKey(result.sheetKey);
      focusPoint(n, at.x, at.y);
    },
    [focusPoint, handleJump, pageNumberOf, sheetRef],
  );

  const handlePageNumberChangeRaw = useCallback(
    (pageNumber: number) => {
      const entry = findSheetEntryByPageNumber(sheetEntries, pageNumber);
      return entry ? handleJump(entry.floorId, entry.pageIndex, undefined, true) : undefined;
    },
    [handleJump, sheetEntries],
  );
  const stepPage = useCallback(
    (delta: number) => {
      const engine = engineRef.current;
      // The engine knows its rows (Double, Cover, Grid): a step moves a row.
      const stepped = engine?.getSteppedPage(delta);
      if (engine && stepped) return Promise.resolve(engine.goToPage(stepped, { smooth: true }) !== false);
      const index = (activeSheetEntry?.sheetNumber ?? 1) - 1;
      const group = spreadIndex(spread, index) + delta;
      if (group < 0) return;
      return handlePageNumberChangeRaw(spreadStart(spread, group) + 1);
    },
    [activeSheetEntry, engineRef, handlePageNumberChangeRaw, spread],
  );
  const handlePageNumberChange = useCallback(
    (page: number) => handlePageNumberChangeRaw(page),
    [handlePageNumberChangeRaw],
  );

  // Walkthru's page keys in the Paged view, as with the react-pdf viewer. The
  // engine's own page keys stay off (vendor featureFlags.js), and a key
  // handled here is spent (defaultPrevented), so the engine never turns twice.
  const pageScroll = usePageScroll();
  useEffect(() => {
    if (!isActive || pageScroll !== "paged") return;
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (event.target instanceof Element &&
          event.target.closest('input, textarea, select, button, [contenteditable], [role="dialog"]'))
      ) {
        return;
      }
      const direction = PAGE_STEP_KEYS[event.key];
      if (!direction) return;
      event.preventDefault();
      void stepPage(direction);
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [isActive, pageScroll, stepPage]);

  // ---- zoom ---------------------------------------------------------------
  const zoomBy = useCallback(
    (factor: number) => {
      const engine = engineRef.current;
      if (!engine) return;
      // Mid-glide, step from where it is heading (Survey's zoomIn).
      const basis = engine.getZoomGlideTarget() || engine.getZoomValue() / 100 || 1;
      const next = Math.min(engine.getMaximumScale(), Math.max(engine.getMinimumScale(), basis * factor));
      engine.magnificationModule.zoomTo(next * 100, { animate: zoomGlideOn() });
      setZoomMode("custom");
    },
    [engineRef],
  );
  const onZoomIn = useCallback(() => zoomBy(zoomStepFactor()), [zoomBy]);
  const onZoomOut = useCallback(() => zoomBy(1 / zoomStepFactor()), [zoomBy]);
  const onZoomPercentChange = useCallback(
    (percent: number) => {
      const engine = engineRef.current;
      if (!engine || !Number.isFinite(percent)) return;
      const next = Math.min(engine.getMaximumScale(), Math.max(engine.getMinimumScale(), percent / 100));
      engine.magnificationModule.zoomTo(next * 100);
      setZoomMode("custom");
    },
    [engineRef],
  );
  const onFitPage = useCallback(() => {
    engineRef.current?.magnificationModule.fitToPage();
    setZoomMode("fit-page");
  }, [engineRef]);
  const onFitWidth = useCallback(() => {
    engineRef.current?.magnificationModule.fitToWidth();
    setZoomMode("fit-width");
  }, [engineRef]);
  const onFitHeight = useCallback(() => {
    engineRef.current?.magnificationModule.fitToHeight();
    setZoomMode("fit-height");
  }, [engineRef]);

  return {
    // page model (useViewerPageNavigation's shape)
    activePageKey,
    activeSheetEntry,
    pdfPageCounts,
    searchResults,
    activeSearchResultId,
    searchResultsByPage,
    sheetEntries,
    setSearchResults,
    setActiveSearchResultId,
    handleJump,
    handleGlideJump,
    handleJumpToSearchResult,
    handleJumpToPagePoint,
    handlePageNumberChange,
    stepPage,
    handlePagesLoaded,
    handleRendererReady,
    // zoom model (useViewerZoomControls' shape)
    scale,
    liveScale,
    zoomMode,
    setZoomMode,
    onZoomIn,
    onZoomOut,
    onZoomPercentChange,
    onFitPage,
    onFitWidth,
    onFitHeight,
    // engine callbacks
    keepView,
    onEnginePageChanged,
    onEngineZoomChanged,
    onEngineZoomPhase,
    onEngineLiveZoom,
    onEngineDocumentLoaded,
  };
}

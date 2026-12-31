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
import {
  SEARCH_MAX_FIT_MULTIPLE,
  SEARCH_READABLE_TEXT_PX,
  SEARCH_READABLE_TEXT_PX_PHONE,
  resolveReadableSearchScale,
  resolveViewerOcclusionInsets,
} from "@/vendor/survey-viewer/src/utils/searchMatchNavigation";
import { VIEWER_OCCLUDER_SELECTOR, inFrontTab } from "@/lib/keep-on-screen";
import { isPhoneLayout } from "@/lib/phone-layout";
import { deriveSheetEntries, type RailSearchResult } from "../floor-rail-model";
import { spreadIndex, spreadStart, useGridColumnsSetting, usePageScroll, usePageSpread } from "../page-spread";
import { pinJumpCenter } from "../pin-layer/pin-coords";
import { createLiveScale } from "../viewer-live-scale";
import {
  findSheetEntryByPageNumber,
  getActiveSheetEntry,
  groupSearchResultsByPage,
  updatePdfPageCounts,
  type PdfPageCounts,
} from "../viewer-sheet-navigation";
import { zoomGlideOn, zoomStepFactor } from "../use-viewer-zoom-controls";
import type { ZoomMode } from "../zoom-controls-model";
import { ENGINE_PT_PER_CSS_PX, fractionToEnginePoint } from "./coords";
import type { SheetDocument } from "./sheet-document";
import { hasPagesLaidOut, keepSheetView, nearestPageLeft, pageDrawnWidth, restorePageOffset, restoreRowOffset, sameSpot, turnedOffset, type KeptSheetView } from "./sheet-view-keeper";
import { useViewSpot } from "./view-spot";

/**
 * How much of the view's foot a phone sheet covers while the page stays in use
 * above it (History): a jump lands above it, as Survey's.
 */
export function liveSheetCover(view: HTMLElement | null | undefined): number {
  const sheet = [...document.querySelectorAll<HTMLElement>(".phone-sheet[data-page-live]")].find(inFrontTab);
  return sheet && view ? Math.max(0, view.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top) : 0;
}

/** How Survey goes to a Survey Marker or a mark (PDFViewer SURVEY_LOCATE_*): a fifth of the view, at most 3x the page fit. */
const LOCATE_FOCUS = { fill: 0.2, maxFitMultiple: 3 };

type EngineRef = MutableRefObject<SurveyEngineHandle | null>;

/** Frames to watch for a late zoom after a page change (about a fifth of a second). */
const VIEW_SETTLE_FRAMES = 12;

function boxOf(pageKey: string): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const key = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(pageKey) : pageKey;
  return document.querySelector<HTMLElement>(`[data-survey-engine-page][data-page-key="${key}"]`);
}

/**
 * A page box's own place and size, as engine-viewer.tsx writes them. Page by
 * page hides every row but the one in front, and a hidden box measures 0: a
 * mark, a Node or a word picked on another row landed at its page's corner.
 */
function boxPlace(box: HTMLElement) {
  const written = (name: "left" | "top" | "width" | "height", shown: number) => {
    const value = Number.parseFloat(box.style[name]);
    return Number.isFinite(value) ? value : shown;
  };
  return {
    left: written("left", box.offsetLeft),
    top: written("top", box.offsetTop),
    width: written("width", box.offsetWidth) || 1,
    height: written("height", box.offsetHeight) || 1,
  };
}

/** A point on a Walkthru page box (its own CSS px, upright) to engine page points. */
function boxPointToEngine(box: HTMLElement, x: number, y: number, turn: number) {
  const { width, height } = boxPlace(box);
  return fractionToEnginePoint(
    { xPct: x / width, yPct: y / height },
    { width: width * ENGINE_PT_PER_CSS_PX, height: height * ENGINE_PT_PER_CSS_PX },
    (((turn % 360) + 360) % 360) as 0 | 90 | 180 | 270,
  );
}

/** The zoom this tab last had, when it was not Fit page. */
function askSavedZoom(
  engine: SurveyEngineHandle,
  { zoomMode, zoomPct }: { zoomMode: ZoomMode; zoomPct: number | null },
) {
  if (zoomMode === "fit-width") engine.magnificationModule.fitToWidth();
  else if (zoomMode === "fit-height") engine.magnificationModule.fitToHeight();
  else if (zoomMode === "custom" && zoomPct) engine.magnificationModule.zoomTo(zoomPct);
}

export function useEngineNavigation({
  engineRef,
  sheetRef,
  floors,
  nodes,
  pageOrder,
  initialActivePageKey,
  initialZoomMode,
  initialZoomPct = null,
  walkthroughId,
}: {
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
  /** Whose spot on the page to keep for a reload (view-spot.ts). */
  walkthroughId?: string;
}) {
  const spread = usePageSpread();
  const scroll = usePageScroll();
  const rowsRef = useRef({ spread, scroll });
  useEffect(() => {
    rowsRef.current = { spread, scroll };
  }, [scroll, spread]);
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
  const { startPlace, openedAtSpot, settleAtSpot, leaveSpot } = useViewSpot({
    walkthroughId,
    initialActivePageKey,
    engineRef,
    sheetRef,
    activePageKeyRef,
    zoomModeRef,
    rowsRef,
  });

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
    if (phase !== "gesture-start") return;
    openingRef.current = { zoomMode: "custom", zoomPct: null };
    startTransition(() => setZoomMode("custom"));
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
      // A page that turned keeps its zoom, not its fit, as Survey does.
      const turned = turnedOffset(kept, doc, key);
      const zoomMode = turned ? "custom" : kept.zoomMode;
      // The engine lays its pages out over the next frames, then the zoom.
      let tries = 0;
      const zooming = () => zoomMode === "custom" && Math.abs(engine.getZoomValue() - kept.zoomPct) > 1;
      const step = (run: () => boolean) => {
        requestAnimationFrame(() => {
          if (sheetRef.current !== doc) return;
          tries += 1;
          if (!run() && tries < 60) step(run);
        });
      };
      step(() => {
        if (engine.goToPage(n) === false) return false;
        if (zoomMode === "custom") zoom.zoomTo(kept.zoomPct);
        else if (zoomMode === "fit-width") zoom.fitToWidth();
        else if (zoomMode === "fit-height") zoom.fitToHeight();
        else zoom.fitToPage();
        setZoomMode(zoomMode);
        step(() => {
          if (zooming() && tries < 59) return false;
          engine.goToPage(n);
          const offset = turned ?? (sameSpot(kept, doc, key) ? kept.offset : null);
          const rows = rowsRef.current;
          const inRow = !turned && kept.scroll && rows.spread !== "single" ? { offset, scroll: kept.scroll } : null;
          if (!offset && !inRow) {
            keptViewRef.current = null;
            return true;
          }
          const putBack = () => {
            if (inRow) restoreRowOffset(engine, n, inRow, rows.scroll === "across");
            else if (offset) restorePageOffset(engine, n, offset);
          };
          putBack();
          // A zoom is laid out a few frames after it is asked for, and lands
          // the page itself then: put the spot back when the page's size changes.
          let width = pageDrawnWidth(engine, n);
          let frames = 0;
          tries = 0;
          step(() => {
            const next = pageDrawnWidth(engine, n);
            if (next !== width) putBack();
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
    // Survey's engine opened at the spot this tab left, zoom and all. It wants
    // to be told once that the zoom is a fit, as Survey's PDFViewer does.
    if (openedAtSpot(doc)) {
      settleAtSpot({
        // The engine's handle is made anew as the pages come in: ask today's.
        refit: () => {
          const now = engineRef.current;
          if (zoomModeRef.current === "fit-page") now?.magnificationModule.fitToPage();
          else if (now) askSavedZoom(now, { zoomMode: zoomModeRef.current, zoomPct: null });
        },
        onSettled: setActivePageKey,
      });
      return;
    }
    // The view this tab last had: its zoom first, then its page.
    const opening = openingRef.current;
    askSavedZoom(engine, opening);
    if (opening.zoomMode === "fit-page") {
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
    if (n < 1) {
      if (!doc.pageKeyAt(1)) return;
      setActivePageKey(doc.pageKeyAt(1));
    }
    const landing = Math.max(1, n);
    if (landing > 1) engine.goToPage(landing);
    // The engine lays its pages out over the next frames. Until then there
    // is nothing to scroll: the jump above only names the page, and the plan
    // stayed on page 1 under a counter that said another. Page 1 lands here
    // too: when the opening fit ran before the pages were laid out, it sat
    // 19px too low, and half an open side panel's width too far over.
    let tries = 0;
    const land = () => {
      if (sheetRef.current !== doc || (tries += 1) > 120) return;
      if (!hasPagesLaidOut(engine)) {
        requestAnimationFrame(land);
        return;
      }
      // Asked again now that there is a page to centre between the panels.
      if (zoomModeRef.current === "fit-page") engine.magnificationModule.fitToPage();
      // The engine's own opening fit has run by now and dropped the saved zoom.
      else if (openingRef.current === opening) askSavedZoom(engine, opening);
      engine.goToPage(landing);
      leaveSpot();
    };
    requestAnimationFrame(land);
  }, [engineRef, leaveSpot, liveScale, openedAtSpot, returnToView, settleAtSpot, sheetRef]);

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
      leaveSpot();
      setActivePageKey(`${floorId}:${pageIndex}`);
      return engine.goToPage(n, glide ? { smooth: true } : undefined) !== false;
    },
    [engineRef, leaveSpot, pageNumberOf],
  );
  const handleGlideJump = useCallback(
    (floorId: string, pageIndex: number) => handleJump(floorId, pageIndex, undefined, true),
    [handleJump],
  );

  /** Centre a point of a page (engine points) at a reading zoom. */
  // Survey's zoom to a mark (PDFViewer focusHistoryMark): the page, a zoom that
  // gives the thing a set share of the view you can see, and it in the middle.
  const focusRect = useCallback(
    (n: number, rect: { x: number; y: number; width: number; height: number }, options = {}) => {
      const engine = engineRef.current;
      if (!engine) return false;
      leaveSpot();
      const ok = engine.focusPageRect(n, rect, { animate: zoomGlideOn(), bottomInset: liveSheetCover(engine.getViewerContainer()), ...options });
      if (ok !== false) setZoomMode("custom");
      return ok !== false;
    },
    [engineRef, leaveSpot],
  );

  const handleJumpToMark = useCallback(
    async (
      floorId: string,
      pageIndex: number,
      mark: { xPct: number; yPct: number; wPct: number; hPct: number },
      options: { fill: number; maxFitMultiple?: number } = LOCATE_FOCUS,
    ) => {
      const key = `${floorId}:${pageIndex}`;
      const n = pageNumberOf(floorId, pageIndex);
      const box = boxOf(key);
      if (!n || !box) return handleJump(floorId, pageIndex);
      const turn = sheetRef.current?.turnAt(n) ?? 0;
      setActivePageKey(key);
      const { width, height } = boxPlace(box);
      const from = boxPointToEngine(box, mark.xPct * width, mark.yPct * height, turn);
      const to = boxPointToEngine(
        box,
        (mark.xPct + mark.wPct) * width,
        (mark.yPct + mark.hPct) * height,
        turn,
      );
      return focusRect(n, {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        width: Math.abs(to.x - from.x),
        height: Math.abs(to.y - from.y),
      }, options);
    },
    [focusRect, handleJump, pageNumberOf, sheetRef],
  );

  const handleJumpToNode = useCallback(
    async (floorId: string, pageIndex: number, point: { xPct: number; yPct: number }) => {
      const key = `${floorId}:${pageIndex}`;
      const n = pageNumberOf(floorId, pageIndex);
      const box = boxOf(key);
      if (!n || !box) return handleJump(floorId, pageIndex);
      setActivePageKey(key);
      // Nodes keep page-rotation-aware fractions. pinJumpCenter measures the
      // turned spot from the box's unturned corner, which sits
      // left / top into the turned frame (engine-viewer.tsx).
      const place = boxPlace(box);
      const center = pinJumpCenter(box, point, place);
      const x = (place.left + center.centerX) * ENGINE_PT_PER_CSS_PX;
      const y = (place.top + center.centerY) * ENGINE_PT_PER_CSS_PX;
      return focusRect(n, { x: x - 4, y: y - 4, width: 8, height: 8 }, LOCATE_FOCUS);
    },
    [focusRect, handleJump, pageNumberOf],
  );

  /** The zoom before the first search jump: clearing the words gives it back. */
  const zoomBeforeSearchRef = useRef<number | null>(null);

  // Survey's PDFViewer navigateToMatch: the hit lands in the middle of the part
  // of the plan you can see, zoomed in only as far as its words read well.
  const handleJumpToSearchResult = useCallback(
    async (result: RailSearchResult, sheetCloses = false) => {
      const engine = engineRef.current;
      const n = pageNumberOf(result.floorId, result.pageIndex);
      const box = boxOf(result.sheetKey);
      setActiveSearchResultId(result.id);
      if (!result.bounds || !n || !box || !engine) {
        await handleJump(result.floorId, result.pageIndex);
        return;
      }
      setActivePageKey(result.sheetKey);
      const turn = sheetRef.current?.turnAt(n) ?? 0;
      const { x, y, width, height } = result.bounds;
      const from = boxPointToEngine(box, x, y, turn);
      const to = boxPointToEngine(box, x + width, y + height, turn);
      const rect = {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        width: Math.abs(to.x - from.x),
        height: Math.abs(to.y - from.y),
      };
      const view = engine.getViewerContainer();
      const insets = view
        ? resolveViewerOcclusionInsets(
            view.getBoundingClientRect(),
            Array.from(document.querySelectorAll(VIEWER_OCCLUDER_SELECTOR))
              // A sheet that closes on this pick covers nothing once it is gone.
              .filter((node) => inFrontTab(node) && !(sheetCloses && node.matches(".phone-sheet")))
              .map((node) => node.getBoundingClientRect()),
          )
        : { left: 0, right: 0, top: 0, bottom: 0 };
      const current = Math.max(0.01, engine.getZoomValue() / 100);
      const target = resolveReadableSearchScale({
        currentScale: current,
        lineHeight: result.lineHeight || Math.max(1, turn % 180 ? rect.width : rect.height),
        matchWidth: rect.width,
        visibleWidth: Math.max(80, (view?.clientWidth ?? 0) - insets.left - insets.right),
        targetTextPx: isPhoneLayout() ? SEARCH_READABLE_TEXT_PX_PHONE : SEARCH_READABLE_TEXT_PX,
        floorScale: zoomBeforeSearchRef.current ?? current,
      });
      const zooms = Math.abs(target / current - 1) > 0.02;
      if (zooms) {
        zoomBeforeSearchRef.current ??= current;
        setZoomMode("custom");
      }
      leaveSpot();
      engine.focusPageRect(n, rect, {
        animate: zoomGlideOn(),
        ...(zooms ? { scale: target, maxFitMultiple: SEARCH_MAX_FIT_MULTIPLE } : { keepZoom: true }),
        leftInset: insets.left,
        rightInset: insets.right,
        topInset: insets.top,
        bottomInset: insets.bottom,
      });
    },
    [engineRef, handleJump, leaveSpot, pageNumberOf, sheetRef],
  );
  const handleClearSearch = useCallback(() => {
    const before = zoomBeforeSearchRef.current;
    zoomBeforeSearchRef.current = null;
    if (before === null) return;
    engineRef.current?.magnificationModule.zoomTo(before * 100);
    setZoomMode("custom");
  }, [engineRef]);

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
    (percent: number, { animate = false }: { animate?: boolean } = {}) => {
      const engine = engineRef.current;
      if (!engine || !Number.isFinite(percent)) return;
      const next = Math.min(engine.getMaximumScale(), Math.max(engine.getMinimumScale(), percent / 100));
      engine.magnificationModule.zoomTo(next * 100, { animate: animate && zoomGlideOn() });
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
  // A new row of pages (Pages, Columns or Scroll in the View card) is fitted
  // again when the zoom is a fit, two frames later, once the engine has laid
  // the pages out (Survey's AppShell, viewCardBody's refit).
  const columns = useGridColumnsSetting();
  const layout = `${spread}/${spread === "grid" ? columns : ""}/${scroll}`;
  const fittedLayoutRef = useRef(layout);
  useEffect(() => {
    if (fittedLayoutRef.current === layout) return undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        fittedLayoutRef.current = layout;
        if (zoomModeRef.current === "fit-page") onFitPage();
        else if (zoomModeRef.current === "fit-width") onFitWidth();
        else if (zoomModeRef.current === "fit-height") onFitHeight();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [layout, onFitHeight, onFitPage, onFitWidth]);
  // The window changed size, or the tab came back from behind: a fit is fitted
  // again and the view keeps its middle (Survey's PDFViewer applyLayoutDrivenZoom).
  useEffect(() => {
    let frame = 0;
    const fit = () => {
      const mode = zoomModeRef.current;
      if (document.hidden || mode === "custom") return;
      engineRef.current?.magnificationModule.refitAfterLayoutChange(
        mode === "fit-width" ? "fitw" : mode === "fit-height" ? "fith" : "fit",
      );
    };
    // Fit in this same frame, once the app has taken its new size (AppViewport's
    // frame runs first), so the zoom and the room over the page change in one
    // step: fitted a frame later, a phone turned sideways and back kept its page
    // 44px too low. Again in the next frame, for a size the engine only measures
    // at the end of this one; that does nothing when the first was right.
    const refit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        fit();
        frame = requestAnimationFrame(fit);
      });
    };
    window.addEventListener("resize", refit);
    document.addEventListener("visibilitychange", refit);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", refit);
      document.removeEventListener("visibilitychange", refit);
    };
  }, [engineRef]);
  /** Holds this zoom through a resize or an opening panel, which a fit would follow. */
  const onKeepZoom = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    // The engine drops its fit once the zoom is no longer the one it fitted:
    // a tenth of a percent, too small to see, does it.
    engine.magnificationModule.zoomTo(engine.getZoomValue() + 0.12);
    setZoomMode("custom");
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
    handleClearSearch,
    handleJumpToMark,
    handleJumpToNode,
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
    onKeepZoom,
    // engine callbacks
    startPlace,
    keepView,
    onEnginePageChanged,
    onEngineZoomChanged,
    onEngineZoomPhase,
    onEngineLiveZoom,
    onEngineDocumentLoaded,
  };
}

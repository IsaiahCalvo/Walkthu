"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { addFloorPlanAction } from "@/app/actions";
import { ViewerTopBar } from "./viewer-top-bar";
import { FloorRail } from "./floor-rail";
import { ViewerToolbar } from "./viewer-toolbar";
import { ZoomControls } from "./zoom-controls";
import { AssetCanvas } from "./asset-canvas";
import { usePanDrag } from "./use-pan-drag";

type ToolId =
  | "select"
  | "place-node"
  | "notes"
  | "pen"
  | "highlighter"
  | "photo"
  | "video";
type ZoomMode = "custom" | "fit-page" | "fit-width";

type Props = { initialData: WalkthroughDetails };

const MIN_SCALE = 0.25;
const MAX_SCALE = 4;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function deriveFormatLabel(details: WalkthroughDetails): string {
  const formats = new Set<string>();
  for (const floor of details.floors) {
    for (const asset of floor.floor_assets) {
      formats.add(asset.format);
    }
  }
  if (formats.size === 0) return "";
  if (formats.size === 1) {
    const only = [...formats][0]?.toUpperCase() ?? "";
    return only === "JPEG" ? "JPG" : only;
  }
  return "Mixed";
}

export function WalkthroughViewer({ initialData }: Props) {
  const [name, setName] = useState(initialData.name);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<ToolId>("select");
  // Plan 02-13 — single-scale model (rollback of Plan 02-12 dual-scale +
  // transform-wrapper architecture). The Plan 02-12 setup tried to keep
  // ctrl+wheel GPU-smooth by applying a CSS `transform: scale(ratio)`
  // during interaction and only re-rasterizing react-pdf after a 250ms
  // debounce. In practice it traded one flicker (rasterize-blank between
  // wheel notches) for another (shimmer flash on debounce-fire), AND the
  // dual-scale geometry broke the cursor / center anchor math (the
  // wrapper's transform-origin: top-left + width compensation made the
  // scroll container's content geometry differ from the math `applyZoom`
  // assumed, so anchoring drifted off-cursor and buttons zoomed toward
  // (0, 0)). The rollback drops the wrapper, drops `committedScale`,
  // drops the setTimeout debounce, and lets the user's `scale` flow
  // directly to react-pdf and the image renderers. Re-rasterize back-
  // pressure on wheel bursts is handled by `useDeferredValue(scale)`
  // (React 19 native): React schedules the deferred value's update at
  // lower priority than the urgent state changes, so wheel ticks coalesce
  // into one or two react-pdf re-rasterizes per burst instead of one per
  // notch — without a stale wrapper layer in the way.
  const [scale, setScale] = useState(1);
  const renderScale = useDeferredValue(scale);
  const [zoomMode, setZoomMode] = useState<ZoomMode>("custom");
  const [pdfPageCounts, setPdfPageCounts] = useState<Record<string, number>>(
    {},
  );
  // Wired in Phase 3 via IntersectionObserver — Phase 2 keeps it null.
  const [activePageKey] = useState<string | null>(null);

  // Plan 02-06 FIX 3 + Plan 02-07 FIX 3: hidden file input feeds the empty-
  // state Add-floor button. We submit a real <form action={addFloorPlanAction}>;
  // React 19 sets encType="multipart/form-data" automatically when `action` is
  // a function, so we DO NOT specify it manually (doing so produces a console
  // warning: "Cannot specify a encType ... React provides those automatically").
  // Picking a file synchronously submits the form and Next 16 handles the
  // server-driven revalidation + redirect back to the same page.
  const emptyStateFormRef = useRef<HTMLFormElement>(null);
  const emptyStateFileRef = useRef<HTMLInputElement>(null);

  // Plan 02-10 FIX 2: ctrl+wheel zoom on the canvas. The wheel listener has
  // to be inside useEffect (NOT module-level / render body) for SSR safety —
  // see AGENTS.md "This is NOT the Next.js you know". The listener is also
  // registered with `{ passive: false }` so we can preventDefault() — passive
  // listeners cannot, and Chromium silently no-ops the call.
  //
  // Plan 02-11 FIX 1: split the canvas into outer (non-scroll, holds chrome
  // overlays) + inner (scrolls). canvasScrollRef now points at the INNER
  // scroll layer so pan-drag and ctrl+wheel still latch onto the right element.
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);

  // Plan 02-12 FIX 2: viewport-anchored zoom. When `applyZoom` runs we stash
  // the anchor here; a useLayoutEffect watching `scale` restores
  // scrollLeft/scrollTop after the React commit so the doc point that was
  // under the anchor BEFORE the zoom is still under it AFTER.
  //
  // Plan 02-13 FIX 2: include `targetScale` so the layout-effect only fires
  // its restore when `scale` matches what `applyZoom` recorded.
  //
  // Plan 02-14 FIX: cursor anchor dropped per user request.
  //
  // Plan 02-16 FIX 2 (RE-INTRODUCED): cursor anchor brought back, this time
  // page-aware. Prior cursor-anchor attempts (02-12, 02-13, 02-14) all
  // treated the canvas as one doc with origin at scroll=0; with multiple
  // pages stacked vertically and individually centered (Fix 1 + Plan 02-15
  // outer wrappers), the math has to ask "which page is the cursor over,
  // and where in THAT page?". `pageKey` is the FloorRail key shape
  // (`${floorId}:${pageIndex}`); when present the layout-effect queries the
  // matching [data-page-key] node, reads its post-zoom offsetLeft/Top, and
  // anchors page-relatively. When `pageKey === null` (button presses, or
  // wheel where the cursor is in a gap between pages) the layout-effect
  // falls back to viewport-center math.
  //
  //   page-relative restore:
  //     scrollLeft = pageEl.offsetLeft + docX * scale - anchorX
  //     scrollTop  = pageEl.offsetTop  + docY * scale - anchorY
  //
  //   viewport-center fallback (pageKey === null):
  //     scrollLeft = docX * scale - anchorX     (anchorX = rect.width/2)
  //     scrollTop  = docY * scale - anchorY
  const pendingAnchorRef = useRef<{
    pageKey: string | null;
    docX: number;
    docY: number;
    anchorX: number;
    anchorY: number;
    targetScale: number;
  } | null>(null);

  const formatLabel = deriveFormatLabel(initialData);
  const floorCount = initialData.floors.length;
  const nodeCount = initialData.nodes.length;
  const isEmpty = floorCount === 0;

  const handleTitleSaved = useCallback((newName: string, ts: number) => {
    setName(newName);
    setSavedAt(ts);
    setTitleError(null);
  }, []);

  const handleTitleError = useCallback((reason: string) => {
    setTitleError(reason);
  }, []);

  const handlePagesLoaded = useCallback(
    (floorId: string, pageCount: number) => {
      setPdfPageCounts((prev) =>
        prev[floorId] === pageCount
          ? prev
          : { ...prev, [floorId]: pageCount },
      );
    },
    [],
  );

  const handleJump = useCallback((floorId: string, pageIndex: number) => {
    const target = document.getElementById(`pdf-page-${pageIndex}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      // Image floor — find the asset-canvas element by data-floor-id.
      const node = document.querySelector(
        `[data-testid="asset-canvas"][data-floor-id="${floorId}"]`,
      );
      (node as HTMLElement | null)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, []);

  // Plan 02-16 FIX 2 — shared zoom helper, now with optional cursor anchor.
  //
  // Single source of truth for ALL four zoom paths (+, −, fit-page, fit-width,
  // ctrl+wheel). When `cursorAnchor === null` (button presses, or wheel events
  // where the cursor is in a gap between pages) we anchor at the viewport
  // center — same as Plan 02-13/14 behavior. When `cursorAnchor !== null` we
  // walk the [data-page-key] nodes to find which page the cursor is over and
  // record a PAGE-RELATIVE doc coordinate.
  //
  // Why page-relative: with multiple pages stacked vertically and centered
  // horizontally (Fix 1), the canvas content does NOT have a single global
  // (0,0) origin we can divide scrollLeft/Top by. Each page lives at
  // `(pageLeft, pageTop)` in the scroll container; a doc coordinate
  // `(docX, docY)` inside page P is at viewport coords
  // `pageLeft + docX*scale - scrollLeft` × `pageTop + docY*scale - scrollTop`.
  // To pin the cursor to the same doc point through a zoom, we record
  // `(pageKey, docX, docY, cursorX, cursorY)` BEFORE the zoom and re-derive
  // scroll AFTER the zoom (in useLayoutEffect, where the page node's NEW
  // pageLeft/Top reflect the post-zoom layout).
  //
  // Plan 02-17 FIX — page geometry is read via `getBoundingClientRect()`
  // instead of `offsetLeft/Top/Height`, then translated to scroll-container
  // coordinates: `pageLeft = pageRect.left - scrollRect.left + el.scrollLeft`.
  // Why: Plan 02-17 inserts a `min-w-max mx-auto` sizing wrapper between the
  // scroll container and the floor column to fix the overflow-alignment
  // fallback that was still drifting at extreme zoom. That wrapper changes
  // the offsetParent chain — `offsetLeft` is no longer measured from the
  // scroll container. `getBoundingClientRect()` works regardless of the
  // offsetParent chain, so the math is robust against future layout
  // refactors. (Same scroll-container-relative result as the old offset
  // math when the offsetParent IS the scroll container.)
  //
  // Edge case — cursor not over any page (in a gap, below all pages, or
  // above first page): fall back to viewport-center anchor (pageKey: null).
  // Simpler than nearest-page snapping; gaps are narrow so the user sees
  // expected behavior either way.
  const applyZoom = useCallback(
    (
      computeNext: (oldScale: number) => number,
      cursorAnchor: { clientX: number; clientY: number } | null = null,
    ) => {
      const el = canvasScrollRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();

      // Anchor in viewport-relative coords. Defaults to viewport center;
      // overridden by cursor when cursorAnchor !== null.
      let anchorX = rect.width / 2;
      let anchorY = rect.height / 2;
      let pageKey: string | null = null;
      let pageOffsetLeft = 0;
      let pageOffsetTop = 0;

      if (cursorAnchor) {
        anchorX = cursorAnchor.clientX - rect.left;
        anchorY = cursorAnchor.clientY - rect.top;
        // Walk all rendered pages, find the one whose vertical extent
        // contains the cursor's contentY (scrollTop + anchorY). Plan 02-17
        // — geometry via getBoundingClientRect() (translated to scroll
        // container coords); robust against the new sizing-wrapper layer.
        const contentY = el.scrollTop + anchorY;
        const pageNodes = el.querySelectorAll<HTMLElement>("[data-page-key]");
        for (const node of pageNodes) {
          const nodeRect = node.getBoundingClientRect();
          const top = nodeRect.top - rect.top + el.scrollTop;
          const bottom = top + nodeRect.height;
          if (contentY >= top && contentY <= bottom) {
            pageKey = node.dataset.pageKey ?? null;
            pageOffsetLeft = nodeRect.left - rect.left + el.scrollLeft;
            pageOffsetTop = top;
            break;
          }
        }
        // No page found under cursor → keep pageKey = null and fall through
        // to viewport-center anchor for this tick.
      }

      setScale((oldScale) => {
        const newScale = clamp(computeNext(oldScale), MIN_SCALE, MAX_SCALE);
        if (newScale === oldScale) return oldScale;

        // docX/docY = doc-content coordinate currently at the anchor point.
        // For pageKey === null this is the global content coord (matches
        // pre-Plan-02-16 math). For pageKey !== null this is PAGE-RELATIVE:
        // docX = (contentX - page.offsetLeft) / oldScale.
        let docX: number;
        let docY: number;
        if (pageKey !== null) {
          const contentX = el.scrollLeft + anchorX;
          const contentY = el.scrollTop + anchorY;
          docX = (contentX - pageOffsetLeft) / oldScale;
          docY = (contentY - pageOffsetTop) / oldScale;
        } else {
          docX = (el.scrollLeft + anchorX) / oldScale;
          docY = (el.scrollTop + anchorY) / oldScale;
        }

        pendingAnchorRef.current = {
          pageKey,
          docX,
          docY,
          anchorX,
          anchorY,
          targetScale: newScale,
        };
        if (process.env.NODE_ENV !== "production") {
          console.debug("[zoom] applyZoom", {
            oldScale,
            newScale,
            pageKey,
            docX,
            docY,
            anchorX,
            anchorY,
            scrollLeft: el.scrollLeft,
            scrollTop: el.scrollTop,
            scrollWidth: el.scrollWidth,
            scrollHeight: el.scrollHeight,
          });
        }
        return newScale;
      });
    },
    [],
  );

  const onZoomIn = useCallback(() => {
    applyZoom((s) => s * 1.1);
    setZoomMode("custom");
  }, [applyZoom]);
  const onZoomOut = useCallback(() => {
    applyZoom((s) => s * 0.9);
    setZoomMode("custom");
  }, [applyZoom]);
  const onFitPage = useCallback(() => {
    // Phase 2 simplification: fit-page sets scale=1 (the natural page size).
    // True fit-page math (vs container height) is wired in Phase 3 once
    // pin overlays need the exact viewport math.
    applyZoom(() => 1);
    setZoomMode("fit-page");
  }, [applyZoom]);
  const onFitWidth = useCallback(() => {
    // Phase 2 simplification: fit-width sets scale=1.5 — a sensible "make the
    // page fill the canvas width" approximation. True fit-width math
    // (canvas.clientWidth / page.naturalWidth) is wired in Phase 3.
    applyZoom(() => 1.5);
    setZoomMode("fit-width");
  }, [applyZoom]);

  // Plan 02-18 — ctrl/cmd + wheel zoom: rAF-coalesced + exponential delta.
  //
  // Origin chain:
  //   - Plan 02-10 — listener registered inside useEffect for SSR safety
  //     (AGENTS.md "This is NOT the Next.js you know"); `{ passive: false }`
  //     so preventDefault works (passive listeners cannot — Chromium
  //     silently no-ops the call).
  //   - Plan 02-16 — pass cursor coords to applyZoom so the page-aware
  //     anchor pins the doc point under the cursor through the zoom.
  //   - Plan 02-18 (this plan) — coalesce wheel events with rAF + scale
  //     delta exponentially.
  //
  // Why coalesce — wheels and trackpads fire 60-120 events / second. Calling
  // setScale on every event triggered a render + useLayoutEffect scroll
  // restore at wheel cadence, which combined with the multiplicative
  // 1.1 / 0.9 step (~10% per notch) the user perceived as choppy:
  //
  //   "good but the zoom in and out is now NOT smooth at all, very choppy.
  //    not sure if it is zooming and then adjusting quickly to move to new
  //    cursor location but it's very choppy."
  //
  // The fix accumulates `deltaY` + the LAST cursor position into refs, and
  // schedules a single `applyZoom` call per animation frame. Multiple wheel
  // ticks within a frame compound into one bigger smooth step instead of
  // many tiny choppy ones. Layout-thrash drops from wheel cadence to display
  // refresh rate (~60-120Hz) with at most one applyZoom + one
  // useLayoutEffect scroll restore per frame.
  //
  // Why exponential — `factor = exp(-deltaY * SENSITIVITY)` makes the zoom
  // amount proportional to how hard the user is scrolling. Gentle wheel =
  // tiny zoom; hard spin = bigger zoom. Same idiom as Drawboard PDF / Figma.
  // Multiplicative composition through clamp is correct for a stack of ticks
  // in one frame: applying `exp(-(d1+d2) * S)` once is equivalent to
  // applying `exp(-d1 * S) * exp(-d2 * S)` sequentially.
  //
  // SENSITIVITY tuning — at 0.001 a single mouse-wheel notch (deltaY ~100)
  // produces factor exp(-0.1) ≈ 0.905, i.e. ~9.5% per notch — close to the
  // pre-Plan-02-18 1.1/0.9 step the user was already used to, but with the
  // coalesce + exponential machinery making fast spins smooth instead of
  // jerky. Trackpad pinch deltas are smaller (deltaY ±4-10 per event) and
  // coalesce naturally into smooth ramps. We start at 0.001 per the plan;
  // keeping it there because 9.5%/notch matches user expectation from prior
  // builds and gives a smooth trackpad pinch.
  const WHEEL_ZOOM_SENSITIVITY = 0.001;

  useEffect(() => {
    const el = canvasScrollRef.current;
    if (!el) return;

    // Accumulator state — closed-over by both `onWheel` (writer) and
    // `applyPending` (reader). Reset every frame after applyPending drains.
    let pendingDeltaY = 0;
    let pendingClientX = 0;
    let pendingClientY = 0;
    let rafId: number | null = null;

    const applyPending = () => {
      rafId = null;
      if (pendingDeltaY === 0) return;
      const delta = pendingDeltaY;
      pendingDeltaY = 0;
      const factor = Math.exp(-delta * WHEEL_ZOOM_SENSITIVITY);
      applyZoom((s) => s * factor, {
        clientX: pendingClientX,
        clientY: pendingClientY,
      });
      setZoomMode("custom");
    };

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      pendingDeltaY += e.deltaY;
      // Use the LAST cursor position in the frame as the anchor — that's
      // where the user's eye is by the time the rAF runs.
      pendingClientX = e.clientX;
      pendingClientY = e.clientY;
      if (rafId === null) rafId = requestAnimationFrame(applyPending);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [applyZoom]);

  // Plan 02-13 FIX 2 / Plan 02-16 FIX 2 — scroll-restore via useLayoutEffect,
  // gated on `pendingAnchorRef.current.targetScale === scale`.
  //
  // The layout effect runs AFTER React commits the new scale; the page
  // wrappers and inner-scale transforms have updated, so the page node's
  // `offsetLeft/Top/Width/Height` reflect post-zoom layout — exactly what we
  // need to compute where the recorded doc coord lands.
  //
  // Two restore modes:
  //
  //   page-relative (anchor.pageKey !== null):
  //     pageEl = document.querySelector(`[data-page-key="${pageKey}"]`)
  //     scrollLeft = pageEl.offsetLeft + docX * scale - anchorX
  //     scrollTop  = pageEl.offsetTop  + docY * scale - anchorY
  //
  //   viewport-center (anchor.pageKey === null):
  //     scrollLeft = docX * scale - anchorX
  //     scrollTop  = docY * scale - anchorY
  //
  // The targetScale gate prevents a stale restore: if some unrelated state
  // bump re-runs this effect before the matching scale commit lands, we
  // no-op.
  //
  // Component is `"use client"`, so React's SSR warning about
  // useLayoutEffect doesn't apply at runtime.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor) return;
    if (anchor.targetScale !== scale) return;
    const el = canvasScrollRef.current;
    if (!el) return;

    let newScrollLeft: number;
    let newScrollTop: number;

    if (anchor.pageKey !== null) {
      // Plan 02-17 FIX — geometry via getBoundingClientRect(). Plan 02-17
      // inserts a `min-w-max mx-auto` sizing wrapper between the scroll
      // container and the page nodes; that wrapper changes the offsetParent
      // chain so offsetLeft/Top are NO LONGER measured from the scroll
      // container. `getBoundingClientRect()` is offsetParent-independent;
      // we translate the page rect into scroll-container coordinates by
      // subtracting the scroll container's rect and adding the current
      // scroll offset.
      const pageEl = el.querySelector<HTMLElement>(
        `[data-page-key="${anchor.pageKey}"]`,
      );
      if (!pageEl) {
        // Page node missing post-zoom (extremely unlikely with the Plan
        // 02-15 architecture — pages don't remount on scale change). Bail
        // without writing scroll; rendering is still correct.
        pendingAnchorRef.current = null;
        return;
      }
      const scrollRect = el.getBoundingClientRect();
      const pageRect = pageEl.getBoundingClientRect();
      const pageLeft = pageRect.left - scrollRect.left + el.scrollLeft;
      const pageTop = pageRect.top - scrollRect.top + el.scrollTop;
      newScrollLeft = pageLeft + anchor.docX * scale - anchor.anchorX;
      newScrollTop = pageTop + anchor.docY * scale - anchor.anchorY;
    } else {
      newScrollLeft = anchor.docX * scale - anchor.anchorX;
      newScrollTop = anchor.docY * scale - anchor.anchorY;
    }

    el.scrollLeft = newScrollLeft;
    el.scrollTop = newScrollTop;
    pendingAnchorRef.current = null;

    if (process.env.NODE_ENV !== "production") {
      console.debug("[zoom] anchor restore", {
        scale,
        pageKey: anchor.pageKey,
        docX: anchor.docX,
        docY: anchor.docY,
        anchorX: anchor.anchorX,
        anchorY: anchor.anchorY,
        scrollLeft: el.scrollLeft,
        scrollTop: el.scrollTop,
        scrollWidth: el.scrollWidth,
        scrollHeight: el.scrollHeight,
      });
    }
  }, [scale]);

  // Plan 02-10 FIX 3: click-and-drag pan on the canvas. Hook attaches its own
  // mousedown / mousemove / mouseup listeners and skips interactive children
  // (button / input / anchor / etc) so banner buttons and the share dialog
  // still receive their clicks. Phase 3 will pass `enabled={activeTool !==
  // "place-node"}` once pin placement ships — for Phase 2 it's always on.
  usePanDrag(canvasScrollRef, true);

  return (
    <div
      data-testid="walkthrough-viewer"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
    >
      <ViewerTopBar
        walkthroughId={initialData.id}
        title={name}
        formatLabel={formatLabel}
        floorCount={floorCount}
        nodeCount={nodeCount}
        savedAt={savedAt}
        onTitleSaved={handleTitleSaved}
        onTitleError={handleTitleError}
      />
      {titleError ? (
        <div
          className="border-b border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-2 text-[12px] text-[var(--text-primary)]"
          role="alert"
        >
          couldn&rsquo;t save{" · "}
          {titleError}
        </div>
      ) : null}

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <FloorRail
          floors={initialData.floors}
          nodes={initialData.nodes}
          pdfPageCounts={pdfPageCounts}
          activePageKey={activePageKey}
          onJump={handleJump}
        />

        {/* Plan 02-11 FIX 1 — Two-layer canvas region. Outer wrapper is
            non-scrolling and acts as the positioned ancestor for the chrome
            overlays (toolbar + zoom controls). Inner wrapper fills the outer
            via absolute inset-0, owns the scroll behavior, and holds the
            content (place-node banner + floor list). Before Plan 02-11 the
            chrome lived inside the scrolling container, so its `absolute`
            positioning resolved against the scroll element and translated
            with content scroll. Splitting the layers pins the chrome. */}
        <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <div
            ref={canvasScrollRef}
            className="absolute inset-0 cursor-grab overflow-auto"
          >
            {activeTool === "place-node" ? (
              <div
                data-testid="place-node-banner"
                className="sticky top-0 z-20 bg-[var(--accent)] px-4 py-2 text-center text-[13px] font-semibold text-white"
              >
                Click anywhere on the floor plan to place a node
              </div>
            ) : null}

            {isEmpty ? (
              <div
                data-testid="viewer-empty-state"
                className="flex h-full min-h-[60vh] items-center justify-center px-6"
              >
                <div className="w-[420px] max-w-full rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-8 text-center">
                  <div className="text-[40px]">🗺️</div>
                  <h2 className="mt-3 text-[18px] font-semibold text-[var(--text-primary)]">
                    This walkthrough is empty
                  </h2>
                  <p className="mt-2 text-[13px] text-[var(--text-muted)]">
                    Add a floor plan to get started, or delete this walkthrough
                    from Home.
                  </p>
                  <form
                    ref={emptyStateFormRef}
                    action={addFloorPlanAction}
                    className="mt-6"
                  >
                    <input
                      type="hidden"
                      name="walkthroughId"
                      value={initialData.id}
                    />
                    <input type="hidden" name="floorName" value="Floor 1" />
                    <input type="hidden" name="levelIndex" value="0" />
                    <input
                      ref={emptyStateFileRef}
                      type="file"
                      name="floorPlan"
                      className="sr-only"
                      accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.pdf,.png,.jpg,.jpeg,.heic"
                      onChange={() => {
                        // Auto-submit on file pick — re-uses the legacy
                        // form-driven addFloorPlanAction (Server Action handles
                        // upload + revalidatePath). On return, the page RSC
                        // refetches and the empty-state branch falls through.
                        emptyStateFormRef.current?.requestSubmit();
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => emptyStateFileRef.current?.click()}
                      className="rounded-md bg-[var(--accent)] px-4 py-2 text-[14px] font-semibold text-white hover:opacity-90"
                    >
                      Add floor
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              // Plan 02-17 FIX — sizing wrapper that grows to fit the widest
              // descendant page (`min-w-max` = `min-width: max-content`) while
              // keeping the scroll-container width as a floor. `mx-auto`
              // centers the wrapper inside the scroll viewport: when content
              // is narrower than the viewport, balanced auto margins center
              // it; when content is wider than the viewport, horizontal
              // scrolling kicks in, but the wrapper's intrinsic width tracks
              // the widest page so each pageWrapper's `mx-auto` (in
              // pdf-renderer.tsx) ALWAYS has a parent at least as wide as the
              // page — which means `items-center` / `mx-auto` no longer fall
              // back to `safe start` (the CSS overflow-alignment behavior
              // that caused the residual right-drift on extreme zoom that
              // Plan 02-16 didn't fully solve).
              //
              // `py-6` lives on this sizing wrapper, NOT the inner column,
              // so vertical padding doesn't double up.
              <div className="min-w-max mx-auto py-6">
                <div className="flex flex-col items-center gap-6">
                  {initialData.floors.map((floor) => {
                    const activeAsset =
                      floor.floor_assets.find(
                        (a) => a.id === floor.active_asset_id,
                      ) ??
                      floor.floor_assets.find((a) => a.signedUrl) ??
                      floor.floor_assets[0];
                    if (!activeAsset) return null;
                    return (
                      <AssetCanvas
                        key={floor.id}
                        floorId={floor.id}
                        asset={activeAsset}
                        scale={renderScale}
                        onPagesLoaded={handlePagesLoaded}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Chrome overlays — siblings of the inner scroll layer, NOT
              children of it. They pin to the outer wrapper's corners and
              stay put while the inner layer scrolls underneath. */}
          <ViewerToolbar activeTool={activeTool} onToolChange={setActiveTool} />
          {isEmpty ? null : (
            <ZoomControls
              scale={scale}
              zoomMode={zoomMode}
              onZoomIn={onZoomIn}
              onZoomOut={onZoomOut}
              onFitPage={onFitPage}
              onFitWidth={onFitWidth}
            />
          )}
        </div>
      </div>
    </div>
  );
}

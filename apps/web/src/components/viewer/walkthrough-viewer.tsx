"use client";

import {
  useCallback,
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
const RASTERIZE_DEBOUNCE_MS = 250;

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
  // Plan 02-12 FIX 1: split zoom state into two values.
  // - `scale` is the user-visible target. It updates immediately on every
  //   zoom interaction and drives the ZoomControls badge + the CSS transform
  //   ratio in <AssetCanvas>.
  // - `committedScale` is the scale react-pdf is currently rasterized at. It
  //   trails `scale` by RASTERIZE_DEBOUNCE_MS so we don't re-rasterize on
  //   every wheel notch (re-rasterization is what produced the blank-then-
  //   reappear flicker the user reported).
  const [scale, setScale] = useState(1);
  const [committedScale, setCommittedScale] = useState(1);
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

  // Plan 02-12 FIX 2: cursor-centric zoom. When `applyZoom` runs we stash the
  // {docX, docY, cx, cy} anchor here; a useLayoutEffect watching `scale`
  // restores scrollLeft/scrollTop after the React commit so the document
  // coordinate that was under the cursor BEFORE the zoom is still under the
  // cursor AFTER.
  const pendingAnchorRef = useRef<{
    docX: number;
    docY: number;
    cx: number;
    cy: number;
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

  // Plan 02-12 FIX 2: shared zoom helper. Single source of truth used by both
  // the ctrl+wheel handler (cursor anchor) and the +/- / fit buttons (viewport
  // center anchor). This keeps the cursor-stays-under-cursor math in one place
  // and makes button zoom feel symmetric instead of jumping to (0, 0).
  const applyZoom = useCallback(
    (
      computeNext: (oldScale: number) => number,
      anchor: { cx: number; cy: number } | "viewport-center",
    ) => {
      const el = canvasScrollRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const { cx, cy } =
        anchor === "viewport-center"
          ? { cx: rect.width / 2, cy: rect.height / 2 }
          : anchor;
      setScale((oldScale) => {
        const newScale = clamp(computeNext(oldScale), MIN_SCALE, MAX_SCALE);
        if (newScale === oldScale) return oldScale;
        const docX = (el.scrollLeft + cx) / oldScale;
        const docY = (el.scrollTop + cy) / oldScale;
        pendingAnchorRef.current = { docX, docY, cx, cy };
        return newScale;
      });
    },
    [],
  );

  const onZoomIn = useCallback(() => {
    applyZoom((s) => s * 1.1, "viewport-center");
    setZoomMode("custom");
  }, [applyZoom]);
  const onZoomOut = useCallback(() => {
    applyZoom((s) => s * 0.9, "viewport-center");
    setZoomMode("custom");
  }, [applyZoom]);
  const onFitPage = useCallback(() => {
    // Phase 2 simplification: fit-page sets scale=1 (the natural page size).
    // True fit-page math (vs container height) is wired in Phase 3 once
    // pin overlays need the exact viewport math.
    applyZoom(() => 1, "viewport-center");
    setZoomMode("fit-page");
  }, [applyZoom]);
  const onFitWidth = useCallback(() => {
    // Phase 2 simplification: fit-width sets scale=1.5 — a sensible "make the
    // page fill the canvas width" approximation. True fit-width math
    // (canvas.clientWidth / page.naturalWidth) is wired in Phase 3.
    applyZoom(() => 1.5, "viewport-center");
    setZoomMode("fit-width");
  }, [applyZoom]);

  // Plan 02-12 FIX 2: ctrl/cmd + wheel zoom — multiplicative step (0.9 / 1.1)
  // for uniform feel across the [0.25, 4] range, anchored at the cursor
  // position so the document point under the cursor stays under the cursor.
  // Plan 02-10 origin: listener inside useEffect (SSR-safe) + passive: false
  // so preventDefault works.
  useEffect(() => {
    const el = canvasScrollRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const rect = el!.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      applyZoom((s) => s * factor, { cx, cy });
      setZoomMode("custom");
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [applyZoom]);

  // Plan 02-12 FIX 2: after React commits a new `scale`, restore scroll so the
  // document point that was under the cursor stays under the cursor. Math:
  //   newScrollLeft = docX * scale - cx
  //   newScrollTop  = docY * scale - cy
  // useLayoutEffect runs after layout but before paint, so the user sees a
  // single composited frame with the new zoom + corrected scroll — no jitter.
  // Component is `"use client"`, so SSR isn't a concern here.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor) return;
    const el = canvasScrollRef.current;
    if (!el) return;
    el.scrollLeft = anchor.docX * scale - anchor.cx;
    el.scrollTop = anchor.docY * scale - anchor.cy;
    pendingAnchorRef.current = null;
  }, [scale]);

  // Plan 02-12 FIX 1: debounced re-rasterize. The CSS-transform wrapper in
  // <AssetCanvas> handles interactive zoom for free at compositor speed; once
  // the user pauses for RASTERIZE_DEBOUNCE_MS we bump committedScale so the
  // renderer re-rasterizes once at the new target zoom and the wrapper's
  // transform ratio resets to 1.0 (visually identical, but pixel-crisp).
  useEffect(() => {
    if (scale === committedScale) return;
    const id = setTimeout(() => {
      setCommittedScale(scale);
    }, RASTERIZE_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [scale, committedScale]);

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
              <div className="flex flex-col gap-6 py-6">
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
                      scale={committedScale}
                      displayScale={scale}
                      onPagesLoaded={handlePagesLoaded}
                    />
                  );
                })}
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

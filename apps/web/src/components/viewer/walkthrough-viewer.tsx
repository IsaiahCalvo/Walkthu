"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  const [scale, setScale] = useState(1);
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

  const onZoomIn = useCallback(() => {
    setScale((s) => Math.min(4, +(s + 0.25).toFixed(2)));
    setZoomMode("custom");
  }, []);
  const onZoomOut = useCallback(() => {
    setScale((s) => Math.max(0.25, +(s - 0.25).toFixed(2)));
    setZoomMode("custom");
  }, []);
  const onFitPage = useCallback(() => {
    // Phase 2 simplification: fit-page sets scale=1 (the natural page size).
    // True fit-page math (vs container height) is wired in Phase 3 once
    // pin overlays need the exact viewport math.
    setScale(1);
    setZoomMode("fit-page");
  }, []);
  const onFitWidth = useCallback(() => {
    // Phase 2 simplification: fit-width sets scale=1.5 — a sensible "make the
    // page fill the canvas width" approximation. True fit-width math
    // (canvas.clientWidth / page.naturalWidth) is wired in Phase 3.
    setScale(1.5);
    setZoomMode("fit-width");
  }, []);

  // Plan 02-10 FIX 2: ctrl/cmd + wheel zooms in 0.1 steps, clamped to the
  // same [0.25, 4] bounds as onZoomIn/onZoomOut. Plain wheel falls through
  // to the browser's native scroll on the canvas container.
  useEffect(() => {
    const el = canvasScrollRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const step = e.deltaY < 0 ? 0.1 : -0.1;
      setScale((s) => {
        const next = +(s + step).toFixed(2);
        if (next < 0.25) return 0.25;
        if (next > 4) return 4;
        return next;
      });
      setZoomMode("custom");
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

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
                      scale={scale}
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

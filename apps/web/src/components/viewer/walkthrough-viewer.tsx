"use client";

import { useCallback, useState } from "react";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { ViewerTopBar } from "./viewer-top-bar";
import { FloorRail } from "./floor-rail";
import { ViewerToolbar } from "./viewer-toolbar";
import { ZoomControls } from "./zoom-controls";
import { AssetCanvas } from "./asset-canvas";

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

  const formatLabel = deriveFormatLabel(initialData);
  const floorCount = initialData.floors.length;
  const nodeCount = initialData.nodes.length;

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

  return (
    <div
      data-testid="walkthrough-viewer"
      className="flex h-full flex-1 flex-col bg-[var(--bg-canvas)]"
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

        <div className="relative flex-1 min-w-0 overflow-y-auto">
          <ViewerToolbar
            activeTool={activeTool}
            onToolChange={setActiveTool}
          />

          {activeTool === "place-node" ? (
            <div
              data-testid="place-node-banner"
              className="sticky top-0 z-20 bg-[var(--accent)] px-4 py-2 text-center text-[13px] font-semibold text-white"
            >
              Click anywhere on the floor plan to place a node
            </div>
          ) : null}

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

          <ZoomControls
            scale={scale}
            zoomMode={zoomMode}
            onZoomIn={onZoomIn}
            onZoomOut={onZoomOut}
            onFitPage={onFitPage}
            onFitWidth={onFitWidth}
          />
        </div>
      </div>
    </div>
  );
}

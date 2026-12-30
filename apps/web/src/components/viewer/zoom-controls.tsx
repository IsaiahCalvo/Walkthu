"use client";

import { RailDivider } from "./zoom-control-primitives";
import { ZoomFitMenu } from "./zoom-fit-menu";
import { ZoomPageControl } from "./zoom-page-control";
import { ZoomPercentControl } from "./zoom-percent-control";
import type { ZoomMode } from "./zoom-controls-model";
import { FullScreenButton } from "./full-screen-button";
import { DrawingPreferences } from "./drawing-preferences";
import { useViewerMode } from "./viewer-mode";
import { useLiveScale, type LiveScale } from "./viewer-live-scale";

export {
  FIT_OPTIONS,
  normalizePageNumberInput,
  type ZoomMode,
} from "./zoom-controls-model";

type Props = {
  scale: number;
  /** The plan's live scale, ahead of `scale` during a wheel or pinch (#849). */
  liveScale?: LiveScale;
  zoomMode: ZoomMode;
  activePageNumber: number;
  pageCount: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomPercentChange: (percent: number) => void;
  onPageNumberChange: (pageNumber: number, step?: boolean) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
  placement?: "floating" | "rail";
  railOpen?: boolean;
  showPageControl?: boolean;
  showFitControl?: boolean;
};

export function ZoomControls({
  scale,
  liveScale,
  zoomMode,
  activePageNumber,
  pageCount,
  onZoomIn,
  onZoomOut,
  onZoomPercentChange,
  onPageNumberChange,
  onFitPage,
  onFitWidth,
  onFitHeight,
  placement = "floating",
  railOpen = true,
  showPageControl = true,
  showFitControl = true,
}: Props) {
  const { mode } = useViewerMode();
  const percentValue = Math.round(useLiveScale(liveScale, scale) * 100);

  return (
    <div
      data-testid="zoom-controls"
      data-placement={placement}
      data-open={railOpen}
      className={
        placement === "floating"
          ? "absolute bottom-4 right-8 z-20 flex items-center gap-0.5 rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-0.5 shadow-[var(--shadow-float)] translate-x-[calc(-1*(var(--notes-rail-width,0px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px)))] transition-[translate] duration-[var(--motion-panel)] ease-[var(--ease-out)]"
          : `flex ${railOpen ? "w-full items-center justify-center gap-1 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-1" : "rail-stack flex-col items-center gap-1"}`
      }
    >
      <ZoomPercentControl
        percentValue={percentValue}
        railOpen={railOpen}
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onZoomPercentChange={onZoomPercentChange}
      />

      {showPageControl && pageCount > 0 ? (
        <>
          <RailDivider railOpen={railOpen} />
          <ZoomPageControl
            activePageNumber={activePageNumber}
            pageCount={pageCount}
            railOpen={railOpen}
            onPageNumberChange={onPageNumberChange}
          />
        </>
      ) : null}

      {showFitControl ? (
        <>
          <RailDivider railOpen={railOpen} />
          <ZoomFitMenu
            zoomMode={zoomMode}
            placement={placement}
            railOpen={railOpen}
            onFitPage={onFitPage}
            onFitWidth={onFitWidth}
            onFitHeight={onFitHeight}
          />
          {placement === "rail" ? <FullScreenButton /> : null}
        </>
      ) : null}

      {/* A phone keeps these in its left rail's More (phone-rail-foot.tsx). */}
      {placement === "rail" && mode === "edit" ? (
        <>
          <RailDivider railOpen={railOpen} />
          <DrawingPreferences />
        </>
      ) : null}
    </div>
  );
}

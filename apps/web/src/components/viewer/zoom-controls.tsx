"use client";

import { useSyncExternalStore } from "react";

import { RailDivider } from "./zoom-control-primitives";
import { ZoomFitMenu } from "./zoom-fit-menu";
import { ZoomPageControl } from "./zoom-page-control";
import { ZoomPercentControl } from "./zoom-percent-control";
import type { ZoomMode } from "./zoom-controls-model";

export {
  FIT_OPTIONS,
  normalizePageNumberInput,
  type ZoomMode,
} from "./zoom-controls-model";

type Props = {
  scale: number;
  scaleStore?: { getScale: () => number; subscribe: (listener: () => void) => () => void };
  zoomMode: ZoomMode;
  activePageNumber: number;
  pageCount: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomPercentChange: (percent: number) => void;
  onPageNumberChange: (pageNumber: number) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
  placement?: "floating" | "rail";
  railOpen?: boolean;
};

export function ZoomControls({
  scale,
  scaleStore,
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
}: Props) {
  const shownScale = useSyncExternalStore(scaleStore?.subscribe ?? subscribeStaticScale, scaleStore?.getScale ?? (() => scale), () => scale);
  const percentValue = Math.round(shownScale * 100);

  return (
    <div
      data-testid="zoom-controls"
      data-placement={placement}
      data-open={railOpen}
      className={
        placement === "floating"
          ? "absolute bottom-4 right-[calc(max(var(--notes-rail-width,0px),var(--pin-sidebar-width,0px))+2rem)] z-20 flex items-center gap-0.5 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-0.5 shadow-[0_10px_24px_rgba(0,0,0,0.45)] transition-[right] duration-200 ease-out"
          : `flex ${railOpen ? "w-full items-center justify-center gap-1 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-1" : "flex-col items-center gap-1"}`
      }
    >
      <ZoomPercentControl
        percentValue={percentValue}
        railOpen={railOpen}
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onZoomPercentChange={onZoomPercentChange}
      />

      {pageCount > 0 ? (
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

      <RailDivider railOpen={railOpen} />
      <ZoomFitMenu
        zoomMode={zoomMode}
        placement={placement}
        railOpen={railOpen}
        onFitPage={onFitPage}
        onFitWidth={onFitWidth}
        onFitHeight={onFitHeight}
      />
    </div>
  );
}

function subscribeStaticScale() { return () => {}; }

"use client";

type ZoomMode = "custom" | "fit-page" | "fit-width";

type Props = {
  scale: number; // 0..N — when zoomMode === "custom"
  zoomMode: ZoomMode;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitPage: () => void;
  onFitWidth: () => void;
};

export function ZoomControls({
  scale,
  zoomMode,
  onZoomIn,
  onZoomOut,
  onFitPage,
  onFitWidth,
}: Props) {
  const percentLabel = `${Math.round(scale * 100)}%`;

  return (
    <div
      data-testid="zoom-controls"
      className="absolute right-4 bottom-4 z-10 flex items-center gap-1 rounded-lg border border-[var(--border-2)] bg-[var(--bg-chrome)] p-1 shadow-lg"
    >
      <button
        type="button"
        onClick={onZoomOut}
        aria-label="Zoom out"
        className="flex h-8 w-8 items-center justify-center rounded-md text-[16px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <span aria-hidden="true">−</span>
      </button>
      <span className="px-2 text-[12px] tabular-nums text-[var(--text-secondary)]">
        {percentLabel}
      </span>
      <button
        type="button"
        onClick={onZoomIn}
        aria-label="Zoom in"
        className="flex h-8 w-8 items-center justify-center rounded-md text-[16px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <span aria-hidden="true">+</span>
      </button>
      <div className="mx-1 h-5 w-px bg-[var(--border-2)]" />
      <button
        type="button"
        onClick={onFitPage}
        aria-label="Fit page"
        data-active={zoomMode === "fit-page"}
        className="flex h-8 items-center rounded-md px-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:bg-[var(--accent-bg)] data-[active=true]:text-[var(--text-primary)]"
      >
        Fit page
      </button>
      <button
        type="button"
        onClick={onFitWidth}
        aria-label="Fit width"
        data-active={zoomMode === "fit-width"}
        className="flex h-8 items-center rounded-md px-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:bg-[var(--accent-bg)] data-[active=true]:text-[var(--text-primary)]"
      >
        Fit width
        <span aria-hidden="true" className="ml-1 text-[14px]">
          ⤢
        </span>
      </button>
    </div>
  );
}

"use client";

import type { ReactNode } from "react";
import { PAGE_SPREADS, setPageSpread, type PageSpread } from "./page-spread";
import { ViewToolButtons } from "./view-strip-menu";
import type { FitMode, ZoomMode } from "./zoom-controls-model";

// Nightly "view-strip": Survey's View card (ViewStripMenu.jsx and
// viewCardBody() in Survey's AppShell). Page fit opens one small card that
// holds every view choice: Fit, Pages, then the view tool buttons. Word
// buttons keep the card open, so the change shows while it is still there.

const FIT_WORDS: Array<{ id: FitMode; label: string }> = [
  { id: "fit-page", label: "Page" },
  { id: "fit-width", label: "Width" },
  { id: "fit-height", label: "Height" },
];

export const VIEW_CARD_WIDTH = 248;

function WordRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2 px-1 py-1">
      <span className="w-[60px] shrink-0 text-[11px] text-[var(--text-muted)]">{label}</span>
      <div className="flex min-w-0 flex-1 overflow-hidden rounded-[6px] border border-[var(--border-1)]">
        {children}
      </div>
    </div>
  );
}

function WordButton({
  active,
  onClick,
  children,
  last,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  last: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-active={active}
      onClick={onClick}
      className={`h-7 min-w-0 flex-1 truncate px-1.5 text-[12px] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] ${
        last ? "" : "border-r border-[var(--border-1)]"
      } ${
        active
          ? "bg-[var(--bg-elev-3)] font-semibold text-[var(--text-primary)]"
          : "font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      }`}
    >
      {children}
    </button>
  );
}

export function ViewCardBody({
  zoomMode,
  fitHandlers,
  spreadsEnabled,
  spread,
}: {
  zoomMode: ZoomMode;
  fitHandlers: Record<FitMode, () => void>;
  spreadsEnabled: boolean;
  spread: PageSpread;
}) {
  return (
    <div data-testid="view-card" className="flex flex-col">
      <div className="px-1 pb-1 pt-0.5 text-[12px] font-semibold text-[var(--text-primary)]">View</div>
      <WordRow label="Fit">
        {FIT_WORDS.map((option, i) => (
          <WordButton
            key={option.id}
            active={zoomMode === option.id}
            onClick={fitHandlers[option.id]}
            last={i === FIT_WORDS.length - 1}
          >
            {option.label}
          </WordButton>
        ))}
      </WordRow>
      {spreadsEnabled ? (
        <WordRow label="Pages">
          {PAGE_SPREADS.map((option, i) => (
            <WordButton
              key={option.id}
              active={spread === option.id}
              onClick={() => setPageSpread(option.id)}
              last={i === PAGE_SPREADS.length - 1}
            >
              {option.label}
            </WordButton>
          ))}
        </WordRow>
      ) : null}
      <ViewToolsRow />
    </div>
  );
}

function ViewToolsRow() {
  return (
    <div className="mt-1 border-t border-[var(--border-1)] px-0.5 pt-1 empty:hidden [&:not(:has(button))]:hidden">
      <ViewToolButtons />
    </div>
  );
}

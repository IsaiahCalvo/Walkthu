"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { PAGE_SPREADS, setPageSpread, type PageSpread } from "./page-spread";
import { ViewToolButtons } from "./view-strip-menu";
import type { FitMode, ZoomMode } from "./zoom-controls-model";
import "./view-card.css";

// Nightly "view-strip": Survey's View card (ViewStripMenu.jsx and
// viewCardBody() in Survey's AppShell). Page fit opens one small card that
// holds every view choice: Fit, Pages, then the view tool buttons. Word
// buttons keep the card open, so the change shows while it is still there.

const FIT_WORDS: Array<{ id: FitMode; label: string }> = [
  { id: "fit-page", label: "Page" },
  { id: "fit-width", label: "Width" },
  { id: "fit-height", label: "Height" },
];

export { VIEW_CARD_WIDTH } from "./view-card-layout";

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
  // Nightly "suite-match": Survey's calmer card (view-card-layout.ts).
  const calm = useWebFeatureOn("suite-match");
  if (calm) {
    return (
      <CalmViewCardBody
        zoomMode={zoomMode}
        fitHandlers={fitHandlers}
        spreadsEnabled={spreadsEnabled}
        spread={spread}
      />
    );
  }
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

// Nightly "suite-match": the same card on Survey's calm layout. Every row is
// one shape, a 72px name column (the name over the chosen value) and then a
// segmented control of word buttons; the view tools sit on the foot as five
// equal cells (view-card.css, the `view-card-calm` classes). The same
// controls as the card above, in the same order, doing the same things.

function CalmRow({
  label,
  value,
  cells,
  children,
}: {
  label: string;
  value: string;
  cells: number;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="view-card-calm__row">
      <span className="view-card-calm__name">
        <span id={id} className="view-card-calm__label">{label}</span>
        <span className="view-card-calm__value">{value}</span>
      </span>
      <div className="view-card-calm__seg" style={{ "--cells": cells } as CSSProperties}>
        {children}
      </div>
    </div>
  );
}

function CalmCell({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-active={active}
      onClick={onClick}
      className="view-card-calm__cell"
    >
      {children}
    </button>
  );
}

function CalmViewCardBody({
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
  const fitNow = FIT_WORDS.find((option) => option.id === zoomMode)?.label ?? "Custom";
  const spreadNow = PAGE_SPREADS.find((option) => option.id === spread)?.label ?? "Single";
  return (
    <div data-testid="view-card" data-calm="true" className="view-card-calm">
      <div className="view-card-calm__head">View</div>
      <div className="view-card-calm__rows">
        <CalmRow label="Fit" value={fitNow} cells={FIT_WORDS.length}>
          {FIT_WORDS.map((option) => (
            <CalmCell key={option.id} active={zoomMode === option.id} onClick={fitHandlers[option.id]}>
              {option.label}
            </CalmCell>
          ))}
        </CalmRow>
        {spreadsEnabled ? (
          <CalmRow label="Pages" value={spreadNow} cells={PAGE_SPREADS.length}>
            {PAGE_SPREADS.map((option) => (
              <CalmCell key={option.id} active={spread === option.id} onClick={() => setPageSpread(option.id)}>
                {option.label}
              </CalmCell>
            ))}
          </CalmRow>
        ) : null}
      </div>
      <div className="view-card-calm__foot">
        <ViewToolButtons calm />
      </div>
    </div>
  );
}

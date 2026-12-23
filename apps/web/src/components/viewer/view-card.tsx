"use client";

import { useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import {
  GRID_COLUMN_CHOICES,
  PAGE_SCROLLS,
  PAGE_SPREADS,
  SUITE_PAGE_SPREADS,
  setGridColumns,
  setPageScroll,
  effectivePageScroll,
  setPageSpread,
  useGridColumnsSetting,
  usePageScrollSetting,
  type GridColumns,
  type PageScroll,
  type PageSpread,
} from "./page-spread";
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
  phone = false,
  zoom,
}: {
  zoomMode: ZoomMode;
  fitHandlers: Record<FitMode, () => void>;
  spreadsEnabled: boolean;
  spread: PageSpread;
  phone?: boolean;
  /** The phone's zoom steps: they sit under the title, as in Survey. */
  zoom?: ReactNode;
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
        phone={phone}
        zoom={zoom}
      />
    );
  }
  return (
    <div data-testid="view-card" className="flex flex-col">
      <div className="px-1 pb-1 pt-0.5 text-[12px] font-semibold text-[var(--text-primary)]">View</div>
      {zoom}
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
// segmented control of Survey's pictures, each one's full name its tooltip
// and accessible name; the view tools sit on the foot in Survey's equal
// cells (view-card.css, the `view-card-calm` classes). The same controls as
// the card above, in the same order, doing the same things.

function CalmRow({
  label,
  value,
  cells,
  off = false,
  children,
}: {
  label: string;
  value: string;
  cells: number;
  /** Greyed out but kept in place (Survey: Columns unless Grid), so a click
   * never moves the rows. */
  off?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const radios = Array.from(row.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]:enabled') ?? []);
    const entry = radios.find((radio) => radio.getAttribute("aria-checked") === "true") ?? radios[0];
    for (const radio of radios) radio.tabIndex = radio === entry ? 0 : -1;
  });
  return (
    <div
      ref={row}
      role="radiogroup"
      aria-labelledby={id}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:enabled'));
        const index = radios.indexOf(event.target as HTMLButtonElement);
        if (index < 0) return;
        event.preventDefault();
        const next = radios[(index + (event.key === "ArrowRight" ? 1 : radios.length - 1)) % radios.length];
        next?.focus();
        next?.click();
      }}
      aria-disabled={off || undefined}
      data-off={off || undefined}
      className="view-card-calm__row"
    >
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
  label,
  onClick,
  off = false,
  children,
  ...rest
}: {
  active: boolean;
  /** The choice's full name: its accessible name and its tooltip. */
  label: string;
  onClick: () => void;
  /** Can't be picked now; stays in place, greyed out. */
  off?: boolean;
  children: ReactNode;
} & Record<`data-${string}`, string>) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={off}
      aria-disabled={off || undefined}
      aria-label={label}
      data-tip={label}
      data-tip-side="above"
      data-active={active}
      onClick={() => {
        if (!off) onClick();
      }}
      className="view-card-calm__cell"
      {...rest}
    >
      {children}
    </button>
  );
}

// Survey's pictures for the calm card's choices (Survey: src/Icons.jsx,
// fitPage / fitWidth / fitHeight and pagesSingle / pagesDouble / pagesCover),
// drawn at 18px. Owner, in Survey's AppShell viewCardBody(): "The choices
// are pictures; each one's name is its tooltip."
function CalmFitGlyph({ mode }: { mode: FitMode }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {mode === "fit-width" ? (
        <>
          <rect x="4" y="5" width="16" height="14" rx="1.56" />
          <path d="M7 12H17M7 12L10 9M7 12L10 15M17 12L14 9M17 12L14 15" />
        </>
      ) : mode === "fit-height" ? (
        <>
          <rect x="5" y="4" width="14" height="16" rx="1.56" />
          <path d="M12 7V17M12 7L9 10M12 7L15 10M12 17L9 14M12 17L15 14" />
        </>
      ) : (
        <>
          <rect x="6" y="3" width="12" height="18" rx="1.33" />
          <path d="M9 7H15M9 11H15M9 15H13" />
        </>
      )}
    </svg>
  );
}

function CalmSpreadGlyph({ spread }: { spread: PageSpread }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      {spread === "double" ? (
        <>
          <rect x="3.5" y="5" width="7.75" height="14" rx="0.86" />
          <rect x="12.75" y="5" width="7.75" height="14" rx="0.86" />
        </>
      ) : spread === "cover" ? (
        <>
          <rect x="3.5" y="5" width="7.75" height="14" rx="0.86" strokeDasharray="2 2" opacity="0.5" />
          <rect x="12.75" y="5" width="7.75" height="14" rx="0.86" />
        </>
      ) : spread === "grid" ? (
        <>
          <rect x="4" y="4" width="6.75" height="6.75" rx="0.75" />
          <rect x="13.25" y="4" width="6.75" height="6.75" rx="0.75" />
          <rect x="4" y="13.25" width="6.75" height="6.75" rx="0.75" />
          <rect x="13.25" y="13.25" width="6.75" height="6.75" rx="0.75" />
        </>
      ) : (
        <rect x="7" y="4" width="10" height="16" rx="1.11" />
      )}
    </svg>
  );
}

function CalmScrollGlyph({ scroll }: { scroll: PageScroll }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {scroll === "paged" ? (
        <>
          <rect x="8" y="4" width="8" height="16" rx="0.89" />
          <path d="M5 9.5L2.5 12L5 14.5M19 9.5L21.5 12L19 14.5" />
        </>
      ) : scroll === "across" ? (
        <>
          <rect x="3" y="3" width="8" height="10" rx="0.89" />
          <rect x="13" y="3" width="8" height="10" rx="0.89" />
          <path d="M6 19H18M18 19L15.75 16.75M18 19L15.75 21.25" />
        </>
      ) : (
        <>
          <rect x="4" y="3" width="10" height="8" rx="0.89" />
          <rect x="4" y="13" width="10" height="8" rx="0.89" />
          <path d="M19 6V18M19 18L16.75 15.75M19 18L21.25 15.75" />
        </>
      )}
    </svg>
  );
}

const COLUMN_CHOICES: readonly GridColumns[] = ["auto", ...GRID_COLUMN_CHOICES];

function CalmViewCardBody({
  zoomMode,
  fitHandlers,
  spreadsEnabled,
  spread,
  phone,
  zoom,
}: {
  zoomMode: ZoomMode;
  fitHandlers: Record<FitMode, () => void>;
  spreadsEnabled: boolean;
  spread: PageSpread;
  phone: boolean;
  zoom?: ReactNode;
}) {
  const fitNow = FIT_WORDS.find((option) => option.id === zoomMode)?.label ?? "Custom";
  const spreadNow = SUITE_PAGE_SPREADS.find((option) => option.id === spread)?.label ?? "Single";
  const columns = useGridColumnsSetting();
  const scrollSetting = usePageScrollSetting();
  const gridOn = spread === "grid";
  const scroll = effectivePageScroll(spread, scrollSetting);
  const rows = gridOn && scroll === "across";
  const axis = rows ? "Rows" : "Columns";
  const scrollNow = PAGE_SCROLLS.find((option) => option.id === scroll)?.label ?? "Down";
  const columnsNow = gridOn ? (columns === "auto" ? "Auto" : `${columns} ${rows ? "down" : "across"}`) : "Grid only";
  return (
    <div data-testid="view-card" data-calm="true" data-phone={phone || undefined} className="view-card-calm">
      <div className="view-card-calm__head">View</div>
      {zoom}
      <div className="view-card-calm__rows">
        <CalmRow label="Fit" value={fitNow} cells={FIT_WORDS.length}>
          {FIT_WORDS.map((option) => (
            <CalmCell
              key={option.id}
              active={zoomMode === option.id}
              label={`Fit ${option.label.toLowerCase()}`}
              onClick={fitHandlers[option.id]}
            >
              <CalmFitGlyph mode={option.id} />
            </CalmCell>
          ))}
        </CalmRow>
        {spreadsEnabled && !phone ? (
          <>
            <CalmRow label="Pages" value={spreadNow} cells={SUITE_PAGE_SPREADS.length}>
              {SUITE_PAGE_SPREADS.map((option) => (
                <CalmCell
                  key={option.id}
                  active={spread === option.id}
                  label={option.label}
                  onClick={() => setPageSpread(option.id)}
                  data-page-spread={option.id}
                >
                  <CalmSpreadGlyph spread={option.id} />
                </CalmCell>
              ))}
            </CalmRow>
            <CalmRow label={axis} value={columnsNow} cells={COLUMN_CHOICES.length} off={!gridOn}>
              {COLUMN_CHOICES.map((n) => (
                <CalmCell
                  key={n}
                  active={gridOn && columns === n}
                  off={!gridOn}
                  label={n === "auto" ? `${axis} from the page count` : `${n} ${axis.toLowerCase()}`}
                  onClick={() => setGridColumns(n)}
                  data-grid-columns={String(n)}
                >
                  {n === "auto" ? "Auto" : n}
                </CalmCell>
              ))}
            </CalmRow>
          </>
        ) : null}
        {spreadsEnabled && !phone ? (
            <CalmRow label="Scroll" value={scrollNow} cells={PAGE_SCROLLS.length}>
              {PAGE_SCROLLS.map((option) => {
                const off = option.id === "paged" && gridOn;
                return (
                  <CalmCell
                    key={option.id}
                    active={scroll === option.id}
                    off={off}
                    label={option.label}
                    onClick={() => setPageScroll(option.id)}
                    data-view-scroll={option.id}
                  >
                    <CalmScrollGlyph scroll={option.id} />
                  </CalmCell>
                );
              })}
            </CalmRow>
        ) : null}
      </div>
      <div className="view-card-calm__foot">
        <ViewToolButtons calm phone={phone} />
      </div>
    </div>
  );
}

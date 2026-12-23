"use client";

import { usePhoneBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { useExitCopyRef } from "@/lib/exit-copy";
import { useRef, useState } from "react";
import { PAGE_GRID_SIZES, type PageGridSize } from "./page-grid";
import { viewToolWord } from "./view-card-layout";

// The view tools: Page grid and Dark pages. They sit at the foot of the left
// rail, or (Nightly "view-strip") in the Page fit View card (view-card.tsx).
// Either place, a button does the same
// thing and shows on and off the same way; the hooks that hold the state stay
// with the rail that is always mounted, so a saved choice applies on load.

export type ViewToolPlacement = "rail" | "strip";

const RAIL_CELL =
  "flex h-10 w-[31px] items-center justify-center rounded-md hover:bg-[var(--bg-elev-2)] active:bg-[var(--pressed)] active:transition-none hover:text-[var(--text-primary)]";

/** In the View card a cell takes the shared hover and press (globals.css). */
export const STRIP_CELL =
  "flex h-8 w-9 cursor-pointer items-center justify-center rounded-md transition-colors duration-[var(--motion-state)] ease-[var(--ease-out)]";

function cellClass(placement: ViewToolPlacement) {
  return placement === "strip" ? STRIP_CELL : RAIL_CELL;
}

/** Nightly "suite-match": a View card foot cell, an 18px icon over one
 * short word, the full name as its tooltip (view-card.css). */
function CalmWord({ name }: { name: string }) {
  return <span className="view-card-calm__word">{viewToolWord(name, true)}</span>;
}

export function PageGridButton({
  size,
  onChoose,
  placement,
  calm = false,
}: {
  size: PageGridSize;
  onChoose: (size: PageGridSize) => void;
  placement: ViewToolPlacement;
  /** Nightly "suite-match", in the View card only. */
  calm?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inStrip = placement === "strip";

  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // the menu and still does its job, and Escape closes this menu before the
  // card or strip under it (R5).
  useLightPopover(menuOpen, { refs: [rootRef], close: () => setMenuOpen(false) });
  usePhoneBackLayer(menuOpen, () => setMenuOpen(false));
  const menuExitRef = useExitCopyRef<HTMLDivElement>("menu");

  const gridOn = size !== "off";
  const menuPlace = inStrip
    ? "bottom-0 right-full mr-3"
    : "bottom-full left-2 mb-2";

  return (
    <div
      ref={rootRef}
      data-rail-extra={inStrip ? undefined : true}
      className={calm ? "view-card-calm__cell-wrap relative flex" : "relative flex justify-center"}
    >
      {menuOpen ? (
        <div
          ref={menuExitRef}
          role="menu"
          aria-label="Page grid"
          data-side={inStrip ? undefined : "top"}
          className={`absolute ${menuPlace} z-[90] w-44 rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-1 shadow-[var(--shadow-popover)]`}
        >
          {[{ id: "off" as const, label: "No grid", hint: "" }, ...PAGE_GRID_SIZES].map((option) => (
            <button
              key={option.id}
              type="button"
              role="menuitemradio"
              aria-checked={size === option.id}
              onClick={() => {
                onChoose(option.id);
                setMenuOpen(false);
              }}
              className={`menu-row flex h-9 w-full items-center justify-between rounded text-left hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] ${size === option.id ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
            >
              <span className="flex items-center gap-[var(--menu-item-gap)]">
                <span aria-hidden="true" className="w-3 text-[var(--accent)]">
                  {size === option.id ? "✓" : ""}
                </span>
                {option.label}
              </span>
              {option.hint ? (
                <span className="text-[var(--text-muted)]">{option.hint}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      {calm ? (
        <button
          type="button"
          data-testid="page-grid-toggle"
          data-strip-item
          aria-label="Page grid"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          data-tip="Page grid"
          data-tip-side="above"
          data-on={gridOn || menuOpen ? "true" : undefined}
          onClick={() => setMenuOpen((open) => !open)}
          className="view-card-calm__tool"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <path d="M9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" />
          </svg>
          <CalmWord name="Page grid" />
        </button>
      ) : (
        <button
          type="button"
          data-testid="page-grid-toggle"
          data-strip-item={inStrip ? true : undefined}
          aria-label="Page grid"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="Page grid"
          data-tip-side={inStrip ? "above" : undefined}
          onClick={() => setMenuOpen((open) => !open)}
          className={`${cellClass(placement)} ${gridOn ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"}`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <path d="M9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" />
          </svg>
        </button>
      )}
    </div>
  );
}

export function DarkPagesButton({
  on,
  onToggle,
  placement,
  calm = false,
}: {
  on: boolean;
  onToggle: () => void;
  placement: ViewToolPlacement;
  /** Nightly "suite-match", in the View card only. */
  calm?: boolean;
}) {
  const inStrip = placement === "strip";
  if (calm) {
    return (
      <div className="view-card-calm__cell-wrap flex">
        <button
          type="button"
          data-testid="dark-pages-toggle"
          data-strip-item
          aria-label="Dark pages"
          aria-pressed={on}
          data-tip={on ? "Light pages" : "Dark pages"}
          data-tip-side="above"
          data-on={on ? "true" : undefined}
          onClick={onToggle}
          className="view-card-calm__tool"
        >
          {/* Survey's DarkPagesGlyph: an outline moon, on or off; on shows
              in the accent (view-card.css). */}
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
          </svg>
          <CalmWord name="Dark pages" />
        </button>
      </div>
    );
  }
  return (
    <div data-rail-extra={inStrip ? undefined : true} className="flex justify-center">
      <button
        type="button"
        data-testid="dark-pages-toggle"
        data-strip-item={inStrip ? true : undefined}
        aria-label="Dark pages"
        aria-pressed={on}
        title={on ? "Light pages" : "Dark pages"}
        data-tip-side={inStrip ? "above" : undefined}
        onClick={onToggle}
        className={`${cellClass(placement)} ${on ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      </button>
    </div>
  );
}

/** Survey's eye: closed (struck through) while the marks are hidden. */
export function MarksEye({ hidden, size, className }: { hidden: boolean; size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      {hidden ? <line x1="3" y1="3" x2="21" y2="21" /> : <circle cx="12" cy="12" r="3" />}
    </svg>
  );
}

/** Nightly "suite-match": Survey's Hide marks switch (marks-hidden.ts), an
 * eye that closes while the marks are hidden. */
export function HideMarksButton({
  hidden,
  onToggle,
  calm = false,
}: {
  hidden: boolean;
  onToggle: () => void;
  calm?: boolean;
}) {
  const glyph = <MarksEye hidden={hidden} className={calm ? undefined : "h-[18px] w-[18px]"} />;
  const tip = hidden ? "Show all marks" : "Hide all marks";
  if (calm) {
    return (
      <div className="view-card-calm__cell-wrap flex">
        <button
          type="button"
          data-testid="hide-marks-toggle"
          data-strip-item
          aria-label="Hide all marks"
          aria-pressed={hidden}
          data-tip={tip}
          data-tip-side="above"
          data-on={hidden ? "true" : undefined}
          onClick={onToggle}
          className="view-card-calm__tool"
        >
          {glyph}
          <CalmWord name="Hide marks" />
        </button>
      </div>
    );
  }
  return (
    <div className="flex justify-center">
      <button
        type="button"
        data-testid="hide-marks-toggle"
        data-strip-item
        aria-label="Hide all marks"
        aria-pressed={hidden}
        title={tip}
        data-tip-side="above"
        onClick={onToggle}
        className={`${STRIP_CELL} ${hidden ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
      >
        {glyph}
      </button>
    </div>
  );
}

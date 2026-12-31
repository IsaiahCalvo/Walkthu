"use client";

import { viewToolLook, viewToolWord } from "./view-card-layout";

// The view tools: Dark pages and Hide marks (Page grid: view-tool-menus.tsx). They sit at the foot of the left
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
function CalmWord({ name, phone }: { name: string; phone: boolean }) {
  return <span className={viewToolLook(phone).word}>{viewToolWord(name, true)}</span>;
}

export function DarkPagesButton({
  on,
  onToggle,
  placement,
  calm = false,
  phone = false,
}: {
  on: boolean;
  onToggle: () => void;
  placement: ViewToolPlacement;
  /** Nightly "suite-match", in the View card only. */
  calm?: boolean;
  /** In the phone's View drawer. */
  phone?: boolean;
}) {
  const inStrip = placement === "strip";
  if (calm) {
    return (
      <div className={viewToolLook(phone).cell}>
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
          className={viewToolLook(phone).tool}
        >
          {/* Survey's DarkPagesGlyph: an outline moon, on or off; on shows
              in the accent (view-card.css). */}
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
          </svg>
          <CalmWord name="Dark pages" phone={phone} />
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
  phone = false,
}: {
  hidden: boolean;
  onToggle: () => void;
  calm?: boolean;
  /** In the phone's View drawer. */
  phone?: boolean;
}) {
  const glyph = <MarksEye hidden={hidden} className={calm ? undefined : "h-[18px] w-[18px]"} />;
  const tip = hidden ? "Show all marks" : "Hide all marks";
  if (calm) {
    return (
      <div className={viewToolLook(phone).cell}>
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
          className={viewToolLook(phone).tool}
        >
          {glyph}
          <CalmWord name="Hide marks" phone={phone} />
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

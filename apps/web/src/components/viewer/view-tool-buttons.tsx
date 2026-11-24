"use client";

import { useEffect, useRef, useState } from "react";
import { PAGE_GRID_SIZES, type PageGridSize } from "./page-grid";

// The view tools: Page grid and Dark pages. They sit at the foot of the left
// rail, or (Nightly "view-strip") in the row the right rail's View button
// slides out (view-strip-menu.tsx). Either place, a button does the same
// thing and shows on and off the same way; the hooks that hold the state stay
// with the rail that is always mounted, so a saved choice applies on load.

export type ViewToolPlacement = "rail" | "strip";

const RAIL_CELL =
  "flex h-10 w-[31px] items-center justify-center rounded-md hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]";

/** In the strip a cell takes the shared hover and press (globals.css). */
export const STRIP_CELL =
  "flex h-8 w-9 cursor-pointer items-center justify-center rounded-md transition-colors duration-[var(--motion-state)] ease-[var(--ease-out)]";

function cellClass(placement: ViewToolPlacement) {
  return placement === "strip" ? STRIP_CELL : RAIL_CELL;
}

export function PageGridButton({
  size,
  onChoose,
  placement,
}: {
  size: PageGridSize;
  onChoose: (size: PageGridSize) => void;
  placement: ViewToolPlacement;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inStrip = placement === "strip";

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    // In the strip the menu takes Escape first, so Escape closes the menu,
    // then the strip.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (inStrip) event.stopPropagation();
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape, inStrip);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape, inStrip);
    };
  }, [menuOpen, inStrip]);

  const gridOn = size !== "off";
  const menuPlace = inStrip
    ? "bottom-full right-0 mb-3"
    : "bottom-full left-2 mb-2";

  return (
    <div
      ref={rootRef}
      data-rail-extra={inStrip ? undefined : true}
      className="relative flex justify-center"
    >
      {menuOpen ? (
        <div
          role="menu"
          aria-label="Page grid"
          className={`absolute ${menuPlace} z-[90] w-44 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-1 shadow-[0_12px_30px_rgba(0,0,0,0.55)]`}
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
              className={`flex h-9 w-full items-center justify-between gap-2 rounded px-2 text-left text-xs hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] ${size === option.id ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
            >
              <span className="flex items-center gap-2">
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
    </div>
  );
}

export function DarkPagesButton({
  on,
  onToggle,
  placement,
}: {
  on: boolean;
  onToggle: () => void;
  placement: ViewToolPlacement;
}) {
  const inStrip = placement === "strip";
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

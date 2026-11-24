"use client";

import { useEffect, useRef, useState } from "react";
import { useDarkPages } from "./dark-pages";
import { PAGE_GRID_SIZES, usePageGrid } from "./page-grid";
import { FavoriteToolsRailButton } from "./favorite-tools-rail-button";
import { LaserRulerRailButtons } from "./laser-ruler-rail-buttons";

// The left rail's foot tools: the pinned tools button while the bar is
// hidden, the laser and ruler, the page grid and dark pages. Share and
// export moved to the top bar (viewer-share-menu.tsx), where Survey has them.
export function ViewerRailActions() {
  const [darkPagesEnabled, darkPagesOn, toggleDarkPages] = useDarkPages();
  const [pageGridEnabled, pageGridSize, choosePageGrid] = usePageGrid();
  const [gridMenuOpen, setGridMenuOpen] = useState(false);
  const gridRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!gridMenuOpen) return;
    const close = (event: PointerEvent) => {
      if (!gridRootRef.current?.contains(event.target as Node)) setGridMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGridMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [gridMenuOpen]);

  const gridOn = pageGridSize !== "off";

  return (
    <>
      <FavoriteToolsRailButton />
      <LaserRulerRailButtons />
      {pageGridEnabled ? (
        <div ref={gridRootRef} data-rail-extra className="relative flex justify-center">
          {gridMenuOpen ? (
            <div
              role="menu"
              aria-label="Page grid"
              className="absolute bottom-full left-2 z-[90] mb-2 w-44 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-1 shadow-[0_12px_30px_rgba(0,0,0,0.55)]"
            >
              {[{ id: "off" as const, label: "No grid", hint: "" }, ...PAGE_GRID_SIZES].map((size) => (
                <button
                  key={size.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={pageGridSize === size.id}
                  onClick={() => {
                    choosePageGrid(size.id);
                    setGridMenuOpen(false);
                  }}
                  className={`flex h-9 w-full items-center justify-between gap-2 rounded px-2 text-left text-xs hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] ${pageGridSize === size.id ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
                >
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="w-3 text-[var(--accent)]">
                      {pageGridSize === size.id ? "✓" : ""}
                    </span>
                    {size.label}
                  </span>
                  {size.hint ? (
                    <span className="text-[var(--text-muted)]">{size.hint}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            data-testid="page-grid-toggle"
            aria-label="Page grid"
            aria-haspopup="menu"
            aria-expanded={gridMenuOpen}
            title="Page grid"
            onClick={() => setGridMenuOpen((open) => !open)}
            className={`flex h-10 w-[31px] items-center justify-center rounded-md hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] ${gridOn ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"}`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="4" y="4" width="16" height="16" rx="2" />
              <path d="M9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" />
            </svg>
          </button>
        </div>
      ) : null}
      {darkPagesEnabled ? (
        <div data-rail-extra className="flex justify-center">
          <button
            type="button"
            data-testid="dark-pages-toggle"
            aria-label="Dark pages"
            aria-pressed={darkPagesOn}
            title={darkPagesOn ? "Light pages" : "Dark pages"}
            onClick={toggleDarkPages}
            className={`flex h-10 w-[31px] items-center justify-center rounded-md hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] ${darkPagesOn ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill={darkPagesOn ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
              <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
            </svg>
          </button>
        </div>
      ) : null}
    </>
  );
}


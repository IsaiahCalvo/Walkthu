"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useDarkPages } from "./dark-pages";
import { usePageGrid } from "./page-grid";
import { useViewerMode } from "./viewer-mode";
import { useExitPresence } from "./use-exit-presence";
import { DarkPagesButton, PageGridButton } from "./view-tool-buttons";

// Nightly "view-strip", Survey's ViewStripMenu.jsx (owner 2026-11-23: one
// View button on the right rail; pressed, the view tools slide out in a row
// beside it). Page fit stays in the rail above it, as in Survey. Each tool in
// the row works and shows on and off exactly as it did on the left rail.
//
// Escape or a click outside closes the row; a menu one of its tools opens
// takes Escape first. Left and right arrows (Home, End) move along the row.

export function ViewStripRailButton() {
  const enabled = useWebFeatureOn("view-strip");
  const { mode } = useViewerMode();
  // The tools live on the left rail's foot only in edit mode; a share link
  // never applied a saved grid or dark pages, so it mounts none of it.
  if (!enabled || mode !== "edit") return null;
  return <ViewStripTools />;
}

function ViewStripTools() {
  const [darkPagesEnabled, darkPagesOn, toggleDarkPages] = useDarkPages();
  const [pageGridEnabled, pageGridSize, choosePageGrid] = usePageGrid();
  if (!darkPagesEnabled && !pageGridEnabled) return null;
  return (
    <ViewStripMenu>
      {pageGridEnabled ? (
        <PageGridButton size={pageGridSize} onChoose={choosePageGrid} placement="strip" />
      ) : null}
      {darkPagesEnabled ? (
        <DarkPagesButton on={darkPagesOn} onToggle={toggleDarkPages} placement="strip" />
      ) : null}
    </ViewStripMenu>
  );
}

function stripItems(strip: HTMLElement | null): HTMLElement[] {
  return strip ? Array.from(strip.querySelectorAll<HTMLElement>("[data-strip-item]")) : [];
}

export function ViewStripMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const focusFirstRef = useRef(false);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    if (focusFirstRef.current) {
      focusFirstRef.current = false;
      stripItems(stripRef.current)[0]?.focus();
    }
    // Capture: a click in a menu a tool opened is inside the row, so it
    // keeps the row open.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || stripRef.current?.contains(target)) return;
      close(false);
    };
    // Bubble, not capture: an open menu inside takes Escape first.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const onStripKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = stripItems(stripRef.current);
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    let next = -1;
    if (event.key === "ArrowRight") next = (at + 1) % items.length;
    else if (event.key === "ArrowLeft") next = (at - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    if (next < 0) return;
    event.preventDefault();
    items[next]?.focus();
  };

  return (
    <div data-testid="view-strip-menu" className="relative flex h-9 items-center justify-center">
      <button
        ref={buttonRef}
        type="button"
        aria-label="View"
        aria-haspopup="true"
        aria-expanded={open}
        data-view-strip-toggle
        data-tip={open ? "" : "View"}
        data-tip-side="left"
        onClick={(event) => {
          if (open) {
            close(false);
            return;
          }
          // A keyboard press (detail 0) puts focus in the row.
          focusFirstRef.current = event.detail === 0;
          setOpen(true);
        }}
        className={`relative h-6 w-9 cursor-pointer rounded-[5px] ${open ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
      >
        {/* The caret points left: the row slides out over the page. */}
        <svg viewBox="0 0 12 12" aria-hidden="true" className="absolute left-0.5 top-1/2 h-3 w-3 -translate-y-1/2" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
          <path d="M7.5 2.5 4 6l3.5 3.5" />
        </svg>
        <span className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2">
          <ViewOptionsIcon />
        </span>
      </button>
      {shown ? (
        <div
          ref={stripRef}
          role="toolbar"
          aria-label="View"
          aria-orientation="horizontal"
          data-view-strip
          data-closing={leaving ? true : undefined}
          onKeyDown={onStripKeyDown}
          className={`absolute bottom-0 right-[calc(100%+17px)] z-[200] flex flex-row items-center gap-0.5 rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-1 shadow-[var(--shadow-float)] ${
            open
              ? "[animation:wt-strip-in_var(--motion-menu)_var(--ease-out)]"
              : "pointer-events-none [animation:wt-strip-out_var(--motion-menu-exit)_var(--ease-in)_forwards]"
          }`}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Survey's viewOptions glyph: two sliders. */
function ViewOptionsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" />
      <circle cx="15" cy="8" r="2" />
      <circle cx="9" cy="16" r="2" />
    </svg>
  );
}

"use client";

import { useRef, useState } from "react";
import { HomeRowMenu, menuAtButton, type RowMenuAt } from "./home-row-menu";
import { LIST_DENSITIES, type HomeDensity } from "./home-columns";

const CHECK = (
  <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3.5 8.5l3 3 6-7" />
  </svg>
);

/** Survey's list glyph (listChecks) and its Tiles glyph (pages). */
export function ListViewGlyph({ tiles }: { tiles: boolean }) {
  return tiles ? (
    <svg aria-hidden="true" viewBox="0 0 24 19" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="3" y="3" width="9" height="13" rx="1" />
      <rect x="12" y="3" width="9" height="13" rx="1" />
    </svg>
  ) : (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7l2 2 4-4M3 17l2 2 4-4M13 6h8M13 12h8M13 18h8" />
    </svg>
  );
}

/**
 * Survey's view switcher (ListViewButton), at the right end of the list's
 * column heads: Large list, Medium list, Compact list, Tiles. It replaces
 * Walkthru's list / grid toggle. The pick is kept on this device.
 */
export function ListViewButton({ density, onChange }: { density: HomeDensity; onChange: (density: HomeDensity) => void }) {
  const [at, setAt] = useState<RowMenuAt | null>(null);
  const touch = useRef(false);
  return (
    <>
      <button
        type="button"
        data-plain-states=""
        data-home-view-button=""
        data-testid="home-view-button"
        aria-label="List view"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        data-tip="List view"
        data-tip-side="below"
        onPointerDown={(event) => { touch.current = event.pointerType === "touch"; }}
        onClick={(event) => {
          const button = event.currentTarget;
          setAt((open) => (open ? null : menuAtButton(button, touch.current, 160)));
        }}
        // 24px to aim at, but no taller than the heads' line, so the heads
        // stay Survey's 8px + 11px line.
        className="-my-[5px] inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] [&_svg]:h-[14px] [&_svg]:w-[14px] pointer-coarse:-my-[15px] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px]"
      >
        <ListViewGlyph tiles={density === "tiles"} />
      </button>
      <HomeRowMenu
        at={at}
        label="List view"
        width={160}
        testId="home-view-menu"
        items={LIST_DENSITIES.map(([key, label]) => ({
          key,
          label,
          icon: density === key ? CHECK : <span className="inline-block h-[14px] w-[14px]" />,
        }))}
        onClose={() => setAt(null)}
        onPick={(key) => onChange(key as HomeDensity)}
      />
    </>
  );
}

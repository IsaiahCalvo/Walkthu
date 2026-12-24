"use client";

import { useRef, useState } from "react";
import { HomeRowMenu, menuAtButton, type RowMenuAt } from "./home-row-menu";
import { LIST_DENSITIES, type HomeDensity } from "./home-columns";
import { HomeIcon } from "./home-icons";

// Survey's menu tick: its 12px check in a 14px slot (HomeLibraryBits.jsx).
const CHECK = (
  <span className="inline-grid h-[14px] w-[14px] shrink-0 place-items-center"><HomeIcon name="check" size={12} /></span>
);

/** As wide as its longest row, "Compact list", as Survey's. */
const VIEW_MENU_WIDTH = 131;

/** The List view button's glyph: its own rows glyph for a list (never
 * Select's checklist, KAL-907 round 5 decision 7) and Survey's Tiles
 * glyph (pages). */
export function ListViewGlyph({ tiles }: { tiles: boolean }) {
  return <HomeIcon name={tiles ? "pages" : "listView"} />;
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
          setAt((open) => (open ? null : menuAtButton(button, touch.current, VIEW_MENU_WIDTH)));
        }}
        // 24px to aim at, but no taller than the heads' line, so the heads
        // stay Survey's 8px + 11px line.
        className="home-icon-btn -my-[5px] inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] [&_svg]:h-[14px] [&_svg]:w-[14px] pointer-coarse:-my-[15px] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px]"
      >
        <ListViewGlyph tiles={density === "tiles"} />
      </button>
      <HomeRowMenu
        at={at}
        label="List view"
        width={VIEW_MENU_WIDTH}
        testId="home-view-menu"
        items={LIST_DENSITIES.map(([key, label]) => ({
          key,
          label,
          icon: density === key ? CHECK : <span className="inline-block h-[14px] w-[14px] shrink-0" />,
          checked: density === key,
        }))}
        onClose={() => setAt(null)}
        onPick={(key) => onChange(key as HomeDensity)}
      />
    </>
  );
}

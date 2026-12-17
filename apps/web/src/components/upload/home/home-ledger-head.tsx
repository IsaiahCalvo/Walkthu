"use client";

import { LEDGER_HEAD } from "./home-control-classes";
import type { HomeDensity, LedgerColumns } from "./home-columns";
import { HOME_SORTS, type HomeSort } from "./home-sort";
import { ListViewButton } from "./home-view-button";
import { SelectAllBox } from "./select-mode-bar";

const HEAD_LABEL: Record<LedgerColumns["keys"][number], string> = {
  project: "Project",
  opened: "Last opened",
  created: "Created",
  edited: "Last edited",
  size: "Size",
  labels: "Labels",
};

/**
 * The list's column heads, Survey's (DocumentsLedger): sticky at the top of
 * the list, 11px words; a click sorts by that column and the active one is
 * brighter with its arrow. Labels doesn't sort. In Tiles the same row names
 * the sorts. The last cell holds the view switcher (Tiles, Compact, Medium,
 * Large list).
 */
export function LedgerHead({
  density,
  columns,
  sort,
  onSort,
  onDensity,
  selectAll = null,
}: {
  density: HomeDensity;
  /** The shown columns and their grid, as the rows use them. */
  columns: LedgerColumns;
  sort: HomeSort;
  onSort: (key: HomeSort["key"]) => void;
  onDensity: (density: HomeDensity) => void;
  /** Select mode: the first column's box picks every shown row, or none. */
  selectAll?: { count: number; total: number; onToggleAll: () => void } | null;
}) {
  const label = (key: HomeSort["key"], text: string, className = "pr-2") => {
    const active = sort.key === key;
    return (
      <button
        key={key}
        type="button"
        data-plain-states=""
        data-ledger-sort={key}
        data-home-col={key}
        aria-label={`Sort by ${text}`}
        aria-pressed={active}
        onClick={() => onSort(key)}
        className={`flex min-w-0 cursor-pointer select-none items-center overflow-hidden whitespace-nowrap text-left ${className}`}
        style={{ color: active ? "var(--ink)" : "inherit" }}
      >
        <span data-ledger-label="" className="truncate">{text}</span>
        {active ? <span aria-hidden="true">{sort.dir === "asc" ? " ↑" : " ↓"}</span> : null}
      </button>
    );
  };
  // Survey's head is 32.4px (round 5 S6): the 24px List view button pulls
  // 5px into the padding above and below, so the 11px labels set its height.
  const viewCell = (
    <span className="-my-[5px] flex items-center justify-center" data-ledger-head="view">
      <ListViewButton density={density} onChange={onDensity} />
    </span>
  );
  if (density === "tiles") {
    return (
      <div
        role="presentation"
        data-testid="home-ledger-head"
        className={`${LEDGER_HEAD} grid items-center phone:hidden`}
        style={{ gridTemplateColumns: "minmax(0, 1fr) 36px" }}
      >
        <span className="flex min-w-0 items-center gap-4 overflow-hidden px-[14px]">
          <span className="shrink-0">Sort by</span>
          {HOME_SORTS.filter(([key]) => key !== "project" && key !== "pages").map(([key, text]) => label(key, text, "shrink-0"))}
        </span>
        {viewCell}
      </div>
    );
  }
  return (
    <div
      role="presentation"
      data-testid="home-ledger-head"
      className={`${LEDGER_HEAD} grid items-center phone:hidden`}
      style={{ gridTemplateColumns: columns.template }}
    >
      <span className="flex items-center justify-center" data-ledger-head="select">
        {selectAll ? <span className="-my-2 flex"><SelectAllBox {...selectAll} /></span> : null}
      </span>
      <span data-ledger-head="picture" />
      {label("name", "File", "px-[14px]")}
      {columns.keys.map((key) => key === "labels"
        ? <span key={key} data-home-col="labels" className="truncate pr-2">{HEAD_LABEL[key]}</span>
        : label(key, HEAD_LABEL[key]))}
      {viewCell}
    </div>
  );
}

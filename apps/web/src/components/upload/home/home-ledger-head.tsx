"use client";

import { LEDGER_HEAD, ledgerGridClass } from "./home-control-classes";
import type { HomeSort } from "./home-sort";
import { SelectAllBox } from "./select-mode-bar";

const SORT_LABELS: Array<[HomeSort["key"], string, string]> = [
  ["name", "File", "px-[14px]"],
  ["project", "Project", "home-col-project pr-3"],
  ["edited", "Last edited", "home-col-edited"],
  ["size", "Size", "home-col-size"],
];

/**
 * The list's column heads, Survey's (DocumentsLedger): sticky at the top of
 * the list, 11px words; a click sorts by that column and the active one is
 * brighter with its arrow. In the grid the same row names the sorts. The
 * last cell holds the switch between the list and the grid.
 */
export function LedgerHead({
  layout,
  preview,
  sort,
  onSort,
  onLayout,
  selectAll = null,
}: {
  /** Select mode: the first column's box picks every shown row, or none. */
  selectAll?: { count: number; total: number; onToggleAll: () => void } | null;
  layout: "list" | "grid";
  preview: boolean;
  sort: HomeSort;
  onSort: (key: HomeSort["key"]) => void;
  onLayout: (layout: "list" | "grid") => void;
}) {
  const label = (key: HomeSort["key"], text: string, className: string) => {
    const active = sort.key === key;
    return (
      <button
        key={key}
        type="button"
        data-plain-states=""
        data-ledger-sort={key}
        aria-label={`Sort by ${text}`}
        aria-pressed={active}
        onClick={() => onSort(key)}
        className={`flex min-w-0 cursor-pointer select-none items-center whitespace-nowrap text-left ${className}`}
        style={{ color: active ? "var(--ink)" : "inherit" }}
      >
        <span data-ledger-label="">{text}</span>
        {active ? <span aria-hidden="true">{sort.dir === "asc" ? "\u00a0↑" : "\u00a0↓"}</span> : null}
      </button>
    );
  };
  const toggle = (
    <span className="flex items-center justify-center">
      <button
        type="button"
        data-plain-states=""
        aria-label={layout === "grid" ? "List view" : "Grid view"}
        onClick={() => onLayout(layout === "grid" ? "list" : "grid")}
        // 24px to aim at, but it takes no more height than the labels' line,
        // so the heads stay Survey's 8px + 11px line.
        className="-my-[5px] inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] pointer-coarse:-my-[15px] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px]"
      >
        {layout === "grid" ? (
          <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
            <line x1="2.5" y1="4" x2="13.5" y2="4" />
            <line x1="2.5" y1="8" x2="13.5" y2="8" />
            <line x1="2.5" y1="12" x2="13.5" y2="12" />
          </svg>
        ) : (
          <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4">
            <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="0.8" />
            <rect x="9" y="2.5" width="4.5" height="4.5" rx="0.8" />
            <rect x="2.5" y="9" width="4.5" height="4.5" rx="0.8" />
            <rect x="9" y="9" width="4.5" height="4.5" rx="0.8" />
          </svg>
        )}
      </button>
    </span>
  );
  return (
    <div
      role="presentation"
      data-testid="home-ledger-head"
      className={`${LEDGER_HEAD} ${ledgerGridClass(preview)} max-sm:hidden`}
    >
      {layout === "grid" ? (
        <>
          <span className="flex min-w-0 items-center gap-4 overflow-hidden px-[14px]" style={{ gridColumn: "1 / -2" }}>
            <span>Sort by</span>
            {SORT_LABELS.filter(([key]) => key !== "project").map(([key, text]) => label(key, text, ""))}
          </span>
          {toggle}
        </>
      ) : (
        <>
          <span className="flex items-center justify-center">
            {selectAll ? <span className="-my-[7px] flex"><SelectAllBox {...selectAll} /></span> : null}
          </span>
          <span />
          {SORT_LABELS.map(([key, text, className]) => label(key, text, className))}
          {toggle}
        </>
      )}
    </div>
  );
}


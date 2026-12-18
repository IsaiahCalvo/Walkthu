"use client";

import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import { useEffect, useMemo, useState } from "react";
import type { SheetEntry } from "./floor-rail-model";
import { RailIcon } from "./floor-rail-icons";
import {
  buildMarkupRows,
  filterMarkupRows,
  groupMarkupRows,
  markupRowsToCsv,
  markupTotals,
  type MarkupKind,
  type MarkupRow,
} from "./markups/markups-model";
import { requestAllMarkups, useMarkupsSnapshot } from "./markups/markups-store";
import { PanelRowsSkeleton } from "@/components/skeleton/skeleton";
import { setMarksHidden } from "./marks-hidden";

/**
 * Every mark in the walkthrough in one list, after Survey's Markups panel:
 * search, narrow by kind, see measurement totals, click a row to go to the
 * mark and pick it, save the list as CSV. Follows edits as they happen.
 */
export function MarkupsPanel({
  walkthroughId,
  entries,
  isActive,
  onOpenMarkup,
}: {
  walkthroughId: string;
  entries: SheetEntry[];
  isActive: boolean;
  onOpenMarkup: (row: MarkupRow) => void;
}) {
  const snapshot = useMarkupsSnapshot(walkthroughId);
  const [query, setQuery] = useState("");
  const [kinds, setKinds] = useState<ReadonlySet<MarkupKind>>(() => new Set());
  const [closed, setClosed] = useState<ReadonlySet<MarkupKind>>(() => new Set());

  useEffect(() => {
    if (isActive) requestAllMarkups(walkthroughId);
  }, [isActive, walkthroughId]);

  const sheetNumbers = useMemo(
    () => new Map(entries.map((entry) => [entry.key, entry.sheetNumber])),
    [entries],
  );
  // Only build while the panel is in view: a big set has thousands of marks.
  const rows = useMemo(
    () =>
      isActive
        ? buildMarkupRows(snapshot.annotationsByPage, {
            sheetNumbers,
            pageSizes: snapshot.pageSizes,
          })
        : [],
    [isActive, sheetNumbers, snapshot.annotationsByPage, snapshot.pageSizes],
  );
  const kindCounts = useMemo(
    () => groupMarkupRows(rows).map((group) => ({ kind: group.kind, label: group.label, count: group.rows.length })),
    [rows],
  );
  const shown = useMemo(() => filterMarkupRows(rows, { query, kinds }), [rows, query, kinds]);
  const groups = useMemo(() => groupMarkupRows(shown), [shown]);
  const totals = useMemo(() => markupTotals(shown), [shown]);
  const filtered = query.trim().length > 0 || kinds.size > 0;

  const toggle = (set: ReadonlySet<MarkupKind>, kind: MarkupKind) => {
    const next = new Set(set);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    return next;
  };

  const downloadCsv = () => {
    if (shown.length === 0) return;
    const blob = new Blob([markupRowsToCsv(shown)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "annotations.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const loading = snapshot.status === "loading" || snapshot.status === "idle";

  return (
    <div data-testid="markups-panel" className="flex h-full min-h-0 flex-col bg-[var(--bg-chrome)]">
      <div className="flex flex-col gap-2 border-b border-[var(--border-1)] p-3">
        <div className="flex items-center gap-2">
          <div className="relative flex min-w-0 flex-1 items-center">
            <span className="pointer-events-none absolute left-[10px] text-[var(--text-muted)]">
              <RailIcon name="search" size={14} />
            </span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search annotations"
              aria-label="Search annotations"
              className={`w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] py-2 pl-8 pr-2 text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] ${FIELD_FOCUS}`}
            />
          </div>
          <button
            type="button"
            aria-label="Save this list as CSV"
            title="Save this list as CSV"
            disabled={shown.length === 0}
            onClick={downloadCsv}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RailIcon name="download" size={16} />
          </button>
        </div>

        {kindCounts.length > 1 ? (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Show kinds">
            {kindCounts.map((kind) => {
              const on = kinds.has(kind.kind);
              return (
                <button
                  key={kind.kind}
                  type="button"
                  aria-pressed={on}
                  data-markup-kind-chip={kind.kind}
                  onClick={() => setKinds((current) => toggle(current, kind.kind))}
                  className={`rounded-full border px-2 py-[2px] text-[11px] ${
                    on
                      ? "border-[var(--border-2)] bg-[var(--bg-elev-3)] text-[var(--text-primary)]"
                      : "border-[var(--border-1)] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
                  }`}
                >
                  {kind.label} <span className="text-[var(--text-muted)]">{kind.count}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Nothing drawn yet: Survey's centred line, 32px down, like
            Bookmarks, Search and Comments (Survey MarkupsPanel.css is-empty, #685). */}
        <div
          className={
            rows.length === 0 && !loading
              ? "flex items-center justify-center px-5 py-8 text-center text-[13px] leading-[1.4] text-[var(--text-muted)]"
              : "flex items-center justify-between text-[12px] text-[var(--text-muted)]"
          }
          data-empty={rows.length === 0 && !loading ? "" : undefined}
          aria-live="polite"
        >
          <span data-testid="markups-summary">
            {rows.length === 0
              ? loading
                ? ""
                : snapshot.status === "error"
                  ? "Couldn’t load every page’s annotations."
                  : "No annotations yet. Marks you draw show up here."
              : filtered
                ? `${shown.length} of ${rows.length} annotations`
                : `${rows.length} ${rows.length === 1 ? "annotation" : "annotations"}`}
          </span>
          {filtered ? (
            <button
              type="button"
              className="text-[var(--accent)]"
              onClick={() => {
                setQuery("");
                setKinds(new Set());
              }}
            >
              Clear
            </button>
          ) : null}
        </div>

        {totals.length > 0 ? (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px]" data-testid="markups-totals" aria-label="Measurement totals">
            {totals.map((total) => (
              <span key={`${total.kind}|${total.unit}`} data-markups-total={total.kind}>
                <span className="text-[var(--text-muted)]">{total.name} </span>
                <span className="font-medium text-[var(--text-primary)]">
                  {total.quantity.toLocaleString()} {total.unit}
                </span>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-2" role="list">
        {rows.length === 0 && loading ? (
          // Survey's still panel rows while the first annotations are read (KAL-850).
          <div role="listitem" className="px-1">
            <PanelRowsSkeleton label="Loading annotations…" />
          </div>
        ) : null}
        {groups.map((group) => {
          const open = !closed.has(group.kind);
          return (
            <div key={group.kind} role="listitem" className="mb-1">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setClosed((current) => toggle(current, group.kind))}
                className="flex w-full items-center gap-1 rounded px-1 py-1 text-left text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
              >
                <RailIcon name={open ? "chevronDown" : "chevronRight"} size={14} />
                <span className="flex-1">{group.label}</span>
                <span className="text-[11px] font-normal text-[var(--text-muted)]">{group.rows.length}</span>
              </button>
              {open ? (
                <div className="divide-y divide-[var(--border-1)]">
                  {group.rows.map((row) => {
                    const selected = snapshot.selectedIds.has(row.id);
                    const title =
                      row.measure && !row.text.includes(row.measure.text) ? (
                        <>
                          <strong className="font-semibold">{row.measure.text}</strong>
                          {row.text ? ` ${row.text}` : null}
                        </>
                      ) : (
                        row.text || row.kindLabel
                      );
                    return (
                      <button
                        key={row.id}
                        type="button"
                        data-markup-row={row.id}
                        data-selected={selected || undefined}
                        onClick={() => {
                          // Asking for a mark while all marks are hidden
                          // shows them again, as Survey does.
                          setMarksHidden(false);
                          onOpenMarkup(row);
                        }}
                        className={`flex w-full items-center gap-2 px-2 py-[6px] text-left text-[12px] ${
                          selected
                            ? "bg-[var(--bg-elev-3)] text-[var(--text-primary)]"
                            : "text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-[10px] w-[10px] shrink-0 rounded-full border border-black/20"
                          style={{ background: row.color ?? "var(--text-muted)" }}
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate">{title}</span>
                          {row.measure ? (
                            <span className="text-[11px] text-[var(--text-muted)]">{row.measure.name}</span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-[11px] text-[var(--text-muted)]">p. {row.sheetNumber}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import type { SheetEntry } from "./floor-rail-model";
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
import Icon from "@/vendor/survey-viewer/src/Icons";
import ListItemContextMenu from "@/vendor/survey-viewer/src/components/ListItemContextMenu";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip";
import ValueSelect from "@/vendor/survey-viewer/src/components/ValueSelect";
import { resolveLayerId } from "@/vendor/survey-viewer/src/utils/layers";
import { listMenuPointFrom } from "@/vendor/survey-viewer/src/utils/listContextMenu";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import "@/vendor/survey-viewer/src/sidebar/MarkupsPanel.css";
import { useLayers } from "./layers/layers-store";
import { copyText } from "./make-share-link";
import { markNotePreview } from "@/vendor/survey-viewer/src/utils/markNote";
import { setMarksHidden } from "./marks-hidden";

function PanelIcon({ name, size }: { name: string; size: number }) {
  return <Icon name={name} size={size} color="currentColor" className={undefined} style={undefined} />;
}

/** What a click on a row asks for: the mark, and what is picked after it. */
export type OpenMarkup = (row: MarkupRow, pickedIds: string[]) => void;

/**
 * Every mark in the walkthrough in one list: Survey's Annotations panel
 * (src/sidebar/MarkupsPanel.jsx) and its own stylesheet over Walkthru's marks.
 * Walkthru keeps no author on a mark, so a row names none.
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
  onOpenMarkup: OpenMarkup;
}) {
  const snapshot = useMarkupsSnapshot(walkthroughId);
  const [query, setQuery] = useState("");
  const [kinds, setKinds] = useState<ReadonlySet<MarkupKind>>(() => new Set());
  const [layer, setLayer] = useState("");
  const [measuresOnly, setMeasuresOnly] = useState(false);
  const [rowMenu, setRowMenu] = useState<{ row: MarkupRow; x: number; y: number } | null>(null);
  const tip = useTooltip();
  const { layers: layerState } = useLayers(walkthroughId, isActive);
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
            layerOf: (stroke) => {
              const id = resolveLayerId(stroke, layerState);
              return { id, name: layerState.layers.find((item) => item.id === id)?.name ?? "Layer" };
            },
          })
        : [],
    [isActive, layerState, sheetNumbers, snapshot.annotationsByPage, snapshot.pageSizes],
  );
  const kindCounts = useMemo(
    () => groupMarkupRows(rows).map((group) => ({ kind: group.kind, label: group.label, count: group.rows.length })),
    [rows],
  );
  // Only offered when the marks sit on more than one.
  const layers = useMemo(() => [...new Map(rows.map((row) => [row.layerId, row.layerName]))], [rows]);
  const manyLayers = layers.length > 1;
  const hasMeasures = useMemo(() => rows.some((row) => row.measure), [rows]);
  const shown = useMemo(
    () => filterMarkupRows(rows, { query, kinds, layer, measuresOnly }),
    [rows, query, kinds, layer, measuresOnly],
  );
  const groups = useMemo(() => groupMarkupRows(shown), [shown]);
  const totals = useMemo(() => markupTotals(shown), [shown]);
  const filtered = Boolean(query || kinds.size > 0 || layer || measuresOnly);

  const toggle = (set: ReadonlySet<MarkupKind>, kind: MarkupKind) => {
    const next = new Set(set);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    return next;
  };

  const downloadCsv = () => {
    if (shown.length === 0) return;
    showToast(`${shown.length} ${shown.length === 1 ? "annotation" : "annotations"} saved as CSV`, "success");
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

  const empty = rows.length === 0 && !loading;

  const open = (row: MarkupRow, keys?: { add: boolean; toggle: boolean }) => {
    // Asking for a mark while all marks are hidden shows them again.
    setMarksHidden(false);
    if (!keys?.add) return onOpenMarkup(row, [row.id]);
    // Shift adds the row's mark to the pick; Ctrl / Cmd adds or takes it out.
    const onPage = new Set(rows.filter((item) => item.pageKey === row.pageKey).map((item) => item.id));
    const picked = new Set([...snapshot.selectedIds].filter((id) => onPage.has(id)));
    if (keys.toggle && picked.has(row.id)) picked.delete(row.id);
    else picked.add(row.id);
    onOpenMarkup(row, [...picked]);
  };

  return (
    <div className="markups-panel" data-testid="markups-panel">
      {rows.length > 0 ? (
        <div className="markups-panel__head">
          <div className="markups-panel__search">
            <PanelIcon name="search" size={14} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search annotations"
              aria-label="Search annotations"
            />
          </div>
          <button
            type="button"
            className="markups-panel__icon-btn"
            aria-label="Save this list as CSV"
            disabled={shown.length === 0}
            onClick={downloadCsv}
            {...tip("Save this list as CSV", "below")}
          >
            <PanelIcon name="download" size={16} />
          </button>
        </div>
      ) : null}

      {kindCounts.length > 1 ? (
        <div className="markups-panel__chips" role="group" aria-label="Show kinds">
          {kindCounts.map((kind) => (
            <button
              key={kind.kind}
              type="button"
              className={`markups-panel__chip${kinds.has(kind.kind) ? " is-on" : ""}`}
              aria-pressed={kinds.has(kind.kind)}
              data-markup-kind-chip={kind.kind}
              onClick={() => setKinds((current) => toggle(current, kind.kind))}
            >
              {kind.label} <span className="markups-panel__count">{kind.count}</span>
            </button>
          ))}
        </div>
      ) : null}

      {manyLayers || hasMeasures ? (
        <div className="markups-panel__author" data-markups-more-filters="true">
          {manyLayers ? (
            <>
              <span aria-hidden="true">Layer</span>
              <ValueSelect
                label="Layer"
                menuClassName={undefined}
                value={layer}
                options={[
                  { value: "", label: "All layers" },
                  ...layers.map(([value, label]) => ({ value, label })),
                ]}
                onChange={setLayer}
              />
            </>
          ) : null}
          {hasMeasures ? (
            <button
              type="button"
              className={`markups-panel__chip${measuresOnly ? " is-on" : ""}`}
              aria-pressed={measuresOnly}
              data-markups-measures-only="true"
              onClick={() => setMeasuresOnly((on) => !on)}
            >
              Measurements only
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={`markups-panel__summary${empty ? " is-empty" : ""}`} aria-live="polite">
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
        {filtered && rows.length > 0 ? (
          <button
            type="button"
            className="markups-panel__clear"
            onClick={() => {
              setQuery("");
              setKinds(new Set());
              setLayer("");
              setMeasuresOnly(false);
            }}
          >
            Clear
          </button>
        ) : null}
      </div>

      {totals.length > 0 ? (
        <div className="markups-panel__totals" data-testid="markups-totals" aria-label="Measurement totals">
          {totals.map((total) => (
            <span key={`${total.kind}|${total.unit}`} className="markups-panel__total" data-markups-total={total.kind}>
              <span className="markups-panel__total-name">{total.name}</span>
              <span className="markups-panel__total-value">
                {total.quantity.toLocaleString()} {total.unit}
              </span>
            </span>
          ))}
        </div>
      ) : null}

      <div className="markups-panel__list app-scrollbar" role="list">
        {rows.length === 0 && loading ? (
          // Survey's still panel rows while the first annotations are read (KAL-850).
          <div role="listitem" className="px-1">
            <PanelRowsSkeleton label="Loading annotations…" />
          </div>
        ) : null}
        {groups.map((group) => {
          const isOpen = !closed.has(group.kind);
          return (
            <div key={group.kind} className="markups-panel__group" role="listitem">
              <button
                type="button"
                className="markups-panel__group-head"
                aria-expanded={isOpen}
                onClick={() => setClosed((current) => toggle(current, group.kind))}
              >
                <PanelIcon name={isOpen ? "chevronDown" : "chevronRight"} size={14} />
                <span>{group.label}</span>
                <span className="markups-panel__count">{group.rows.length}</span>
              </button>
              {isOpen
                ? group.rows.map((row) => {
                    const meta = [row.text ? row.subject : null, row.measure?.name, manyLayers ? row.layerName : null].filter(Boolean).join(" · ");
                    return (
                      <button
                        key={row.id}
                        type="button"
                        className="markups-panel__row"
                        data-markup-row={row.id}
                        onClick={(event) => {
                          const toggles = event.metaKey || event.ctrlKey;
                          open(row, { add: toggles || event.shiftKey, toggle: toggles });
                        }}
                        onContextMenu={(event) => {
                          const point = listMenuPointFrom(event);
                          if (point) setRowMenu({ row, ...point });
                        }}
                      >
                        <span
                          className="markups-panel__dot"
                          style={{ background: row.color || "var(--text-3)" }}
                          aria-hidden="true"
                        />
                        <span className="markups-panel__main">
                          <span className="markups-panel__title">
                            {row.measure && !row.text.includes(row.measure.text) ? (
                              <>
                                <strong>{row.measure.text}</strong> {row.text}
                              </>
                            ) : (
                              row.text || row.subject || row.kindLabel
                            )}
                          </span>
                          {meta ? <span className="markups-panel__meta">{meta}</span> : null}
                          {row.note ? (
                            <span className="markups-panel__note" data-markup-note="">{markNotePreview(row.note)}</span>
                          ) : null}
                        </span>
                        <span className="markups-panel__page">p. {row.sheetNumber}</span>
                      </button>
                    );
                  })
                : null}
            </div>
          );
        })}
      </div>
      {rowMenu ? (
        <ListItemContextMenu
          point={rowMenu}
          onClose={() => setRowMenu(null)}
          items={[
            { label: "Go to mark", icon: "arrowRight", onClick: () => open(rowMenu.row) },
            (rowMenu.row.text || rowMenu.row.measure?.text) && {
              label: "Copy text",
              icon: "copy",
              onClick: () => {
                const { text, measure } = rowMenu.row;
                const value =
                  measure && !text.includes(measure.text) ? [measure.text, text].filter(Boolean).join(" ") : text;
                void copyText(value).then((ok) => {
                  if (ok) showToast("Copied", "success");
                });
              },
            },
          ]}
        />
      ) : null}
    </div>
  );
}

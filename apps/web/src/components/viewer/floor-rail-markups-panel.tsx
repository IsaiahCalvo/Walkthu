"use client";

import { saveBlob } from "./export-download";
import { ClearSearch } from "@/components/clear-search";
import { useMadeRows, useRowSteps } from "@/components/upload/home/rows-in-steps";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { SheetEntry } from "./floor-rail-model";
import { OWN_AUTHOR } from "@/lib/walkthrough-read-model/types";
import { useAuthorNames } from "./comments/comments-store";
import { authorLabel } from "./properties-panel/properties-panel-model";
import {
  MARKUP_GROUPINGS,
  buildMarkupRows,
  filterMarkupRows,
  groupMarkupRows,
  markupIcon,
  markupRowsToCsv,
  markupTotals,
  type MarkupGrouping,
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
import { useListGlide } from "@/vendor/survey-viewer/src/utils/listGlide.js";
import { listMenuPointFrom } from "@/vendor/survey-viewer/src/utils/listContextMenu";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import "@/vendor/survey-viewer/src/sidebar/MarkupsPanel.css";
import "./survey-panels.css";
import { useLayers } from "./layers/layers-store";
import { copyText } from "./make-share-link";
import { swatchRingColour } from "@/vendor/survey-viewer/src/utils/quickStylePresets";
import "@/vendor/survey-viewer/src/styles/swatches.css";
import { markNotePreview } from "@/vendor/survey-viewer/src/utils/markNote";
import { setMarksHidden } from "./marks-hidden";
import { TryAgainButton } from "@/components/try-again-button";
import { savedMarkId } from "./stroke-layer/stroke-layer-model";

function PanelIcon({ name, size }: { name: string; size: number }) {
  return <Icon name={name} size={size} color="currentColor" className={undefined} style={undefined} />;
}

/** Past this many rows the list changes at once: finding every row's place
 * would make the browser lay out the blocks it is passing over. */
const GLIDE_ROWS = 300;

/** Rows in blocks, so the browser passes over a block out of sight in one look, not row by row. */
const BLOCK = 50;
function inBlocks<T>(rows: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(rows.length / BLOCK) }, (_, index) => rows.slice(index * BLOCK, (index + 1) * BLOCK));
}

/** Each choice says what it does, as Survey's: the menu has no label beside it. */
const GROUP_BY_OPTIONS = MARKUP_GROUPINGS.map((grouping) => ({
  value: grouping.value,
  label: `Group by ${grouping.label.toLowerCase()}`,
}));

type OpenRow = (row: MarkupRow, keys?: { add: boolean; toggle: boolean }) => void;
type RowMenu = { row: MarkupRow; x: number; y: number };

/** The list is read anew with each change, so a row is told by what it says. */
function sameRow(a: MarkupRow, b: MarkupRow): boolean {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof MarkupRow>;
  for (const key of keys) {
    if (a[key] !== b[key] && JSON.stringify(a[key]) !== JSON.stringify(b[key])) return false;
  }
  return true;
}

const MarkupRowButton = memo(
  function MarkupRowButton({
    row,
    author,
    showLayer,
    showPage,
    openRow,
    onMenu,
  }: {
    row: MarkupRow;
    author: string;
    showLayer: boolean;
    showPage: boolean;
    openRow: RefObject<OpenRow>;
    onMenu: (menu: RowMenu) => void;
  }) {
    const meta = [row.text ? row.subject : null, row.measure?.name, author, showLayer ? row.layerName : null]
      .filter(Boolean)
      .join(" · ");
    return (
      <button
        type="button"
        className="markups-panel__row"
        data-markup-row={row.id}
        data-glide={savedMarkId(row.id)}
        data-held-menu=""
        onClick={(event) => {
          const toggles = event.metaKey || event.ctrlKey;
          openRow.current(row, { add: toggles || event.shiftKey, toggle: toggles });
        }}
        onContextMenu={(event) => {
          const point = listMenuPointFrom(event);
          if (point) onMenu({ row, ...point });
        }}
      >
        <span
          className="markups-panel__glyph"
          style={{ color: row.color ? swatchRingColour(row.color) : "var(--text-3)" }}
          aria-hidden="true"
        >
          <PanelIcon name={markupIcon(row.kind)} size={16} />
        </span>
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
          <span className="markups-panel__meta">{meta}</span>
          {row.note ? (
            <span className="markups-panel__note" data-markup-note="">{markNotePreview(row.note)}</span>
          ) : null}
        </span>
        {showPage ? <span className="markups-panel__page">p. {row.sheetNumber}</span> : null}
      </button>
    );
  },
  (a, b) =>
    a.author === b.author && a.showLayer === b.showLayer && a.showPage === b.showPage && sameRow(a.row, b.row),
);

/** The groups, their rows drawn a step at a time: 5,000 held the app for half a second. */
function MarkupGroups({
  groups,
  closed,
  onToggle,
  drawRow,
}: {
  groups: { key: string; label: string; rows: MarkupRow[] }[];
  closed: ReadonlySet<string>;
  onToggle: (key: string) => void;
  drawRow: (row: MarkupRow) => ReactNode;
}) {
  const rowsOpen = groups.reduce((sum, group) => sum + (closed.has(group.key) ? 0 : group.rows.length), 0);
  const made = useMadeRows(drawRow);
  let room = useRowSteps(rowsOpen);
  return groups.map((group) => {
    const isOpen = !closed.has(group.key);
    const drawn = isOpen ? group.rows.slice(0, room) : [];
    room -= drawn.length;
    const toCome = isOpen ? group.rows.length - drawn.length : 0;
    return (
      <div key={group.key} className="markups-panel__group" role="listitem">
        <button
          type="button"
          className="markups-panel__group-head"
          data-glide={`head ${group.key}`}
          aria-expanded={isOpen}
          onClick={() => onToggle(group.key)}
        >
          <PanelIcon name={isOpen ? "chevronDown" : "chevronRight"} size={14} />
          <span>{group.label}</span>
          <span className="markups-panel__count">{group.rows.length.toLocaleString()}</span>
        </button>
        {inBlocks(drawn).map((block, index) => (
          <div key={index} className="markups-panel__block" style={{ containIntrinsicHeight: `auto calc(${block.length} * var(--markups-row-h))` }}>
            {block.map(made)}
          </div>
        ))}
        {toCome > 0 ? <div aria-hidden="true" style={{ height: `calc(${toCome} * var(--markups-row-h))` }} /> : null}
      </div>
    );
  });
}

/** What a click on a row asks for: the mark, and what is picked after it. */
export type OpenMarkup = (row: MarkupRow, pickedIds: string[]) => void;

/** How the list is grouped, kept on this device. */
const GROUP_BY_KEY = "walkthru:markups-group-by";
function savedGrouping(): MarkupGrouping {
  try {
    const saved = window.localStorage.getItem(GROUP_BY_KEY);
    return MARKUP_GROUPINGS.find(({ value }) => value === saved)?.value ?? "kind";
  } catch {
    return "kind";
  }
}

function toggled<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}

/**
 * Every mark in the walkthrough in one list: Survey's Annotations panel
 * (src/sidebar/MarkupsPanel.jsx) and its own stylesheet over Walkthru's marks.
 */
export function MarkupsPanel({
  walkthroughId,
  entries,
  isActive,
  onOpenMarkup,
  onCount,
}: {
  walkthroughId: string;
  entries: SheetEntry[];
  isActive: boolean;
  onOpenMarkup: OpenMarkup;
  /** How many marks there are, for the phone's Marks | Comments. */
  onCount?: (count: number) => void;
}) {
  const snapshot = useMarkupsSnapshot(walkthroughId);
  const [query, setQuery] = useState("");
  const [kinds, setKinds] = useState<ReadonlySet<MarkupKind>>(() => new Set());
  const [groupBy, setGroupBy] = useState(savedGrouping);
  // Null is everyone; "" is the marks that name no one.
  const [author, setAuthor] = useState<string | null>(null);
  const [layer, setLayer] = useState("");
  const [rowMenu, setRowMenu] = useState<RowMenu | null>(null);
  const tip = useTooltip();
  const { layers: layerState } = useLayers(walkthroughId, isActive);
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    if (isActive) requestAllMarkups(walkthroughId);
  }, [isActive, walkthroughId]);

  const sheetNumbers = useMemo(
    () => new Map(entries.map((entry) => [entry.key, entry.sheetNumber])),
    [entries],
  );
  // Only build while the panel is in view: a big set has thousands of marks.
  const built = useMemo(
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
  // The people on the walkthrough, asked for only when a mark is under an account's name.
  const named = built.map((row) => row.authorId).filter((id) => id && id !== OWN_AUTHOR);
  const { people, userId } = useAuthorNames(walkthroughId, isActive && named.length > 0, named);
  // A mark drawn in this visit and one read back are both the person here's.
  const rows = useMemo(
    () => (userId ? built.map((row) => (row.authorId === userId ? { ...row, authorId: OWN_AUTHOR } : row)) : built),
    [built, userId],
  );
  useEffect(() => {
    if (isActive) onCount?.(rows.length);
  }, [isActive, onCount, rows.length]);
  const labelFor = useMemo(() => (id: string) => authorLabel(id, userId, people), [people, userId]);
  const kindCounts = useMemo(
    () => groupMarkupRows(rows).map(({ label, rows: list }) => ({ kind: list[0]!.kind, label, count: list.length })),
    [rows],
  );
  const authors = useMemo(
    () =>
      [...new Set(rows.map((row) => row.authorId))]
        .map((value) => ({ value: `by:${value}`, label: labelFor(value) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [labelFor, rows],
  );
  // A view link names nobody: "Unknown" under every row tells nothing.
  const nobodyNamed = rows.every((row) => !row.authorId);
  // Only offered when the marks sit on more than one.
  const layers = useMemo(() => [...new Map(rows.map((row) => [row.layerId, row.layerName]))], [rows]);
  const manyLayers = layers.length > 1;
  const shown = useMemo(
    () => filterMarkupRows(rows, { query, kinds, author, layer, labelFor }),
    [rows, query, kinds, author, layer, labelFor],
  );
  const groups = useMemo(() => groupMarkupRows(shown, { by: groupBy, labelFor }), [shown, groupBy, labelFor]);
  const totals = useMemo(() => markupTotals(shown), [shown]);
  const panelRef = useRef<HTMLDivElement>(null);
  useListGlide(
    panelRef,
    rows.length > GLIDE_ROWS ? "many" : groups,
    `${isActive} ${query} ${[...kinds]} ${author} ${layer} ${groupBy}`,
  );
  const filtered = Boolean(query || kinds.size > 0 || author !== null || layer);

  const pickGrouping = (value: MarkupGrouping) => {
    setGroupBy(value);
    try {
      window.localStorage.setItem(GROUP_BY_KEY, value);
    } catch {
      // Kept for this visit only.
    }
  };

  const downloadCsv = () => {
    if (shown.length === 0) return;
    showToast(`${shown.length} ${shown.length === 1 ? "annotation" : "annotations"} saved as CSV`, "success");
    // A file that is passed on names people, never "You".
    const csvAuthor = (id: string) => {
      const account = id === OWN_AUTHOR ? userId : id;
      return people.some((person) => person.id === account) ? authorLabel(account, null, people) : labelFor(id);
    };
    // The byte-order mark makes Excel read the names and notes as UTF-8.
    saveBlob(new Blob([`\uFEFF${markupRowsToCsv(shown, csvAuthor)}`], { type: "text/csv;charset=utf-8" }), "annotations.csv");
  };

  const loading = snapshot.status === "loading" || snapshot.status === "idle";

  const empty = rows.length === 0 && !loading;
  const tryAgain = (
    <TryAgainButton className="markups-panel__clear" onAgain={() => requestAllMarkups(walkthroughId)} />
  );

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

  // The rows keep one handler, so a new mark draws its own row only.
  const openRow = useRef<OpenRow>(open);
  useEffect(() => {
    openRow.current = open;
  });
  const showPage = groupBy !== "page";
  const drawRow = useCallback(
    (row: MarkupRow) => (
      <MarkupRowButton
        key={row.id}
        row={row}
        author={nobodyNamed ? "" : labelFor(row.authorId)}
        showLayer={manyLayers}
        showPage={showPage}
        openRow={openRow}
        onMenu={setRowMenu}
      />
    ),
    [labelFor, manyLayers, nobodyNamed, showPage],
  );

  return (
    <div ref={panelRef} className="markups-panel" data-testid="markups-panel">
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
            {query ? (
              <button
                type="button"
                className="markups-panel__search-clear"
                aria-label="Clear search"
                onClick={(event) => {
                  setQuery("");
                  event.currentTarget.parentElement?.querySelector("input")?.focus();
                }}
                {...tip("Clear search", "below")}
              >
                <PanelIcon name="close" size={14} />
              </button>
            ) : null}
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

      {rows.length > 0 ? (
        <div className="markups-panel__menus" data-glide="menus">
          <div data-markups-group-by="">
            <ValueSelect label="Group by" look="field" size="sm" menuClassName="value-select__menu--field" value={groupBy} options={GROUP_BY_OPTIONS} onChange={pickGrouping} />
          </div>
          {authors.length > 1 ? (
            <div>
              <ValueSelect
                label="Made by"
                look="field"
                size="sm"
                menuClassName="value-select__menu--field"
                value={author === null ? "" : `by:${author}`}
                options={[{ value: "", label: "Everyone" }, ...authors]}
                onChange={(value: string) => setAuthor(value ? value.slice(3) : null)}
              />
            </div>
          ) : null}
          {manyLayers ? (
            <div data-markups-more-filters="true">
              <ValueSelect
                label="Layer"
                look="field"
                size="sm"
                menuClassName="value-select__menu--field"
                value={layer}
                options={[
                  { value: "", label: "All layers" },
                  ...layers.map(([value, label]) => ({ value, label })),
                ]}
                onChange={setLayer}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {kindCounts.length > 1 ? (
        <div
          className="markups-panel__chips"
          data-glide="chips"
          role="group"
          aria-label="Show kinds"
          // The kinds stand on one line; a mouse wheel over them moves them sideways.
          onWheel={(event) => {
            if (!event.deltaX && event.deltaY) event.currentTarget.scrollLeft += event.deltaY;
          }}
        >
          {kindCounts.map((kind) => (
            <button
              key={kind.kind}
              type="button"
              className={`markups-panel__chip${kinds.has(kind.kind) ? " is-on" : ""}`}
              aria-pressed={kinds.has(kind.kind)}
              data-markup-kind-chip={kind.kind}
              onClick={() => setKinds((current) => toggled(current, kind.kind))}
            >
              {kind.label} <span className="markups-panel__count">{kind.count.toLocaleString()}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div className={`markups-panel__summary${empty ? " is-empty" : ""}`} aria-live="polite" data-glide="summary">
        <span data-testid="markups-summary">
          {rows.length === 0
            ? loading
              ? ""
              : snapshot.status === "error"
                ? "Couldn’t load every page’s annotations."
                : "No annotations yet. Marks you draw show up here."
            : filtered
              ? `${shown.length.toLocaleString()} of ${rows.length.toLocaleString()} annotations`
              : `${rows.length.toLocaleString()} ${rows.length === 1 ? "annotation" : "annotations"}`}
        </span>
        {snapshot.status === "error" && empty ? tryAgain : null}
        {filtered && rows.length > 0 ? (
          <button
            type="button"
            className="markups-panel__clear"
            onClick={() => {
              setQuery("");
              setKinds(new Set());
              setAuthor(null);
              setLayer("");
            }}
          >
            Clear
          </button>
        ) : null}
      </div>

      {/* A list that is short of some pages never passes for the whole list. */}
      {snapshot.status === "error" && !empty ? (
        <div className="markups-panel__summary" role="alert">
          <span>Couldn’t load every page’s annotations.</span>
          {tryAgain}
        </div>
      ) : null}

      {totals.length > 0 ? (
        <div className="markups-panel__totals" data-glide="totals" data-testid="markups-totals" aria-label="Measurement totals">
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
        {rows.length > 0 && shown.length === 0 ? (
          <div role="listitem" className="px-2 py-3 text-[12px] text-[var(--text-2)]">
            <ClearSearch query={query} onClear={() => setQuery("")} />
          </div>
        ) : null}
        {/* A new filter is a new list, from its first rows. */}
        <MarkupGroups
          key={[query, [...kinds].sort().join(), author, layer, groupBy].join("|")}
          groups={groups}
          closed={closed}
          onToggle={(key) => setClosed((current) => toggled(current, key))}
          drawRow={drawRow}
        />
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

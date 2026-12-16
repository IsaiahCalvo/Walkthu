"use client";

import { useBackLayer } from "@/lib/back-layer";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { TemplateRecord } from "@/lib/walkthroughs";
import type { Walkthrough } from "./home-types";
import { LinkedDocumentActions } from "./linked-document-actions";
import { homeLedgerColumns, DENSITY_ROW, useContentWidth, useHomeColumns, useHomeDensity } from "./home-columns";
import { allLabels, useHomeLabels, type HomeLabels } from "./home-labels";
import { LabelPopover } from "./home-label-bits";
import type { AnchorRect } from "./home-popover";
import { HomeFilterButton } from "./home-filter";
import {
  EMPTY_HOME_FILTER,
  homeFilterCount,
  homeFilterProjects,
  passesHomeFilter,
  type HomeFilter,
} from "./home-filter-model";
import { fmtLongDate, relativeTime } from "./home-formatters";
import { useHomeGlide } from "./use-home-glide";
import { WalkthroughCard } from "./walkthrough-card";
import { WalkthroughPreviewPane } from "./walkthrough-preview-pane";
import { DocumentListControl } from "./document-list-control";
import { HomeSearchField } from "./home-search-field";
import { opensOnTap, useHomePhone } from "./home-pointer";
import { inHomeView, type HomeView } from "./home-views";
import { warmWalkthroughOpen } from "@/lib/walkthrough-open-warmup";
import {
  allPicked,
  keyIsForSomethingElse,
  nextSelection,
  pruneSelection,
  selectionModeFromEvent,
  selectionToggles,
  toggleAll,
} from "./document-selection";
import { deleteModeFor, useDocumentsBulk } from "./documents-bulk";
import { DOCUMENT_DRAG_TYPE, documentDrag, makeDragImage, type RowDrag } from "./document-drag";
import type { RowMenuAt } from "./home-row-menu";
import { SelectModeBar, SelectToggle } from "./select-mode-bar";
import { SelectionPane } from "./selection-pane";
import { SwipeActionsRow } from "./swipe-actions-row";
import {
  BUTTON,
  buttonClass,
  BUTTON_PRIMARY,
  PAGE_CARD,
  DOCUMENT_HEAD,
  DOCUMENT_TITLE_ROW,
  DOCUMENT_COUNT,
  DOCUMENT_ACTIONS,
  DOCUMENT_BUTTONS,
  DOCUMENT_NEW,
  PAGE_TITLE,
} from "./home-control-classes";
import {
  WalkthroughCardMenu,
  type WalkthroughCardAction,
  type WalkthroughCardMenuState,
} from "./walkthrough-card-menu";
import { filterHomeWalkthroughs } from "./walkthrough-status";
import { nextHomeSort, sortHomeWalkthroughs, type HomeSort } from "./home-sort";
import { LedgerHead } from "./home-ledger-head";

// Loaded only when someone opens it, so the home page stays small.
const OneDrivePicker = dynamic(() => import("../onedrive-picker").then((m) => m.OneDrivePicker), { ssr: false });

export const PLAN_FILE_ACCEPT =
  ".vsdx,.pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/png,image/jpeg,image/heic,image/heif";


export function HomeIndex({
  initialUpdatedAtReferenceTimeMs,
  userId,
  view: controlledView,
  onViewChange,
  filter: controlledFilter,
  onFilterChange,
  labels: controlledLabels,
  walkthroughs,
  searchResults = null,
  isSearchingWalkthroughs = false,
  searchWalkthroughsError = null,
  hasMoreTotalWalkthroughs,
  templates,
  selectMode,
  selectedIds,
  deleteError,
  actionNotice = null,
  query: controlledQuery,
  onQueryChange,
  onToggleSelect,
  onOpenWalkthrough,
  onEnterSelectMode,
  onExitSelectMode,
  onDeleteSelected,
  onShareSelected,
  onWalkthroughAction,
  onChanged,
  hasMoreWalkthroughs,
  isLoadingMoreWalkthroughs,
  loadMoreWalkthroughsError,
  onLoadMoreWalkthroughs,
  onJumpToTemplates,
  onUpload,
  onNewImport,
  uploadDisabled,
  uploadError,
  onRetryUpload,
}: {
  initialUpdatedAtReferenceTimeMs: number;
  userId?: string;
  /** The side menu's Documents fold: All files, Shared by me or with me. */
  view?: HomeView;
  /** Back to All files, from a shared view's empty state, or Filter's Show. */
  onViewChange?: (view: HomeView) => void;
  /** Filter's Project, Labels and Edited (KAL-907 round 4). Kept here
   * when the page doesn't keep it (the rail's Labels then can't pick). */
  filter?: HomeFilter;
  onFilterChange?: (filter: HomeFilter) => void;
  /** This person's labels, shared with the rail's Labels list. */
  labels?: HomeLabels;
  walkthroughs: Walkthrough[];
  searchResults?: Walkthrough[] | null;
  isSearchingWalkthroughs?: boolean;
  searchWalkthroughsError?: string | null;
  hasMoreTotalWalkthroughs?: boolean;
  templates: TemplateRecord[];
  selectMode: boolean;
  selectedIds: Set<string>;
  deleteError: string | null;
  /** Progress or a failure from a walkthrough's menu action, such as Duplicate. */
  actionNotice?: { kind: "busy" | "error"; text: string } | null;
  query?: string;
  onQueryChange?: (query: string) => void;
  onToggleSelect: (id: string) => void;
  onOpenWalkthrough: (id: string, name: string) => void;
  onEnterSelectMode: () => void;
  onExitSelectMode: () => void;
  /** Deletes the picks for good, after a confirm: only for company documents
   * an admin may delete but doesn't own. Your own go to Archive. */
  onDeleteSelected?: () => void;
  onShareSelected?: () => void;
  /** One walkthrough's ⋯ / right-click menu. Without it cards show no menu. */
  onWalkthroughAction?: (action: WalkthroughCardAction, walkthrough: Walkthrough) => void;
  /** The server changed (Archive, Move, Duplicate): read the list again. */
  onChanged?: () => void;
  hasMoreWalkthroughs: boolean;
  isLoadingMoreWalkthroughs: boolean;
  loadMoreWalkthroughsError: string | null;
  onLoadMoreWalkthroughs: () => void;
  onJumpToTemplates: () => void;
  onUpload: (f: File) => void;
  onNewImport?: () => void;
  uploadDisabled: boolean;
  uploadError: string | null;
  onRetryUpload: () => void;
}) {
  const [density, setDensity] = useHomeDensity();
  const [columns, setColumns] = useHomeColumns();
  const [ownView, setOwnView] = useState<HomeView>("all");
  const view = controlledView ?? ownView;
  const setView = useCallback((next: HomeView) => {
    setOwnView(next);
    onViewChange?.(next);
  }, [onViewChange]);
  const [ownFilter, setOwnFilter] = useState<HomeFilter>(EMPTY_HOME_FILTER);
  const filter = controlledFilter ?? ownFilter;
  const setFilter = useCallback((next: HomeFilter) => {
    setOwnFilter(next);
    onFilterChange?.(next);
  }, [onFilterChange]);
  const labelErrorRef = useRef<(message: string) => void>(() => {});
  const ownLabels = useHomeLabels(controlledLabels ? NO_ROWS : walkthroughs, (message) => labelErrorRef.current(message));
  const labels = controlledLabels ?? ownLabels;
  const [uncontrolledQuery, setUncontrolledQuery] = useState("");
  const query = controlledQuery ?? uncontrolledQuery;
  const setQuery = onQueryChange ?? setUncontrolledQuery;
  const [cardMenu, setCardMenu] = useState<WalkthroughCardMenuState | null>(null);
  const closeCardMenu = useCallback(() => setCardMenu(null), []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const oneDriveOn = useWebFeatureOn("onedrive");
  const pickFile = (file: File | null | undefined) => {
    if (!file || uploadDisabled) return;
    onUpload(file);
  };
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    if (!uploadDisabled) setOver(true);
  };
  const openCardMenu = onWalkthroughAction
    ? (walkthroughId: string) =>
        (at: RowMenuAt) =>
          setCardMenu({ walkthroughId, ...at })
    : null;
  // The server serializes one request-scoped clock value, so SSR and hydration
  // use the same relative-date thresholds. Refresh only after hydration.
  const [updatedAtReferenceTimeMs, setUpdatedAtReferenceTimeMs] = useState(
    initialUpdatedAtReferenceTimeMs,
  );

  useEffect(() => {
    let cancelled = false;
    const refreshTime = () => {
      if (!cancelled) setUpdatedAtReferenceTimeMs(Date.now());
    };
    queueMicrotask(refreshTime);
    const timer = window.setInterval(refreshTime, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const trimmedQuery = query.trim().toLowerCase();
  // The rows the server last sent: a server search's own results as well as
  // the loaded list, so a row archived during a search stays hidden until a
  // fresh answer leaves it out (KAL-931 D1).
  const listedIds = useMemo(
    () => [...new Set([...(searchResults ?? []), ...walkthroughs].map(({ id }) => id))],
    [searchResults, walkthroughs],
  );
  const [labelPopover, setLabelPopover] = useState<{ ids: string[]; anchor: AnchorRect; opener: HTMLElement | null } | null>(null);
  const openLabels = useCallback((docs: readonly Walkthrough[], anchor: AnchorRect, opener: HTMLElement | null = null) => {
    if (!docs.length) return;
    setCardMenu(null);
    setLabelPopover({ ids: docs.map(({ id }) => id), anchor, opener });
  }, []);
  const bulk = useDocumentsBulk({
    userId,
    listedIds,
    onChanged,
    onWalkthroughAction,
    onDeleteSelected,
    onShareSelected,
    canDownload: true,
    onLabels: (docs, trigger) => {
      const at = trigger?.getBoundingClientRect() ?? mainRef.current?.getBoundingClientRect();
      if (at) openLabels(docs, at, trigger ?? null);
    },
  });
  labelErrorRef.current = bulk.explain;
  // Rows sent to Archive leave at once; Undo or a failure brings them back.
  const hiddenIds = bulk.hiddenIds;
  const allSource = searchResults ?? walkthroughs;
  const sourceWalkthroughs = useMemo(
    () => (hiddenIds.size ? allSource.filter((item) => !hiddenIds.has(item.id)) : allSource),
    [allSource, hiddenIds],
  );
  // Shared by me / Shared with me (KAL-907 round 3) narrow the rows before
  // the search does, as Survey's views do.
  const viewedWalkthroughs = useMemo(
    () => (view === "all" ? sourceWalkthroughs : sourceWalkthroughs.filter((item) => inHomeView(item, view, userId))),
    [sourceWalkthroughs, view, userId],
  );
  const listedWalkthroughs = hiddenIds.size ? walkthroughs.filter((item) => !hiddenIds.has(item.id)) : walkthroughs;

  // Filter's Project, Labels and Edited narrow the view's rows (KAL-907
  // round 4); the search then matches names, addresses and labels.
  const filterNow = updatedAtReferenceTimeMs;
  const filteredByFilter = useMemo(
    () => (homeFilterCount(filter) === 0
      ? viewedWalkthroughs
      : viewedWalkthroughs.filter((item) => passesHomeFilter(item, filter, labels.of(item.id), filterNow))),
    [viewedWalkthroughs, filter, labels, filterNow],
  );
  // Survey's column sorts: newest edit first until a heading is clicked.
  const [sort, setSort] = useState<HomeSort>({ key: "edited", dir: "desc" });
  const filtered = useMemo(
    () => sortHomeWalkthroughs(filterHomeWalkthroughs(filteredByFilter, query, labels.of), sort),
    [filteredByFilter, query, labels, sort],
  );

  const isEmpty = listedWalkthroughs.length === 0;
  const selectedCount = selectedIds.size;
  const selectedDocs = useMemo(
    () => filtered.filter((item) => selectedIds.has(item.id)),
    [filtered, selectedIds],
  );
  const visibleIds = useMemo(() => filtered.map((item) => item.id), [filtered]);
  // The parent keeps the picks and offers "toggle one"; a whole new
  // selection is the toggles that get there.
  const setSelection = useCallback((next: ReadonlySet<string>) => {
    for (const id of selectionToggles(selectedIds, next)) onToggleSelect(id);
  }, [onToggleSelect, selectedIds]);
  const anchorRef = useRef<string | null>(null);

  const filterOn = homeFilterCount(filter) > 0;
  const isFiltered = trimmedQuery.length > 0 || filterOn;
  const hasMoreForTotal = hasMoreTotalWalkthroughs ?? hasMoreWalkthroughs;
  // The total the count speaks of: every loaded row, or the picked view's.
  const viewTotal = view === "all"
    ? listedWalkthroughs.length
    : listedWalkthroughs.filter((item) => inHomeView(item, view, userId)).length;
  const totalSuffix = `${viewTotal}${hasMoreForTotal ? "+" : ""}`;
  const filteredSuffix =
    searchResults !== null && hasMoreWalkthroughs
      ? `${filtered.length}+`
      : `${filtered.length}`;
  // A shared view with nothing in it says so in the list, so the head shows
  // no "0 files" and no Select over it (Survey's sharedViewEmpty).
  const viewEmpty = !isEmpty && view !== "all" && viewTotal === 0 && !isFiltered;
  // "N files" in all three apps (KAL-907 round 4).
  const files = (n: number) => (n === 1 ? "file" : "files");
  const countLabel = isEmpty
    ? "0 files"
    : viewEmpty
      ? ""
      : isFiltered
        ? `${filteredSuffix} of ${totalSuffix} ${files(viewTotal)}`
        : `${totalSuffix} ${files(viewTotal)}`;

  // Survey's Preview (DocumentsLedger): on a desktop a click picks a row and
  // the pane beside the list shows it; double-click or Enter opens. The list
  // opens previewing its first row. A finger, a pen or the phone layout
  // opens on a tap, as Survey's phone and tablet do. A desktop window keeps
  // the desktop layout at any width; when the card is too narrow for the
  // pane, globals.css hides it and the list takes the card (the home-docs
  // container query, Survey's 608px rule).
  const twoPane = !useHomePhone();
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(true);
  const lastPointerType = useRef("");
  const previewWalkthrough =
    filtered.find((item) => item.id === previewId) ?? filtered[0] ?? null;
  const showPreview = twoPane && previewOpen && previewWalkthrough !== null;
  // Two or more picked: the pane lists them and what can be done to all.
  const showSelectionPane = showPreview && selectedDocs.length >= 2;
  const pickedId = showPreview && !showSelectionPane &&
    (selectedIds.size === 0 || selectedIds.has(previewWalkthrough.id)) ? previewWalkthrough.id : null;
  // Survey's list (KAL-932): a click picks the row and previews it,
  // Shift-click picks a range, Cmd/Ctrl-click adds or takes away one. In
  // Select mode a plain click adds or takes away one.
  const onCardClick = (w: Walkthrough) => (event: MouseEvent<HTMLButtonElement>) => {
    const tap = opensOnTap(event, lastPointerType.current);
    if (!selectMode && tap) {
      onOpenWalkthrough(w.id, w.name);
      return;
    }
    const mode = selectionModeFromEvent(tap ? null : event, selectMode);
    const next = nextSelection({ order: visibleIds, selected: selectedIds, anchor: anchorRef.current, id: w.id, mode });
    anchorRef.current = next.anchor;
    setSelection(next.selected);
    if (!selectMode) {
      // The pane shows the one picked row, or the row just added; a row
      // Cmd-clicked away leaves the pane on what it showed.
      const only = next.selected.size === 1 ? [...next.selected][0] : null;
      if (only || next.selected.has(w.id)) setPreviewId(only ?? w.id);
      setPreviewOpen(true);
    }
  };

  // A row archived, moved out or searched away is no longer picked.
  useEffect(() => {
    if (isSearchingWalkthroughs) return;
    const pruned = pruneSelection(selectedIds, visibleIds);
    if (pruned !== selectedIds) setSelection(pruned);
  }, [isSearchingWalkthroughs, selectedIds, setSelection, visibleIds]);

  // Cmd/Ctrl+A picks every shown row and Escape lets go of them, while
  // Documents is the page on screen and the key isn't meant for a field.
  const selectAllRef = useRef<() => void>(() => {});
  const clearRef = useRef<() => void>(() => {});
  const exitRef = useRef<() => void>(() => {});
  useEffect(() => {
    selectAllRef.current = () => setSelection(new Set(visibleIds));
    clearRef.current = () => setSelection(new Set());
    exitRef.current = onExitSelectMode;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || keyIsForSomethingElse(event.target)) return;
      const main = mainRef.current;
      if (!main?.isConnected || main.closest("[aria-hidden='true'], [hidden], [inert]")) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        selectAllRef.current();
      } else if (event.key === "Escape") {
        // Esc leaves Select mode, as Survey's does; out of it, it lets go.
        if (selectMode) exitRef.current();
        else clearRef.current();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectMode]);
  const everyPicked = allPicked(selectedIds, visibleIds);
  const selectToggle = isEmpty || viewEmpty ? null : (
    <SelectToggle
      look="count"
      active={selectMode}
      onChange={(on) => (on ? onEnterSelectMode() : onExitSelectMode())}
    />
  );
  // Filter (KAL-907 round 4), between the count and Select.
  const filterProjects = useMemo(() => homeFilterProjects(sourceWalkthroughs), [sourceWalkthroughs]);
  const knownLabels = useMemo(() => allLabels(labels.byDoc), [labels]);
  const filterButton = isEmpty ? null : (
    <HomeFilterButton
      view={view}
      onView={setView}
      filter={filter}
      onFilter={setFilter}
      projects={filterProjects}
      labels={knownLabels}
      columns={columns}
      onColumns={setColumns}
    />
  );
  const onToggleAll = () => setSelection(toggleAll(selectedIds, visibleIds));

  // A phone lists rows only, as Survey's phone does; the grid is a wider pick.
  const phone = useHomePhone();
  // On a phone, Back leaves Select mode before it leaves the page (KAL-931 P4).
  useBackLayer(phone && selectMode, onExitSelectMode);
  // Survey's list sizes and Tiles (KAL-907 round 4), on a phone too.
  const shownLayout = density === "tiles" ? "grid" : "list";
  const rowDensity = density === "tiles" ? "medium" : density;
  // The list's columns for the room it has (Survey's homeLedgerColumns),
  // measured on the list's own scroll box, so heads and rows agree.
  const listWidth = useContentWidth(resultsRef);
  const ledgerColumns = useMemo(
    () => homeLedgerColumns({ width: listWidth, shown: columns, thumb: DENSITY_ROW[rowDensity].thumb }),
    [listWidth, columns, rowDensity],
  );
  const showListHeader = filtered.length > 0;
  // A tile's line under its name (Survey's tileMeta): when it was opened or
  // made while that is the sort, else its project and last edit.
  const tileMeta = (w: Walkthrough) => {
    if (sort.key === "opened" && w.opened_at) return `Opened ${relativeTime(w.opened_at, updatedAtReferenceTimeMs).toLowerCase()}`;
    if (sort.key === "created" && w.created_at) return `Created ${relativeTime(w.created_at, updatedAtReferenceTimeMs).toLowerCase()}`;
    return [w.project?.name || null, fmtLongDate(w.updated_at) || null].filter(Boolean).join(" · ");
  };
  const resultsKind = isEmpty
    ? "first"
    : filtered.length === 0
      ? isSearchingWalkthroughs
        ? "searching"
        : "none"
      : shownLayout;
  const glideKey = [
    resultsKind,
    filtered.map((w) => w.id).join(","),
    deleteError ? "delete-error" : "",
    actionNotice ? "action-notice" : "",
    uploadError ? "upload-error" : "",
    selectMode && selectedCount > 0 ? "bulk" : "",
    selectMode ? "select" : "",
    showListHeader ? "list-head" : "",
    hasMoreWalkthroughs || loadMoreWalkthroughsError ? "more" : "",
    density,
  ].join("|");
  useHomeGlide({ mainRef, sectionRef, resultsRef, glideKey, resultsKind });

  // Drag a row, or every picked row when the drag starts on one of them,
  // onto a project the side menu lists while the drag is on (Survey's
  // DocumentsLedger, KAL-932). Desktop only, outside Select mode: a phone
  // moves with Select mode or a swipe instead.
  const [draggingIds, setDraggingIds] = useState<ReadonlySet<string>>(() => new Set());
  const canDrag = !phone && !selectMode && Boolean(onWalkthroughAction);
  const rowDrag = (w: Walkthrough): RowDrag | undefined => canDrag ? {
    dragging: draggingIds.has(w.id),
    onDragStart: (event) => {
      const multi = selectedIds.has(w.id) && selectedDocs.length > 1;
      const docs = multi ? selectedDocs : [w];
      if (!multi) {
        anchorRef.current = w.id;
        setSelection(new Set([w.id]));
        setPreviewId(w.id);
      }
      const ids = docs.map(({ id }) => id);
      try {
        event.dataTransfer.effectAllowed = "move";
        // Only Home's own type: a drop on a text field can't paste names.
        event.dataTransfer.setData(DOCUMENT_DRAG_TYPE, JSON.stringify(ids));
        const image = makeDragImage(docs.map(({ name }) => name));
        if (image) {
          event.dataTransfer.setDragImage(image, 16, 16);
          requestAnimationFrame(() => image.remove());
        }
      } catch {
        // A script-made DataTransfer may refuse some calls.
      }
      setCardMenu(null);
      setDraggingIds(new Set(ids));
      documentDrag.start({ ids, drop: (project) => bulk.moveToProject(docs, project) });
    },
    onDragEnd: () => {
      setDraggingIds(new Set());
      documentDrag.end();
    },
  } : undefined;
  useEffect(() => () => documentDrag.end(), []);

  // A right-click on one of several picked rows acts on all of them, as
  // Survey's list does; on any other row, on that row alone.
  const menuRow = cardMenu ? sourceWalkthroughs.find((item) => item.id === cardMenu.walkthroughId) : undefined;
  const menuDocs = !menuRow
    ? []
    : selectedIds.has(menuRow.id) && selectedDocs.length > 1
      ? selectedDocs
      : [menuRow];
  const menuDeleteMode = deleteModeFor(menuDocs, userId);

  return (
    <main
      ref={mainRef}
      tabIndex={-1}
      data-home-docs=""
      className="relative flex min-h-0 w-full min-w-0 flex-1 flex-col focus:outline-none"
      style={{ background: "var(--paper-deep)" }}
    >
      {/* Survey's page head (KAL-907): the 20px title over its count's 22px
          band, and every control 28px tall on one line, the coral one last. */}
      <header className={DOCUMENT_HEAD}>
        <div className={DOCUMENT_TITLE_ROW}>
          <h1 className={`${PAGE_TITLE} phone:text-[22px]`}>Documents</h1>
          {/* "N files", Filter, Select: one line, each centred on the
              count's line (KAL-907 round 4). */}
          <div className={DOCUMENT_COUNT} data-testid="home-count-row">
            <span data-testid="home-walkthrough-count" aria-live="polite" className="leading-[1.4]">
              <CountWords label={selectMode && selectedDocs.length ? `${selectedDocs.length} selected` : countLabel} />
            </span>
            {filterButton || selectToggle ? (
              <span className="inline-flex items-center gap-1" data-home-count-buttons="">
                {filterButton}
                {selectToggle}
              </span>
            ) : null}
          </div>
        </div>
        <div className={DOCUMENT_ACTIONS}>
          <HomeSearchField documents compact={phone} label="Search documents" value={query} onChange={setQuery} controlKey="search" />
          <div className={DOCUMENT_BUTTONS}>
            {!selectMode && (
              <DocumentListControl phone={phone} rows={filtered} busy={isSearchingWalkthroughs}
                partial={hasMoreWalkthroughs} sort={sort} onSort={setSort}
                density={density} onDensity={setDensity} />
            )}
            {selectMode ? (
              <SelectModeBar
                phone={phone}
                count={selectedDocs.length}
                total={visibleIds.length}
                allSelected={everyPicked}
                onToggleAll={onToggleAll}
                actions={bulk.selectActions(selectedDocs).map((action) => ({
                  ...action,
                  testId: action.key === "share" ? "share-selected-button" : action.key === "delete" ? "delete-selected-button" : undefined,
                }))}
                onExplain={bulk.explain}
              />
            ) : null}
            {oneDriveOn && !onNewImport && !(phone && selectMode) ? (
              <button
                type="button"
                data-home-control="onedrive"
                onClick={() => setDriveOpen(true)}
                disabled={uploadDisabled}
                className={BUTTON}
              >
                <OneDriveIcon />
                OneDrive
              </button>
            ) : null}
            <button
              type="button"
              hidden={phone && selectMode}
              data-testid="home-upload-button"
              data-home-control="upload"
              onClick={onNewImport ?? (() => fileInputRef.current?.click())}
              disabled={uploadDisabled}
              className={DOCUMENT_NEW}
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 2v12M2 8h12" />
              </svg>
              New / Import
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={PLAN_FILE_ACCEPT}
              className="hidden"
              data-testid="home-upload-input"
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {driveOpen ? (
              <OneDrivePicker onPicked={(f) => pickFile(f)} onClose={() => setDriveOpen(false)} />
            ) : null}
          </div>
        </div>
      </header>

      {userId && onWalkthroughAction ? (
        <LinkedDocumentActions key={userId} userId={userId} onAction={onWalkthroughAction} />
      ) : null}
      {deleteError ? (
        <Notice kind="error" name="delete-error">Couldn&rsquo;t delete: {deleteError}</Notice>
      ) : null}
      {actionNotice ? (
        <Notice kind={actionNotice.kind} name="action-notice" testId="home-action-notice">
          {actionNotice.text}
        </Notice>
      ) : null}
      {uploadError ? (
        <Notice kind="error" name="upload-error">
          <span className="min-w-0 flex-1">{uploadError}</span>
          <button type="button" onClick={onRetryUpload} className={BUTTON}>
            Retry
          </button>
        </Notice>
      ) : null}

      {/* The list's card is also the drop target for a new plan: under a
          dragged file it takes the selected fill and a 2px coral outline. */}
      <section
        ref={sectionRef}
        className={`mx-2 mb-2 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden ${PAGE_CARD} phone:mx-2.5 phone:my-2 phone:rounded-[10px] ${
          showPreview ? "desk:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]" : ""
        }`}
        data-preview={showPreview ? "open" : "closed"}
        data-home-card=""
        data-testid="dropzone"
        onPointerDownCapture={(event) => {
          lastPointerType.current = event.pointerType;
        }}
        data-state={over ? "dragging-over" : "idle"}
        style={
          over
            ? { background: "var(--bg-elev-3)", outline: "2px solid var(--accent)", outlineOffset: -2 }
            : undefined
        }
        onDragEnter={onDragOver}
        onDragOver={onDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          pickFile(e.dataTransfer.files?.[0]);
        }}
      >
        {/* The list scrolls under its sticky column heads, inside the
            card, so a scrollbar narrows the heads and the rows alike. */}
        <div
          ref={resultsRef}
          className="home-ledger-scroll min-h-0 min-w-0 overflow-y-auto"
          data-testid="home-results"
        >
          {showListHeader ? (
            <LedgerHead
              density={density}
              columns={ledgerColumns}
              sort={sort}
              onSort={(key) => setSort((current) => nextHomeSort(current, key))}
              onDensity={setDensity}
              selectAll={selectMode ? { count: selectedDocs.length, total: visibleIds.length, onToggleAll } : null}
            />
          ) : null}
          {isEmpty ? (
            <FirstWalkthrough
              templateCount={templates.length}
              uploadDisabled={uploadDisabled}
              oneDriveOn={oneDriveOn && !onNewImport}
              onUpload={onNewImport ?? (() => fileInputRef.current?.click())}
              onOneDrive={() => setDriveOpen(true)}
              onJumpToTemplates={onJumpToTemplates}
            />
          ) : viewEmpty ? (
            <SharedViewEmpty view={view} onShowAll={onViewChange ? () => onViewChange("all") : undefined} />
          ) : filtered.length === 0 ? (
            isSearchingWalkthroughs ? (
              <div
                role="status"
                className="flex flex-col items-center gap-2.5 px-4 py-10 text-center"
              >
                <p className="text-[13px]" style={{ color: "var(--ink-soft)" }}>
                  Searching documents…
                </p>
              </div>
            ) : (
              // Survey's EmptyState (KAL-851): 10px between pieces, 40px 16px padding.
              <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
                <span
                  aria-hidden="true"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border"
                  style={{ background: "var(--bg-elev-3)", borderColor: "var(--border-1)", color: "var(--ink-soft)" }}
                >
                  <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                    <circle cx="7" cy="7" r="4.5" />
                    <path d="M10.5 10.5 L14 14" />
                  </svg>
                </span>
                <p className="text-[13px]" style={{ color: "var(--ink-soft)" }}>
                  {searchWalkthroughsError ?? "No documents match."}
                </p>
                {trimmedQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                    }}
                    className={buttonClass("ghost")}
                  >
                    Clear search
                  </button>
                ) : null}
              </div>
            )
          ) : shownLayout === "grid" ? (
            <div className="home-tiles" data-home-tiles="">
              {filtered.map((w) => (
                <WalkthroughCard
                  key={w.id}
                  w={w}
                  updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
                  layout="grid"
                  labels={labels.of(w.id)}
                  meta={tileMeta(w)}
                  selectMode={selectMode}
                  selected={selectedIds.has(w.id)}
                  picked={w.id === pickedId}
                  onOpenMenu={openCardMenu?.(w.id)}
                  drag={rowDrag(w)}
                  onClick={onCardClick(w)}
                  onOpen={() => onOpenWalkthrough(w.id, w.name)}
                  onOpenIntent={
                    selectMode ? undefined : () => warmWalkthroughOpen(w.id)
                  }
                />
              ))}
            </div>
          ) : (
            <div className="grid">
              {filtered.map((w) => (
                <SwipeActionsRow
                  key={w.id}
                  // A phone row slides left for Share, Duplicate, Move and
                  // Delete, as Survey's does (KAL-932).
                  disabled={!phone || selectMode || !onWalkthroughAction}
                  actions={bulk.swipeActions(w)}
                  onExplain={bulk.explain}
                >
                  <WalkthroughCard
                    w={w}
                    updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
                    layout="list"
                    density={rowDensity}
                    columns={ledgerColumns}
                    labels={labels.of(w.id)}
                    onLabels={(rect, opener) => openLabels([w], rect, opener)}
                    nowMs={updatedAtReferenceTimeMs}
                    selectMode={selectMode}
                    selected={selectedIds.has(w.id)}
                    picked={w.id === pickedId}
                    onOpenMenu={openCardMenu?.(w.id)}
                    drag={rowDrag(w)}
                    onClick={onCardClick(w)}
                    onOpen={() => onOpenWalkthrough(w.id, w.name)}
                    onOpenIntent={
                      selectMode ? undefined : () => warmWalkthroughOpen(w.id)
                    }
                  />
                </SwipeActionsRow>
              ))}
            </div>
          )}

          {hasMoreWalkthroughs || loadMoreWalkthroughsError ? (
            <div className="flex items-center justify-between gap-3 px-3 py-3">
              {loadMoreWalkthroughsError ? (
                <p role="alert" className="text-[12px]" style={{ color: "var(--danger-text)" }}>
                  {loadMoreWalkthroughsError}
                </p>
              ) : (
                <span />
              )}
              {hasMoreWalkthroughs ? (
                <button
                  type="button"
                  onClick={onLoadMoreWalkthroughs}
                  disabled={isLoadingMoreWalkthroughs}
                  aria-busy={isLoadingMoreWalkthroughs || undefined}
                  className={`ml-auto ${BUTTON}`}
                >
                  {isLoadingMoreWalkthroughs ? "Loading..." : "Load more"}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {showSelectionPane ? (
          <SelectionPane
            names={selectedDocs.map((item) => item.name)}
            actions={bulk.selectActions(selectedDocs)}
            onClear={() => setSelection(new Set())}
            onExplain={bulk.explain}
            onLeaveFocus={() => {
              // KAL-931 D16: back to a picked row, else the first row, else the list.
              const main = mainRef.current;
              const row = main?.querySelector<HTMLElement>("[data-walkthrough-card][aria-pressed='true']")
                ?? main?.querySelector<HTMLElement>("[data-walkthrough-card]");
              (row ?? main)?.focus({ preventScroll: true });
            }}
          />
        ) : showPreview ? (
          <WalkthroughPreviewPane
            walkthrough={previewWalkthrough}
            updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
            onClose={() => setPreviewOpen(false)}
            onOpen={() => onOpenWalkthrough(previewWalkthrough.id, previewWalkthrough.name)}
            onShare={onWalkthroughAction ? () => onWalkthroughAction("share", previewWalkthrough) : undefined}
            onDownload={() => bulk.download([previewWalkthrough])}
            labels={labels.of(previewWalkthrough.id)}
            onLabels={(rect, opener) => openLabels([previewWalkthrough], rect, opener)}
            nowMs={updatedAtReferenceTimeMs}
          />
        ) : null}
      </section>
      {onWalkthroughAction ? (
        <WalkthroughCardMenu
          menu={cardMenu && menuDocs.length ? cardMenu : null}
          count={Math.max(1, menuDocs.length)}
          extras={["download", "labels"]}
          canDelete={menuDeleteMode !== "off"}
          deleteArchives={menuDeleteMode === "archive"}
          deleteLabel={menuDeleteMode === "mixed" ? "Delete…" : undefined}
          onClose={closeCardMenu}
          onExplain={bulk.explain}
          onAction={(action, id) => {
            if (action === "labels") {
              const at = cardMenu;
              const opener = at?.trigger ?? null;
              const rect = opener?.isConnected
                ? opener.getBoundingClientRect()
                : { top: at?.y ?? 0, bottom: at?.y ?? 0, left: at?.x ?? 0, right: at?.x ?? 0 };
              openLabels(menuDocs, rect, opener);
              return;
            }
            if (bulk.runMenuAction(action, menuDocs)) return;
            const walkthrough = sourceWalkthroughs.find((item) => item.id === id);
            if (walkthrough) onWalkthroughAction(action, walkthrough);
          }}
        />
      ) : null}
      {labelPopover ? (
        <LabelPopover
          anchor={labelPopover.anchor}
          opener={labelPopover.opener}
          docs={labelPopover.ids.map((id) => sourceWalkthroughs.find((item) => item.id === id) ?? { id, name: "Document" })}
          labelsByDoc={labels.byDoc}
          onAdd={(ids, added) => labels.add(ids, added)}
          onRemove={(ids, label) => labels.remove(ids, label)}
          onClose={() => setLabelPopover(null)}
        />
      ) : null}
      {bulk.nodes}
    </main>
  );
}

const NO_ROWS: Walkthrough[] = [];

/** Survey's count band (hub.css .crumb b): the number in bright semibold,
 * the words after it quiet. */
function CountWords({ label }: { label: string }) {
  const match = /^(\d+\+?)(.*)$/.exec(label);
  if (!match) return <>{label}</>;
  return (
    <>
      <b className="font-semibold text-[var(--ink)]">{match[1]}</b>
      {match[2]}
    </>
  );
}

/**
 * Shared by me or Shared with me with nothing in it, in Survey's words and
 * its EmptyState's shape (KAL-851): the 44px tile, a 13px line over a 12px
 * sentence, and the way back to All files.
 */
function SharedViewEmpty({ view, onShowAll }: { view: HomeView; onShowAll?: () => void }) {
  const byMe = view === "shared-by-me";
  return (
    <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center" data-testid="home-view-empty" data-view={view}>
      <span
        aria-hidden="true"
        className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border"
        style={{ background: "var(--bg-elev-3)", borderColor: "var(--border-1)", color: "var(--ink-soft)" }}
      >
        {byMe ? (
          <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="3.5" r="1.8" /><circle cx="4" cy="8" r="1.8" /><circle cx="12" cy="12.5" r="1.8" />
            <path d="M5.6 7.1l4.8-2.7M5.6 8.9l4.8 2.7" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="6" cy="5.5" r="2.3" /><path d="M1.8 13.5c.5-2.3 2.2-3.6 4.2-3.6s3.7 1.3 4.2 3.6" />
            <path d="M10.6 3.4a2.2 2.2 0 0 1 0 4.2M12.2 10.2c1 .5 1.7 1.7 2 3.3" />
          </svg>
        )}
      </span>
      <div className="flex max-w-[320px] flex-col gap-1">
        <p className="text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
          {byMe ? "Nothing shared yet" : "Nothing shared with you yet"}
        </p>
        <p className="text-[12px] leading-[1.5]" style={{ color: "var(--ink-muted)" }}>
          {byMe
            ? "Documents you share with others show here. To share one, open its More menu and choose Share."
            : "Documents others share with you show here."}
        </p>
      </div>
      {onShowAll ? (
        <button type="button" onClick={onShowAll} className={buttonClass("word")}>
          Show all files
        </button>
      ) : null}
    </div>
  );
}

function Notice({
  kind,
  name,
  testId,
  children,
}: {
  kind: "busy" | "error";
  /** Which notice this is, for the glide (use-home-glide.ts). */
  name: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      data-home-notice={name}
      data-testid={testId}
      className="mx-2 mb-2 flex items-center gap-3 rounded-[6px] border px-3 py-2 text-[12px] phone:mx-3"
      style={{
        borderColor: kind === "error" ? "var(--destructive)" : "var(--rule)",
        background: kind === "error" ? "var(--destructive-bg)" : "var(--paper)",
        color: kind === "error" ? "var(--ink)" : "var(--ink-soft)",
      }}
    >
      {children}
    </div>
  );
}

/** Microsoft's own OneDrive mark, as Survey's button shows it (the theme
 * never paints another maker's logo). */
function OneDriveIcon() {
  return (
    <img src="/brand/onedrive-logo.svg" alt="" aria-hidden="true" width={17} height={12} className="h-3 w-[17px] object-contain" />
  );
}

/** The list's card before the first walkthrough: Survey's empty state, a
 * glyph in a raised square, one line, and the way to start. */
function FirstWalkthrough({
  templateCount,
  uploadDisabled,
  oneDriveOn,
  onUpload,
  onOneDrive,
  onJumpToTemplates,
}: {
  templateCount: number;
  uploadDisabled: boolean;
  oneDriveOn: boolean;
  onUpload: () => void;
  onOneDrive: () => void;
  onJumpToTemplates: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center" data-testid="home-first-walkthrough">
      <span
        aria-hidden="true"
        className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border"
        style={{ background: "var(--bg-elev-3)", borderColor: "var(--border-1)", color: "var(--ink-soft)" }}
      >
        <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 10.5V2.5M5 5.5l3-3 3 3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" />
        </svg>
      </span>
      <div className="flex max-w-[320px] flex-col gap-1">
        <p className="text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
          Drop a floor plan here to start
        </p>
        <p className="text-[12px] leading-[1.5]" style={{ color: "var(--ink-muted)" }}>
          A PDF, JPG, PNG or HEIC. Then walk it on your phone and drop a node on
          each thing you find.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-[5px]">
        <button type="button" onClick={onUpload} disabled={uploadDisabled} className={BUTTON_PRIMARY}>
          New document
        </button>
        {oneDriveOn ? (
          <button type="button" onClick={onOneDrive} disabled={uploadDisabled} className={BUTTON}>
            <OneDriveIcon />
            Open from OneDrive
          </button>
        ) : null}
        <button type="button" onClick={onJumpToTemplates} className={buttonClass("word")}>
          {templateCount > 0 ? `Templates (${templateCount})` : "Set up a template"}
        </button>
      </div>
    </div>
  );
}

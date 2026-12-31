"use client";

import { useBackLayer } from "@/lib/back-layer";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { lateWindow } from "@/components/late-window";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { TemplateRecord } from "@/lib/walkthroughs";
import type { SettingsUser, Walkthrough } from "./home-types";
import { LinkedDocumentActions } from "./linked-document-actions";
import { homeLedgerColumns, DENSITY_ROW, useContentWidth, useHomeColumns, useHomeDensity, useHomeSort } from "./home-columns";
import { allLabels, hasLabel, useHomeLabels, type HomeLabels } from "./home-labels";
import { LabelPopover } from "./home-label-bits";
import { useKeptWhileLeaving, type AnchorRect } from "./home-popover";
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
import { RowsInSteps } from "./rows-in-steps";
import { HomeRow, type RowHands } from "./home-row";
import { WalkthroughPreviewPane } from "./walkthrough-preview-pane";
import { DocumentListControl } from "./document-list-control";
import { HomeSearchField } from "./home-search-field";
import { NewImportWords } from "./new-import-words";
import { PhoneHeaderRow } from "./phone-header";
import { CountWords } from "./count-words";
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
import { deleteModeFor, deleteReasonFor, moveReasonFor, useDocumentsBulk } from "./documents-bulk";
import { useDocumentLock } from "./use-document-lock";
import { useOfflineCopy } from "./use-offline-copy";
import { DOCUMENT_DRAG_TYPE, documentDrag, makeDragImage } from "./document-drag";
import { BrandLogo } from "@/components/ui/brand-logo";
import { logoOneDrive } from "@/vendor/survey-look/brandLogos";
import { HomeRowMenu, type RowMenuAt, type RowMenuItem } from "./home-row-menu";
import { SelectModeBar, SelectToggle, type SelectAction } from "./select-mode-bar";
import { FileDropVeil } from "./file-drop-veil";
import { DeviceFilesStrip } from "@/components/device/device-files-strip";
import { SelectionPane } from "./selection-pane";
import {
  BUTTON,
  PAGE_CARD,
  PHONE_PANEL,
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
import { nextHomeSort, sortHomeWalkthroughs } from "./home-sort";
import { LedgerHead } from "./home-ledger-head";
import { HomeEmptyState } from "./home-empty-state";
import { PhoneDetailsSheet } from "./phone-details-sheet";
import { PANEL_EXIT_MS, useExitPresence } from "@/components/viewer/use-exit-presence";
import { searchedFor } from "@/components/clear-search";
import { LOCKED_NO_RENAME, LOCK_OWNER_ONLY, shareReason, viewOnlyReason } from "@/lib/walkthrough-lock-copy";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

// Loaded only when someone opens it, so the home page stays small.
const FileBrowserWindow = lateWindow(() => import("../file-browser-window").then((m) => m.FileBrowserWindow), "Couldn’t open your files");

export const PLAN_FILE_ACCEPT =
  ".vsdx,.pdf,.jpg,.jpeg,.webp,.png,.heic,.heif,application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif";

/** Documents with no account (KAL-1001): the same page over the files kept on
 * this device, with what needs an account saying so (device/guest-home.tsx). */
export type HomeDevice = {
  /** Over the rows: where these files live. */
  notice: ReactNode;
  /** The empty page's second button. */
  sample: { busy: boolean; open: () => void };
  selectActions: (docs: Walkthrough[]) => SelectAction[];
  menuItems: (walkthrough: Walkthrough) => RowMenuItem[];
  onMenu: (key: string, walkthrough: Walkthrough) => void;
  onShare: () => void;
  onLabels: () => void;
  onDownload: (docs: Walkthrough[]) => void;
};

export function HomeIndex({
  initialUpdatedAtReferenceTimeMs,
  phoneHeaderSlot,
  userId,
  account,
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
  onUploadMany,
  onNewImport,
  uploading = false,
  sample,
  device,
}: {
  initialUpdatedAtReferenceTimeMs: number;
  /** The phone header's first row (the rail's), where the count and
   * Select go, between the title and the avatar, as Survey's phone has. */
  phoneHeaderSlot?: HTMLElement | null;
  userId?: string;
  /** You, for Team in the preview pane. */
  account?: Pick<SettingsUser, "id" | "displayName" | "email">;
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
  /** Several files dropped at once: upload each in turn. */
  onUploadMany?: (files: File[]) => void;
  onNewImport?: () => void;
  /** A drawing to try, on the empty page, as Survey's has. */
  sample?: HomeDevice["sample"];
  /** A file is going up: New / Import says so and waits. */
  uploading?: boolean;
  device?: HomeDevice;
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
  const typedQuery = controlledQuery ?? uncontrolledQuery;
  // The letter shows at once and the list follows: taking hundreds of rows
  // away in the same breath held the letter back (KAL-1054).
  const query = useDeferredValue(typedQuery);
  const setQuery = onQueryChange ?? setUncontrolledQuery;
  const [cardMenu, setCardMenu] = useState<WalkthroughCardMenuState | null>(null);
  // Survey's row menu Copy and Paste (KAL-907 round 5).
  const [clipboard, setClipboard] = useState<Walkthrough | null>(null);
  // The phone's Details sheet (Survey's mobileDetailDoc).
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const closeCardMenu = useCallback(() => setCardMenu(null), []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const oneDriveOn = useWebFeatureOn("onedrive");
  const pickFile = (file: File | null | undefined) => {
    if (!file || uploading) return;
    onUpload(file);
  };
  // Every dropped file, one after another (Survey's drop takes them all).
  const pickFiles = (files: File[]) => {
    if (!files.length || uploading) return;
    if (files.length > 1 && onUploadMany) onUploadMany(files);
    else pickFile(files[0]);
  };
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    if (!uploading) setOver(true);
  };
  // Escape gives up a file drag: the drop outline goes with it (#1068).
  useEffect(() => {
    if (!over) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setOver(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [over]);
  const openCardMenu = onWalkthroughAction || device
    ? (walkthroughId: string) =>
        (at: RowMenuAt) => {
          // A right-click (not a finger's hold) picks and previews its row
          // first, unless it is one of several picks (Survey's list).
          if (at.fromPointer && twoPane && !selectMode && !(selectedIds.has(walkthroughId) && selectedDocs.length > 1)) {
            anchorRef.current = walkthroughId;
            setSelection(new Set([walkthroughId]));
            setPreviewId(walkthroughId);
            setPreviewOpen(true);
          }
          setCardMenu({ walkthroughId, ...at });
        }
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
  const keptLabelPopover = useKeptWhileLeaving(labelPopover);
  const openLabels = useCallback((docs: readonly Walkthrough[], anchor: AnchorRect, opener: HTMLElement | null = null) => {
    if (!docs.length) return;
    setCardMenu(null);
    if (device) device.onLabels();
    else setLabelPopover({ ids: docs.map(({ id }) => id), anchor, opener });
  }, [device]);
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
  const locking = useDocumentLock({ showToast: bulk.showToast, onChanged });
  const offline = useOfflineCopy(userId, bulk.showToast);
  // Rows sent to Archive leave at once; Undo or a failure brings them back.
  const hiddenIds = bulk.hiddenIds;
  const { withLocks } = locking;
  const allSource = useMemo(() => withLocks(searchResults ?? walkthroughs), [searchResults, walkthroughs, withLocks]);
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
  // Survey's column sorts: newest edit first until a heading is clicked,
  // then the picked order, kept on this device.
  const [sort, setSort] = useHomeSort();
  const filtered = useMemo(
    () => sortHomeWalkthroughs(filterHomeWalkthroughs(filteredByFilter, query, labels.of), sort),
    [filteredByFilter, query, labels, sort],
  );

  const isEmpty = listedWalkthroughs.length === 0;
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
  // Only the rail's one label is set (Survey's tagFilter): its own empty words.
  const labelOnly = filter.labels.length === 1 && homeFilterCount(filter) === 1;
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
        ? `${filteredSuffix} ${files(filtered.length)}`
        : `${totalSuffix} ${files(viewTotal)}`;

  // While Select mode is on the count says how many are picked, "0 selected"
  // before the first (Survey's documents head).
  const headCount = selectMode ? `${selectedDocs.length} selected` : countLabel;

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
  // In Select mode the bar over the list has the actions, and the pane keeps
  // the preview it had, as Survey's does.
  const bulkPicked = twoPane && !selectMode && selectedDocs.length >= 2;
  const showSelectionPane = showPreview && bulkPicked;
  // The pane stays for the glide out, as Survey's useStaysForExit.
  const [paneShown, paneLeaving] = useExitPresence(showPreview, PANEL_EXIT_MS);
  const [lastPreview, setLastPreview] = useState<Walkthrough | null>(null);
  if (showPreview && previewWalkthrough && lastPreview !== previewWalkthrough) setLastPreview(previewWalkthrough);
  // The row last clicked keeps its fill with the pane closed too.
  const pickedId = twoPane && previewWalkthrough && !bulkPicked &&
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

  // Two or more picked: each row's box adds or takes away its row, and a
  // Shift-click on one picks the range, as Survey's boxes do.
  const onCheck = (w: Walkthrough) => (event: MouseEvent<HTMLElement>) => {
    const next = nextSelection({
      order: visibleIds,
      selected: selectedIds,
      anchor: anchorRef.current,
      id: w.id,
      mode: event.shiftKey ? "range" : "toggle",
    });
    anchorRef.current = next.anchor;
    setSelection(next.selected);
    if (next.selected.has(w.id)) setPreviewId(w.id);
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
  useEffect(() => {
    selectAllRef.current = () => setSelection(new Set(visibleIds));
    clearRef.current = () => setSelection(new Set());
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
        // Escape lets go of the picks and stays in Select mode (Survey's).
        clearRef.current();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const everyPicked = allPicked(selectedIds, visibleIds);
  const selectToggle = viewEmpty ? null : (
    <SelectToggle
      look="count"
      active={selectMode}
      disabled={filtered.length === 0}
      onChange={(on) => (on ? onEnterSelectMode() : onExitSelectMode())}
    />
  );
  // Filter (KAL-907 round 4), between the count and Select.
  const filterProjects = useMemo(() => homeFilterProjects(sourceWalkthroughs), [sourceWalkthroughs]);
  const knownLabels = useMemo(() => allLabels(labels.byDoc), [labels]);
  // A phone card cuts its name where the listed names share a start.
  const listedNames = useMemo(() => filtered.map((item) => item.name), [filtered]);
  // The phone's Show / Sort menu: each view's count and each label's.
  const phoneShowCounts = useMemo(() => {
    const viewCounts = { all: sourceWalkthroughs.length, "shared-by-me": 0, "shared-with-me": 0 } as Record<HomeView, number>;
    for (const item of sourceWalkthroughs) {
      if (inHomeView(item, "shared-by-me", userId)) viewCounts["shared-by-me"] += 1;
      if (inHomeView(item, "shared-with-me", userId)) viewCounts["shared-with-me"] += 1;
    }
    const labelRows = knownLabels.map((label) => ({
      label,
      count: sourceWalkthroughs.filter((item) => hasLabel(labels.of(item.id), label)).length,
    }));
    return { viewCounts, labelRows };
  }, [sourceWalkthroughs, knownLabels, labels, userId]);
  const filterButton = viewEmpty ? null : (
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
  const selectActions = (docs: Walkthrough[]) =>
    device ? device.selectActions(docs) : bulk.selectActions(docs, { onDuplicated: () => setSelection(new Set()) });
  const onToggleAll = () => setSelection(toggleAll(selectedIds, visibleIds));

  // A phone lists rows only, as Survey's phone does; the grid is a wider pick.
  const phone = useHomePhone();
  const selectBar = selectMode ? (
    <SelectModeBar
      phone={phone}
      rowBar={phone}
      count={selectedDocs.length}
      total={visibleIds.length}
      allSelected={everyPicked}
      onToggleAll={onToggleAll}
      actions={selectActions(selectedDocs).map((action) => ({
        ...action,
        testId: action.key === "share" ? "share-selected-button" : action.key === "delete" ? "delete-selected-button" : undefined,
      }))}
      onExplain={bulk.explain}
    />
  ) : null;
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
  // The heads stay while a search or filter finds nothing, as Survey's do,
  // so the list doesn't jump up and back as you type.
  const showListHeader = !isEmpty && !viewEmpty;
  // A tile's line under its name (Survey's tileMeta): when it was opened or
  // made while that is the sort, else its project and last edit.
  const tileMeta = (w: Walkthrough) => {
    if (sort.key === "opened" && w.opened_at) return `Opened ${relativeTime(w.opened_at, updatedAtReferenceTimeMs).toLowerCase()}`;
    if (sort.key === "created" && w.created_at) return `Created ${relativeTime(w.created_at, updatedAtReferenceTimeMs).toLowerCase()}`;
    return [w.project?.name || null, relativeTime(w.updated_at, updatedAtReferenceTimeMs) || fmtLongDate(w.updated_at) || null].filter(Boolean).join(" · ");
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
  const onRowDragStart = (w: Walkthrough, event: DragEvent<HTMLElement>) => {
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
  };
  const hands = useRef<RowHands>(null!);
  useLayoutEffect(() => {
    hands.current = {
      click: (w, event) => onCardClick(w)(event),
      check: (w, event) => onCheck(w)(event),
      open: (w) => onOpenWalkthrough(w.id, w.name),
      warm: (w) => warmWalkthroughOpen(w.id),
      menu: (w, at) => openCardMenu?.(w.id)(at),
      labels: (w, anchor, opener) => openLabels([w], anchor, opener),
      dragStart: onRowDragStart,
      dragEnd: () => {
        setDraggingIds(new Set());
        documentDrag.end();
      },
      explain: bulk.explain,
    };
  });
  const rowOf = (w: Walkthrough) => ({
    w,
    hands,
    updatedAtReferenceTimeMs,
    labels: labels.of(w.id),
    selectMode,
    selected: selectedIds.has(w.id),
    picked: w.id === pickedId,
    hasMenu: openCardMenu !== null,
    hasCheck: false,
    // Files on this device have nothing on the server to fetch ahead.
    warms: !selectMode && !device,
    drags: canDrag,
    dragging: draggingIds.has(w.id),
  });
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

  const paneNode = showSelectionPane ? (
          <SelectionPane
            docs={selectedDocs}
            actions={selectActions(selectedDocs)}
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
            onShare={device ? device.onShare : onWalkthroughAction ? () => onWalkthroughAction("share", previewWalkthrough) : undefined}
            shareReason={device ? null : shareReason([previewWalkthrough])}
            onExplain={bulk.explain}
            onDownload={() => (device ?? { onDownload: bulk.download }).onDownload([previewWalkthrough])}
            labels={labels.of(previewWalkthrough.id)}
            onLabels={(rect, opener) => openLabels([previewWalkthrough], rect, opener)}
            nowMs={updatedAtReferenceTimeMs}
            account={account}
          />
        ) : null;
  // While the pane glides out it shows what it last showed, taking no
  // clicks or focus.
  const keptPane = paneShown && paneLeaving && lastPreview ? (
    <WalkthroughPreviewPane
      leaving
      walkthrough={lastPreview}
      updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
      onClose={() => {}}
      onOpen={() => {}}
      labels={labels.of(lastPreview.id)}
      nowMs={updatedAtReferenceTimeMs}
      account={account}
    />
  ) : null;

  return (
    <main
      ref={mainRef}
      tabIndex={-1}
      data-home-docs=""
      className="relative flex min-h-0 w-full min-w-0 flex-1 flex-col focus:outline-none"
      style={{ background: "var(--paper-deep)" }}
      // Files dropped anywhere on Documents are taken, every one of them, as
      // Survey's hub takes them (decision 16); the list card shows the drop.
      onDragEnter={onDragOver}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        if (!Array.from(e.dataTransfer.types ?? []).includes("Files") && !e.dataTransfer.files?.length) return;
        e.preventDefault();
        setOver(false);
        pickFiles(Array.from(e.dataTransfer.files ?? []));
      }}
    >
      {/* Survey's page head (KAL-907): the 20px title over its count's 22px
          band, and every control 28px tall on one line, the coral one last. */}
      {phone && phoneHeaderSlot ? (
        // Survey's phone header row 1 (KAL-907 round 5): the count fills
        // the space after the title, then Select, then the avatar. No
        // Filter on a phone: the Show/Sort menu holds what it would.
        <PhoneHeaderRow slot={phoneHeaderSlot} count={headCount} countTestId="home-walkthrough-count">
          {selectToggle}
        </PhoneHeaderRow>
      ) : null}
      <header data-toast-chrome="" className={DOCUMENT_HEAD}>
        {phone && phoneHeaderSlot ? null : (<div className={DOCUMENT_TITLE_ROW}>
          <h1 className={`${PAGE_TITLE} phone:text-[22px]`}>Documents</h1>
          {/* "N files", Filter, Select: one line, each centred on the
              count's line (KAL-907 round 4). */}
          <div className={DOCUMENT_COUNT} data-testid="home-count-row">
            {/* Room for "88 selected", so Filter and Select stay put when the words change (Survey). */}
            <span data-testid="home-walkthrough-count" aria-live="polite" className="whitespace-nowrap leading-[1.4] tabular-nums desk:min-w-[68px]">
              <CountWords label={headCount} />
            </span>
            {filterButton || selectToggle ? (
              // Survey's count row: 10px between the count, Filter and
              // Select; in Select mode the actions follow Done on this same
              // line, 8px after it, 4px apart (KAL-907 round 5).
              <span className="inline-flex items-center gap-2.5" data-home-count-buttons="">
                {filterButton}
                <span className="inline-flex items-center" data-home-select-row="">
                  {selectToggle}
                  {selectMode && !phone ? selectBar : null}
                </span>
              </span>
            ) : null}
          </div>
        </div>)}
        {/* A phone's empty page has its one New / Import button in the middle, as Survey. */}
        <div className={phone && isEmpty ? "hidden" : DOCUMENT_ACTIONS} hidden={phone && isEmpty}>
          {/* A phone in Select mode: the Select bar takes the whole of this
              row, as Survey's does. */}
          {phone && selectMode ? null : (
            <HomeSearchField shortcut compact={phone} label="Search documents" value={typedQuery} onChange={setQuery} controlKey="search" />
          )}
          <div className={DOCUMENT_BUTTONS}>
            {!(phone && selectMode) && (
              <DocumentListControl phone={phone} rows={filtered} busy={isSearchingWalkthroughs}
                partial={hasMoreWalkthroughs} sort={sort} onSort={setSort}
                density={density} onDensity={setDensity}
                show={isEmpty ? undefined : {
                  view,
                  onView: setView,
                  viewCounts: phoneShowCounts.viewCounts,
                  labelRows: phoneShowCounts.labelRows,
                  filter,
                  onFilter: setFilter,
                  projects: filterProjects,
                }} />
            )}
            {selectMode && phone ? selectBar : null}
            {oneDriveOn && !onNewImport && !(phone && selectMode) ? (
              <button
                type="button"
                data-home-control="onedrive"
                onClick={() => setDriveOpen(true)}
                disabled={uploading}
                className={BUTTON}
              >
                <BrandLogo logo={logoOneDrive} size={14} />
                OneDrive
              </button>
            ) : null}
            <button
              type="button"
              hidden={phone && selectMode}
              data-testid="home-upload-button"
              data-home-control="upload"
              onClick={onNewImport ?? (() => fileInputRef.current?.click())}
              disabled={uploading}
              className={DOCUMENT_NEW}
            >
              <NewImportWords uploading={uploading} />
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
              <FileBrowserWindow userId={userId} onPicked={(f) => pickFile(f)} onClose={() => setDriveOpen(false)} />
            ) : null}
          </div>
        </div>
      </header>

      {userId && onWalkthroughAction ? (
        <LinkedDocumentActions key={userId} userId={userId} onAction={onWalkthroughAction} />
      ) : null}
      {/* The list's card is also the drop target for a new plan. */}
      <section
        ref={sectionRef}
        className={`home-card-glide relative mx-2 mb-2 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden ${PAGE_CARD} ${PHONE_PANEL}`}
        data-preview={showPreview ? "open" : "closed"}
        data-home-card=""
        data-testid="dropzone"
        onPointerDownCapture={(event) => {
          lastPointerType.current = event.pointerType;
        }}
        data-state={over ? "dragging-over" : "idle"}
        style={{
          // Survey's glide (hub.css .documents-desktop-card): the card keeps
          // two columns and the pane's folds between 0fr and 1fr over
          // --motion-panel, so the list widens and narrows in one glide and
          // the pane slides in and out from the right at its open width.
          ...(twoPane ? { gridTemplateColumns: showPreview ? "minmax(0, 2.2fr) minmax(0, 1fr)" : "minmax(0, 1fr) minmax(0, 0fr)" } : {}),
        }}
      >
        {/* The list scrolls under its sticky column heads, inside the
            card, so a scrollbar narrows the heads and the rows alike. */}
        <div
          ref={resultsRef}
          className={`home-ledger-scroll min-h-0 min-w-0 overflow-y-auto ${paneShown ? "border-r border-r-[var(--rule)]" : ""}`}
          data-testid="home-results"
        >
          {device && !isEmpty ? device.notice : null}
          {!device && userId && onChanged ? <DeviceFilesStrip onSaved={onChanged} /> : null}
          {showListHeader ? (
            <LedgerHead
              density={density}
              columns={ledgerColumns}
              sort={sort}
              onSort={(key) => setSort(nextHomeSort(sort, key))}
              onDensity={setDensity}
              selectAll={selectMode ? { count: selectedDocs.length, total: visibleIds.length, onToggleAll } : null}
            />
          ) : null}
          {isEmpty ? (
            <FirstWalkthrough
              templateCount={templates.length}
              uploadDisabled={uploading}
              oneDriveOn={oneDriveOn && !onNewImport}
              onUpload={onNewImport ?? (() => fileInputRef.current?.click())}
              onOneDrive={() => setDriveOpen(true)}
              onJumpToTemplates={onJumpToTemplates}
              sample={device?.sample ?? sample}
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
              // Survey's emptyNotice (DocumentsLedger.jsx): 48px above its
              // EmptyState, the words and the way out by what emptied it.
              <HomeEmptyState
                top={48}
                testId="home-no-match"
                icon={!filterOn && !trimmedQuery && labelOnly ? "tag" : "search"}
                line={searchWalkthroughsError ?? (filterOn && !labelOnly
                  ? "No documents match these filters"
                  : trimmedQuery || !labelOnly
                    ? "No documents match your search"
                    : `No documents with the label "${filter.labels[0]}"`)}
                description={!searchWalkthroughsError && trimmedQuery ? searchedFor(trimmedQuery) : undefined}
                secondaryLabel={filterOn && !labelOnly ? "Clear filters" : trimmedQuery ? "Clear search" : labelOnly ? "Show all files" : undefined}
                onSecondary={() => {
                  if (filterOn && !labelOnly) setFilter(EMPTY_HOME_FILTER);
                  else if (trimmedQuery) setQuery("");
                  else setFilter(EMPTY_HOME_FILTER);
                }}
              />
            )
          ) : shownLayout === "grid" ? (
            <div className="home-tiles" data-home-tiles="">
              <RowsInSteps rows={filtered}>
                {(w) => (
                <HomeRow
                  key={w.id}
                  {...rowOf(w)}
                  layout="grid"
                  meta={tileMeta(w)}
                />
                )}
              </RowsInSteps>
            </div>
          ) : (
            <div className="grid" data-home-list="">
              <RowsInSteps rows={filtered} rowHeight={50}>
                {(w) => (
                <HomeRow
                  key={w.id}
                  {...rowOf(w)}
                  layout="list"
                  density={rowDensity}
                  columns={ledgerColumns}
                  nowMs={updatedAtReferenceTimeMs}
                  sortKey={sort.key}
                  nameSiblings={phone ? listedNames : undefined}
                  offline={offline.stateOf(w.id) === "kept"}
                  hasCheck={bulkPicked}
                  swipe={phone && !selectMode && onWalkthroughAction ? bulk.swipeActions(w) : undefined}
                />
                )}
              </RowsInSteps>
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
                  <BusyLabel busy={isLoadingMoreWalkthroughs} doing="Loading…">Load more</BusyLabel>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {paneLeaving && keptPane ? (
          <div inert aria-hidden="true" data-home-pane="" data-pane-leaving="" className="min-w-0 overflow-hidden">
            {keptPane}
          </div>
        ) : paneNode}
        {over ? <FileDropVeil label="Drop files to upload" hint="They’ll be added to Documents" /> : null}
      </section>
      {device ? (
        <HomeRowMenu
          at={cardMenu && menuRow ? cardMenu : null}
          label={menuRow ? `Actions for ${menuRow.name}` : ""}
          items={menuRow ? device.menuItems(menuRow) : []}
          onClose={closeCardMenu}
          onPick={(key) => {
            if (menuRow) device.onMenu(key, menuRow);
          }}
        />
      ) : onWalkthroughAction ? (
        <WalkthroughCardMenu
          menu={cardMenu && menuDocs.length ? cardMenu : null}
          count={Math.max(1, menuDocs.length)}
          extras={[
            ...(phone ? ["details" as const] : []),
            "download", "labels", "clipboard-copy", "paste",
            ...(menuRow?.lock !== undefined ? ["lock" as const] : []),
            ...(menuRow && offline.canKeep(menuRow.id) ? ["offline" as const] : []),
          ]}
          renameReason={viewOnlyReason(menuDocs) ?? (menuRow?.lock ? LOCKED_NO_RENAME : null)}
          moveReason={moveReasonFor(menuDocs)}
          copyReason={viewOnlyReason(menuDocs)}
          sendReason={viewOnlyReason(menuDocs)}
          shareReason={shareReason(menuDocs)}
          locked={Boolean(menuRow?.lock)}
          lockReason={menuRow && menuRow.owner_id !== userId ? LOCK_OWNER_ONLY : null}
          offline={menuRow ? offline.stateOf(menuRow.id) : "none"}
          deleteReason={deleteReasonFor(menuDocs)}
          hasLabels={menuRow ? labels.of(menuRow.id).length > 0 : false}
          pasteReason={clipboard ? null : "Copy a document first"}
          canDelete={menuDeleteMode !== "off"}
          deleteArchives={menuDeleteMode === "archive" || menuDocs.some((doc) => doc.lock)}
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
            // Survey's Copy and Paste: Copy keeps the document, Paste makes
            // a copy of it (its Duplicate).
            if (action === "clipboard-copy") {
              if (menuRow) setClipboard(menuRow);
              return;
            }
            if (action === "paste") {
              if (clipboard) bulk.runMenuAction("duplicate", [clipboard]);
              return;
            }
            if (action === "lock") {
              if (menuRow) locking.ask(menuRow);
              return;
            }
            if (action === "offline") {
              if (menuRow) void offline.toggle(menuRow);
              return;
            }
            if (action === "details") {
              if (menuRow) setDetailsId(menuRow.id);
              return;
            }
            if (bulk.runMenuAction(action, menuDocs)) return;
            const walkthrough = sourceWalkthroughs.find((item) => item.id === id);
            if (walkthrough) onWalkthroughAction(action, walkthrough);
          }}
        />
      ) : null}
      {keptLabelPopover ? (
        <LabelPopover
          leaving={!labelPopover}
          anchor={keptLabelPopover.anchor}
          opener={keptLabelPopover.opener}
          docs={keptLabelPopover.ids.map((id) => sourceWalkthroughs.find((item) => item.id === id) ?? { id, name: "Document" })}
          labelsByDoc={labels.byDoc}
          onAdd={(ids, added) => labels.add(ids, added)}
          onRemove={(ids, label) => labels.remove(ids, label)}
          onClose={() => setLabelPopover(null)}
        />
      ) : null}
      {phone ? (
        <PhoneDetailsSheet
          walkthrough={detailsId ? sourceWalkthroughs.find((item) => item.id === detailsId) ?? null : null}
          nowMs={updatedAtReferenceTimeMs}
          labels={detailsId ? labels.of(detailsId) : undefined}
          onClose={() => setDetailsId(null)}
          onOpen={(w) => {
            setDetailsId(null);
            onOpenWalkthrough(w.id, w.name);
          }}
          onShare={onWalkthroughAction ? (w) => {
            setDetailsId(null);
            onWalkthroughAction("share", w);
          } : undefined}
          onExplain={bulk.explain}
          onDownload={(w) => bulk.download([w])}
        />
      ) : null}
      {locking.node}
      {bulk.nodes}
    </main>
  );
}

const NO_ROWS: Walkthrough[] = [];

/**
 * Shared by me or Shared with me with nothing in it, in Survey's words and
 * its EmptyState's shape (KAL-851): the 44px tile, a 13px line over a 12px
 * sentence, and the way back to All files.
 */
function SharedViewEmpty({ view, onShowAll }: { view: HomeView; onShowAll?: () => void }) {
  const byMe = view === "shared-by-me";
  return (
    <div data-testid="home-view-empty" data-view={view}>
      <HomeEmptyState
        top={96}
        icon={byMe ? "share" : "users"}
        line={byMe ? "Nothing shared yet" : "Nothing shared with you yet"}
        description={byMe
          ? "Documents you share with others show here. To share one, open its More menu and choose “Invite people or copy link…”."
          : "Documents others share with you show here."}
        secondaryLabel={onShowAll ? "Show all files" : undefined}
        onSecondary={onShowAll}
      />
    </div>
  );
}

/** The list's card before the first document: Survey's "No documents yet"
 * (DocumentsLedger.jsx), 96px down, its blue document glyph, one sentence,
 * New / Import, and the way to Templates. */
function FirstWalkthrough({
  templateCount,
  uploadDisabled,
  onUpload,
  onJumpToTemplates,
  sample,
}: {
  templateCount: number;
  uploadDisabled: boolean;
  oneDriveOn?: boolean;
  onUpload: () => void;
  onOneDrive?: () => void;
  onJumpToTemplates: () => void;
  /** A drawing to try, as Survey's empty page has. */
  sample?: HomeDevice["sample"];
}) {
  return (
    <HomeEmptyState
      top={96}
      testId="home-first-walkthrough"
      icon="document"
      line="No documents yet"
      description="Upload a floor plan, or drag one here, to start a walkthrough."
      actionLabel="New / Import"
      onAction={onUpload}
      actionDisabled={uploadDisabled}
      secondaryLabel={sample
        ? sample.busy ? "Opening sample…" : "Try a sample drawing"
        : templateCount > 0 ? `Templates (${templateCount})` : "Set up a template"}
      onSecondary={sample ? sample.open : onJumpToTemplates}
    />
  );
}

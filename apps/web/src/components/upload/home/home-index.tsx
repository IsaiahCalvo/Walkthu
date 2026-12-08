"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { TemplateRecord } from "@/lib/walkthroughs";
import type { Walkthrough } from "./home-types";
import { useHomeLayout } from "./use-home-layout";
import { useHomeGlide } from "./use-home-glide";
import { LIST_COLUMNS, WalkthroughCard } from "./walkthrough-card";
import { WalkthroughPreviewPane } from "./walkthrough-preview-pane";
import { HomeSearchField } from "./home-search-field";
import { opensOnTap, useHomeWide } from "./home-pointer";
import { warmWalkthroughOpen } from "@/lib/walkthrough-open-warmup";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import {
  BUTTON,
  buttonClass,
  BUTTON_DANGER,
  BUTTON_PRIMARY,
  LABEL,
  LIST_COLUMNS_PREVIEW,
  PAGE_CARD,
  PAGE_COUNT,
  PAGE_TITLE,
  PICK_OFF,
  PICK_ON,
} from "./home-control-classes";
import {
  WalkthroughCardMenu,
  type WalkthroughCardAction,
  type WalkthroughCardMenuState,
} from "./walkthrough-card-menu";
import {
  filterHomeWalkthroughs,
  HOME_STATUS_FILTERS,
  homeFilterLabel,
  walkthroughStatusDot,
  type HomeStatusFilter,
} from "./walkthrough-status";

// Loaded only when someone opens it, so the home page stays small.
const OneDrivePicker = dynamic(() => import("../onedrive-picker").then((m) => m.OneDrivePicker), { ssr: false });

export const PLAN_FILE_ACCEPT =
  ".vsdx,.pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/png,image/jpeg,image/heic,image/heif";


export function HomeIndex({
  initialUpdatedAtReferenceTimeMs,
  userId,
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
  filter: controlledFilter,
  onFilterChange,
  onToggleSelect,
  onOpenWalkthrough,
  onEnterSelectMode,
  onExitSelectMode,
  onDeleteSelected,
  onShareSelected,
  onWalkthroughAction,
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
  filter?: HomeStatusFilter;
  onFilterChange?: (filter: HomeStatusFilter) => void;
  onToggleSelect: (id: string) => void;
  onOpenWalkthrough: (id: string, name: string) => void;
  onEnterSelectMode: () => void;
  onExitSelectMode: () => void;
  onDeleteSelected: () => void;
  onShareSelected: () => void;
  /** One walkthrough's ⋯ / right-click menu. Without it cards show no menu. */
  onWalkthroughAction?: (action: WalkthroughCardAction, walkthrough: Walkthrough) => void;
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
  const [layout, setLayout] = useHomeLayout();
  const [uncontrolledQuery, setUncontrolledQuery] = useState("");
  const [uncontrolledFilter, setUncontrolledFilter] = useState<HomeStatusFilter>("all");
  const query = controlledQuery ?? uncontrolledQuery;
  const setQuery = onQueryChange ?? setUncontrolledQuery;
  const filter = controlledFilter ?? uncontrolledFilter;
  const setFilter = onFilterChange ?? setUncontrolledFilter;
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
        (at: { x: number; y: number; touch: boolean }) =>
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
  const sourceWalkthroughs = searchResults ?? walkthroughs;

  const filtered = useMemo(
    () => filterHomeWalkthroughs(sourceWalkthroughs, query, filter),
    [sourceWalkthroughs, query, filter],
  );

  const isEmpty = walkthroughs.length === 0;
  const selectedCount = selectedIds.size;
  // Delete stays greyed out while any picked walkthrough is one this person
  // may not delete, so the confirm box never promises what the server refuses.
  const selectionHasUndeletable = sourceWalkthroughs.some(
    (item) => selectedIds.has(item.id) && item.can_delete === false,
  );

  const isFiltered = trimmedQuery.length > 0 || filter !== "all";
  const hasMoreForTotal = hasMoreTotalWalkthroughs ?? hasMoreWalkthroughs;
  const totalSuffix = `${walkthroughs.length}${hasMoreForTotal ? "+" : ""}`;
  const filteredSuffix =
    searchResults !== null && hasMoreWalkthroughs
      ? `${filtered.length}+`
      : `${filtered.length}`;
  const countLabel = isEmpty
    ? "No documents yet"
    : isFiltered
      ? `${filteredSuffix} of ${totalSuffix} document${
          walkthroughs.length === 1 ? "" : "s"
        }`
      : `${totalSuffix} document${walkthroughs.length === 1 ? "" : "s"}`;

  // Survey's Preview (DocumentsLedger): on a desktop a click picks a row and
  // the pane beside the list shows it; double-click or Enter opens. The list
  // opens previewing its first row. A finger, a pen or the phone layout
  // opens on a tap, as Survey's phone and tablet do.
  const wide = useHomeWide();
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(true);
  const lastPointerType = useRef("");
  const previewWalkthrough =
    filtered.find((item) => item.id === previewId) ?? filtered[0] ?? null;
  const showPreview = wide && previewOpen && previewWalkthrough !== null;
  const pickedId = showPreview ? previewWalkthrough.id : null;
  const onCardClick = (w: Walkthrough) => (event: MouseEvent<HTMLButtonElement>) => {
    if (selectMode) {
      onToggleSelect(w.id);
      return;
    }
    if (opensOnTap(event, lastPointerType.current)) {
      onOpenWalkthrough(w.id, w.name);
      return;
    }
    setPreviewId(w.id);
    setPreviewOpen(true);
  };

  const showListHeader = layout === "list" && filtered.length > 0;
  const resultsKind = isEmpty
    ? "first"
    : filtered.length === 0
      ? isSearchingWalkthroughs
        ? "searching"
        : "none"
      : layout;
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
  ].join("|");
  useHomeGlide({ mainRef, sectionRef, resultsRef, glideKey, resultsKind });

  return (
    <main
      ref={mainRef}
      className="relative flex min-h-0 w-full flex-1 flex-col"
      style={{ background: "var(--paper-deep)" }}
    >
      {/* Survey's page head (KAL-789): a 20px title and its count on the
          left, 28px buttons on the right with the coral one last. */}
      <header className="flex shrink-0 items-start justify-between gap-4 px-[18px] pb-3 pt-4 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:items-center max-sm:gap-2 max-sm:px-3 max-sm:py-1.5">
        <div className="min-w-0">
          <h1 className={PAGE_TITLE}>Documents</h1>
          <p className={`mt-2 max-sm:mt-0 ${PAGE_COUNT}`} data-testid="home-walkthrough-count">
            {countLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-[5px] max-sm:contents">
          <HomeSearchField label="Search documents" value={query} onChange={setQuery} controlKey="search" />
          <div className="flex flex-wrap items-center gap-[5px] max-sm:col-span-2">
            {selectMode && selectedCount > 0 ? (
              <>
                <button
                  type="button"
                  data-testid="share-selected-button"
                  data-home-control="share"
                  onClick={onShareSelected}
                  disabled={selectedCount !== 1}
                  title={
                    selectedCount === 1
                      ? "Share selected document"
                      : "Select one document to share"
                  }
                  className={BUTTON}
                >
                  Share
                </button>
                <button
                  type="button"
                  data-testid="delete-selected-button"
                  data-home-control="delete"
                  onClick={onDeleteSelected}
                  disabled={selectionHasUndeletable}
                  title={selectionHasUndeletable ? WALKTHROUGH_DELETE_NOT_ALLOWED : undefined}
                  // A red delete, never coral (suite rules); globals.css gives it
                  // the red hover and press.
                  className={BUTTON_DANGER}
                >
                  Delete ({selectedCount})
                </button>
              </>
            ) : null}
            {isEmpty ? null : (
            <button
              type="button"
              data-testid="select-mode-toggle"
              data-home-control="select"
              onClick={() => (selectMode ? onExitSelectMode() : onEnterSelectMode())}
              className={BUTTON}
            >
              {selectMode ? "Cancel" : "Select"}
            </button>
            )}
            {oneDriveOn && !onNewImport ? (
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
              data-testid="home-upload-button"
              data-home-control="upload"
              onClick={onNewImport ?? (() => fileInputRef.current?.click())}
              disabled={uploadDisabled}
              className={BUTTON_PRIMARY}
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 10.5V2.5M5 5.5l3-3 3 3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" />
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
        className={`mx-2 mb-2 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden ${PAGE_CARD} max-sm:mx-0 max-sm:mb-0 max-sm:rounded-none max-sm:border-x-0 ${
          showPreview ? "md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]" : ""
        }`}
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
        <div className="flex min-h-0 min-w-0 flex-col">
        <div className={`flex shrink-0 items-center gap-1.5 px-2.5 py-2 max-sm:overflow-x-auto max-sm:px-3 max-sm:py-1 ${isEmpty ? "hidden" : ""}`}>
          {HOME_STATUS_FILTERS.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f)}
                className={`inline-flex h-6 items-center justify-center gap-1.5 rounded-full px-2.5 text-[12px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:px-3 max-sm:h-auto max-sm:min-w-[44px] max-sm:min-h-[44px] max-sm:shrink-0 max-sm:whitespace-nowrap max-sm:px-3 ${
                  active ? PICK_ON : "cursor-pointer bg-[var(--paper-deep)] text-[var(--ink-soft)]"
                }`}
              >
                {f === "all" ? null : (
                  <span
                    aria-hidden="true"
                    className="inline-block h-1.5 w-1.5 rounded-full"
                    style={{ background: walkthroughStatusDot(f) }}
                  />
                )}
                {homeFilterLabel(f)}
              </button>
            );
          })}
          <div className="ml-auto flex items-center gap-0.5">
            <button
              type="button"
              aria-label="List view"
              aria-pressed={layout === "list"}
              onClick={() => setLayout("list")}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-[6px] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] max-sm:h-11 max-sm:w-11 max-sm:min-h-[44px] max-sm:min-w-[44px] ${layout === "list" ? PICK_ON : PICK_OFF}`}
            >
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                <line x1="2.5" y1="4" x2="13.5" y2="4" />
                <line x1="2.5" y1="8" x2="13.5" y2="8" />
                <line x1="2.5" y1="12" x2="13.5" y2="12" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={layout === "grid"}
              onClick={() => setLayout("grid")}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-[6px] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] max-sm:h-11 max-sm:w-11 max-sm:min-h-[44px] max-sm:min-w-[44px] ${layout === "grid" ? PICK_ON : PICK_OFF}`}
            >
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">
                <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="0.8" />
                <rect x="9" y="2.5" width="4.5" height="4.5" rx="0.8" />
                <rect x="2.5" y="9" width="4.5" height="4.5" rx="0.8" />
                <rect x="9" y="9" width="4.5" height="4.5" rx="0.8" />
              </svg>
            </button>
          </div>
        </div>

        {showListHeader ? (
          <div
            role="presentation"
            className={`grid h-[41px] shrink-0 items-center border-y max-sm:hidden ${LIST_COLUMNS} ${showPreview ? LIST_COLUMNS_PREVIEW : ""}`}
            style={{ borderColor: "var(--rule)" }}
          >
            <span />
            <span className={`px-3 ${LABEL}`}>Name</span>
            <span className={LABEL}>Status</span>
            <span className={`${LABEL} ${showPreview ? "md:hidden" : ""}`}>Nodes</span>
            <span className={`${LABEL} ${showPreview ? "md:hidden" : ""}`}>Photos</span>
            <span className={`${LABEL} ${showPreview ? "md:hidden" : ""}`}>Audio</span>
            <span className={LABEL}>Last edited</span>
            <span />
          </div>
        ) : null}

        <div ref={resultsRef} className="min-h-0 flex-1 overflow-y-auto">
          {isEmpty ? (
            <FirstWalkthrough
              templateCount={templates.length}
              uploadDisabled={uploadDisabled}
              oneDriveOn={oneDriveOn && !onNewImport}
              onUpload={onNewImport ?? (() => fileInputRef.current?.click())}
              onOneDrive={() => setDriveOpen(true)}
              onJumpToTemplates={onJumpToTemplates}
            />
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
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                  className={buttonClass("word")}
                >
                  Show all documents
                </button>
              </div>
            )
          ) : layout === "grid" ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3 p-3 max-sm:grid-cols-1">
              {filtered.map((w) => (
                <WalkthroughCard
                  key={w.id}
                  w={w}
                  updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
                  layout="grid"
                  selectMode={selectMode}
                  selected={selectedIds.has(w.id)}
                  picked={w.id === pickedId}
                  onOpenMenu={openCardMenu?.(w.id)}
                  onClick={onCardClick(w)}
                  onOpen={() => onOpenWalkthrough(w.id, w.name)}
                  onOpenIntent={
                    selectMode ? undefined : () => warmWalkthroughOpen(w.id)
                  }
                />
              ))}
            </div>
          ) : (
            <div className="grid divide-y divide-[var(--rule)] border-b max-sm:px-3" style={{ borderColor: "var(--rule)" }}>
              {filtered.map((w) => (
                <WalkthroughCard
                  key={w.id}
                  w={w}
                  updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
                  layout="list"
                  selectMode={selectMode}
                  selected={selectedIds.has(w.id)}
                  picked={w.id === pickedId}
                  compact={showPreview}
                  onOpenMenu={openCardMenu?.(w.id)}
                  onClick={onCardClick(w)}
                  onOpen={() => onOpenWalkthrough(w.id, w.name)}
                  onOpenIntent={
                    selectMode ? undefined : () => warmWalkthroughOpen(w.id)
                  }
                />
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
        </div>
        {showPreview ? (
          <WalkthroughPreviewPane
            walkthrough={previewWalkthrough}
            updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
            onClose={() => setPreviewOpen(false)}
            onOpen={() => onOpenWalkthrough(previewWalkthrough.id, previewWalkthrough.name)}
            onOpenMenu={openCardMenu?.(previewWalkthrough.id)}
          />
        ) : null}
      </section>
      {cardMenu && onWalkthroughAction ? (
        <WalkthroughCardMenu
          menu={cardMenu}
          canDelete={
            sourceWalkthroughs.find((item) => item.id === cardMenu.walkthroughId)
              ?.can_delete !== false
          }
          onClose={closeCardMenu}
          canArchive={userId ? sourceWalkthroughs.find((item) => item.id === cardMenu.walkthroughId)?.owner_id === userId : undefined}
          onAction={(action, id) => {
            const walkthrough = sourceWalkthroughs.find((item) => item.id === id);
            if (walkthrough) onWalkthroughAction(action, walkthrough);
          }}
        />
      ) : null}
    </main>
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
      className="mx-2 mb-2 flex items-center gap-3 rounded-[6px] border px-3 py-2 text-[12px] max-sm:mx-3"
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

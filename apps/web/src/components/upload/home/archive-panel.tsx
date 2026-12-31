"use client";

import { TryAgainButton } from "@/components/try-again-button";
import { useBackLayer } from "@/lib/back-layer";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { ListRowsSkeleton } from "@/components/skeleton/skeleton";
import { listArchivedDocuments, setDocumentArchived } from "@/app/actions/document-archive-actions";
import { deleteTemplatesAction } from "@/app/actions/template-actions";
import { deleteTemplateForeverAction, listArchivedTemplatesAction, restoreTemplatesAction } from "@/app/actions/template-archive-actions";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { archiveSuiteProject, listArchivedSuiteProjects, restoreSuiteProject } from "@/lib/suite/project-client";
import {
  BUTTON_PRIMARY,
  DOCUMENT_EXPORT,
  LEDGER_HEAD,
  LEDGER_ROW,
  SORT_HEAD,
  PAGE_CARD,
  PAGE_HEAD,
  PAGE_HEAD_ACTIONS,
  PAGE_HEAD_COUNT,
  PAGE_HEAD_TITLE,
  PAGE_TITLE,
  PHONE_HEAD,
  PHONE_HEAD_ACTIONS,
} from "./home-control-classes";
import { fmtLongDate } from "./home-formatters";
import { HomeSearchField } from "./home-search-field";
import { HomeEmptyState } from "./home-empty-state";
import { HomeIcon } from "./home-icons";
import { CountWords } from "./count-words";
import { PhoneHeaderRow } from "./phone-header";
import { opensOnTap, useHomePhone } from "./home-pointer";
import { useHomeToast } from "./home-toast";
import { PhoneArchiveMenu } from "./phone-archive-menu";
import {
  allPicked,
  batchResultMessage,
  keyIsForSomethingElse,
  nextSelection,
  pruneSelection,
  selectionModeFromEvent,
  toggleAll,
} from "./document-selection";
import { SELECT_ICONS, SelectAllBox, SelectCheckbox, SelectModeBar, SelectToggle } from "./select-mode-bar";
import { HomeRowMenu, menuAtButton, RowMoreButton, useRowMenu, type RowMenuAt } from "./home-row-menu";
import { ArchivePreviewPane, ArchivePreviewSkeleton } from "./archive-preview-pane";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { RowPictureHeight, RowPictureMaxWidth } from "../row-picture-height";
import { PANEL_EXIT_MS, useExitPresence } from "@/components/viewer/use-exit-presence";
import type { Walkthrough } from "./home-types";
import { announceDocumentsArchived, announceDocumentsRestored } from "./use-document-actions";
import { deleteWalkthroughsInChunks } from "./delete-in-chunks";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import { isPlanLimit, planLimitWords, PLANS_HREF, purchaseUiHidden } from "@/lib/purchase-ui";
import { useRouter } from "@/lib/web-runtime/navigation";
import { matchesSearch } from "@/lib/search-match";
import { searchedFor } from "@/components/clear-search";

type DocumentRow = Awaited<ReturnType<typeof listArchivedDocuments>>[number];

/** One row of Archive: a Walkthru document or template, or a project in
 * Survey's Archive. */
export type ArchiveEntry = {
  /** The row's own key: the kind and the id, as the two may share an id. */
  key: string;
  id: string;
  kind: "document" | "project" | "template";
  name: string;
  archivedAt: string | null;
  /** When Survey's sweep deletes it forever (projects only). */
  expiresAt?: string | null;
  /** The Survey documents that went with a project. */
  documentCount?: number;
  /** A template's Categories, by name. */
  categories?: string[];
  updatedAt?: string | null;
  pages?: number;
  thumbnail?: Walkthrough["thumbnail"];
};

export type ArchiveSort = { key: "archived" | "name"; dir: "asc" | "desc" };
export type ArchiveFilter = "all" | ArchiveEntry["kind"];

export const PROJECT_FOREVER_IN_SURVEY = "Delete a project forever in Survey";
/** Walkthru deletes nothing by a clock. */
export const KEPT_UNTIL_DELETED = "Kept until you delete it";

const FILTERS: ReadonlyArray<{ id: ArchiveFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "document", label: "Documents" },
  { id: "project", label: "Projects" },
  { id: "template", label: "Templates" },
];

export const KIND_NAME = { document: "Document", project: "Project", template: "Template" } as const;

const FILTER_MENU_WIDTH = 168;

const time = (iso: string | null | undefined) => Date.parse(iso ?? "") || 0;

/** Archive's rows in the order picked: newest archived first, or Name A to
 * Z; the other way round on a second click. Rows with no date keep the
 * server's order (newest first). */
export function sortArchive<T extends { name: string; archivedAt?: string | null }>(entries: readonly T[], sort: ArchiveSort): T[] {
  const rows = [...entries];
  if (sort.key === "name") {
    rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
    return sort.dir === "asc" ? rows : rows.reverse();
  }
  rows.sort((a, b) => time(b.archivedAt) - time(a.archivedAt));
  return sort.dir === "desc" ? rows : rows.reverse();
}

/** "Deletes in 12 days", "Deletes today", or nothing without a date. */
export function deletesInLabel(expiresAt: string | null | undefined, now = Date.now()): string {
  const at = time(expiresAt);
  if (!at) return "";
  const days = Math.ceil((at - now) / 86_400_000);
  if (days <= 0) return "Deletes today";
  return `Deletes in ${countLabel(days, "day")}`;
}

/** Whole days until Survey deletes it, or null for a thing with no last day. */
function daysLeft(expiresAt: string | null | undefined, now = Date.now()): number | null {
  const at = time(expiresAt);
  return at ? Math.max(0, Math.ceil((at - now) / 86_400_000)) : null;
}

/** The Days remaining column: "12 days", or that it stays until you delete it. */
export const keptFor = (entry: Pick<ArchiveEntry, "expiresAt">): string => {
  const days = daysLeft(entry.expiresAt);
  return days === null ? KEPT_UNTIL_DELETED : countLabel(days, "day");
};

/** Three days or fewer: the days turn red, as Survey's. */
const isUrgent = (entry: ArchiveEntry) => (daysLeft(entry.expiresAt) ?? Infinity) <= 3;

/** The line under a row's name: kind, date archived, and the countdown. */
export function archiveRowMeta(entry: ArchiveEntry, now = Date.now()): string {
  const kind = entry.kind === "project"
    ? `Project${entry.documentCount ? ` · ${countLabel(entry.documentCount, "Survey document")}` : ""}`
    : KIND_NAME[entry.kind];
  const archived = fmtLongDate(entry.archivedAt);
  return [kind, archived ? `Archived ${archived}` : "", deletesInLabel(entry.expiresAt, now)].filter(Boolean).join(" · ");
}

/** Survey's phone card: the tick's column, the words, the picture at the end. */
const PHONE_ROW = "grid min-h-[74px] w-full cursor-pointer grid-cols-[28px_minmax(0,1fr)_52px] items-center gap-2.5 p-2.5 text-left text-[13px]";
/** Survey's Archive columns: tick, picture, Name, Type, Archived, Days
 * remaining, More (globals.css). The tick has its place whether or not
 * Select is on, so starting it moves nothing. */
const GRID = "archive-ledger-grid";
/** A picture's box in Survey's 51px row. */
const ROW_THUMB = 44;

/**
 * Home's Archive, built as Survey's (ArchiveScreen, KAL-932): your own
 * documents and templates, deleted from their lists, and your projects deleted from Home or
 * Survey (with their Survey documents), to restore. Each row says when it
 * was archived; a project says when Survey deletes it for good (Walkthru's
 * own documents and templates wait until you delete them). They also delete
 * forever here; a project is deleted forever in Survey.
 *
 * On a desktop a click shows the row in the preview pane, as Documents does;
 * More and a right-click hold Restore and Delete forever, and so does the
 * pane. Shift-click and Cmd/Ctrl-click pick several, and the bar acts on
 * them; Select mode adds the checkboxes. On a phone a tap starts Select mode
 * with that row picked.
 */
export function ArchivePanel({ onRestore, onOpenDocuments, phoneHeaderSlot = null }: {
  onRestore: () => void;
  /** "Go to documents" on an empty Archive. */
  onOpenDocuments?: () => void;
  /** A phone's header row (the rail's), for the count and Select. */
  phoneHeaderSlot?: HTMLElement | null;
}) {
  const [documents, setDocuments] = useState<DocumentRow[] | null>(null);
  const [projects, setProjects] = useState<ArchiveEntry[]>([]);
  const [templates, setTemplates] = useState<ArchiveEntry[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [sort, setSort] = useState<ArchiveSort>({ key: "archived", dir: "desc" });
  const [filter, setFilter] = useState<ArchiveFilter>("all");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const lastPointerType = useRef("");
  const { confirm, dialog } = useConfirmDialog();
  const toast = useHomeToast();
  const router = useRouter();
  const phone = useHomePhone();

  useEffect(() => {
    let active = true;
    listArchivedDocuments().then((rows) => { if (active) setDocuments(rows); },
      (error: unknown) => { if (active) setError(unplannedFailureWords("Couldn\u2019t load your archive", error)); });
    // Projects live in Survey's Archive; a server without it has none.
    Promise.resolve().then(listArchivedSuiteProjects).then((rows) => {
      if (!active) return;
      setProjects(rows.map((row) => ({
        key: `project:${row.id}`,
        id: row.id,
        kind: "project",
        name: row.name,
        archivedAt: row.archivedAt,
        expiresAt: row.expiresAt,
        documentCount: row.documentCount,
      })));
    }, () => {});
    Promise.resolve().then(listArchivedTemplatesAction).then((rows) => {
      if (!active) return;
      setTemplates(rows.map((row) => ({ key: `template:${row.id}`, kind: "template", ...row })));
    }, () => {});
    return () => { active = false; };
  }, [attempt]);

  const entries = useMemo<ArchiveEntry[] | null>(() => documents
    ? [
      ...documents.map((row): ArchiveEntry => ({
        key: `document:${row.id}`, id: row.id, kind: "document", name: row.name, archivedAt: row.archived_at ?? null,
        updatedAt: row.updated_at, pages: row.pages, thumbnail: row.thumbnail,
      })),
      ...projects,
      ...templates,
    ]
    : null, [documents, projects, templates]);

  const search = query.trim().toLowerCase();
  const visible = useMemo(
    () => sortArchive(entries?.filter((entry) =>
      (filter === "all" || entry.kind === filter) && matchesSearch(entry.name, search)) ?? [], sort),
    [entries, filter, search, sort],
  );
  const visibleKeys = useMemo(() => visible.map(({ key }) => key), [visible]);
  const picked = visible.filter(({ key }) => selected.has(key));
  // One row picked is the previewed one; two or more bring the bar.
  const holding = selectMode || picked.length > 1;
  // On a phone, Back leaves Select mode before it leaves the page (KAL-931 P4).
  useBackLayer(phone && selectMode, exitSelectMode);

  // A row restored, deleted or searched away is no longer picked.
  useEffect(() => {
    setSelected((prev) => pruneSelection(prev, visibleKeys));
  }, [visibleKeys]);

  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
  }

  // Escape lets go; Cmd/Ctrl+A picks every shown row (KAL-931 D15), while
  // Archive is on screen and the key isn't meant for a field or a dialog.
  const mainRef = useRef<HTMLElement>(null);
  const visibleKeysRef = useRef(visibleKeys);
  // Before paint: a Cmd/Ctrl+A right as the rows show picks them.
  useLayoutEffect(() => {
    visibleKeysRef.current = visibleKeys;
  }, [visibleKeys]);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || keyIsForSomethingElse(event.target)) return;
      const main = mainRef.current;
      if (!main?.isConnected || main.closest("[aria-hidden='true'], [hidden], [inert]")) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "a") {
        if (!visibleKeysRef.current.length) return;
        event.preventDefault();
        setSelected(new Set(visibleKeysRef.current));
      } else if (event.key === "Escape" && holding) {
        setSelectMode(false);
        setSelected(new Set());
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [holding]);

  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(true);
  // The first row until one is picked, as Documents.
  const preview = visible.find(({ key }) => key === previewKey) ?? visible[0] ?? null;
  const showPreview = !phone && previewOpen && preview !== null;
  // While it loads the pane keeps its place, so the list never changes width.
  const holdsPane = !phone && previewOpen && !entries && !error;
  const [paneShown, paneLeaving] = useExitPresence(showPreview, PANEL_EXIT_MS);
  const [lastPreview, setLastPreview] = useState<ArchiveEntry | null>(null);
  if (showPreview && lastPreview !== preview) setLastPreview(preview);
  const rowMenu = useRowMenu<ArchiveEntry>();
  const menuRow = rowMenu.menu ? visible.find(({ key }) => key === rowMenu.menu?.row.key) ?? null : null;
  const menuRows = !menuRow ? [] : picked.length > 1 && selected.has(menuRow.key) ? picked : [menuRow];
  const [filterAt, setFilterAt] = useState<RowMenuAt | null>(null);
  const filterTouch = useRef(false);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  /** Puts restored things back in Archive (the toast's Undo). */
  async function archiveAgain(rows: ArchiveEntry[]) {
    let failed = 0;
    for (const row of rows) {
      const ok = row.kind === "template"
        ? await deleteTemplatesAction([row.id]).then((result) => result.ok && result.deleted === 1, () => false)
        : row.kind === "project"
        ? await archiveSuiteProject(row.id).then(() => true, () => false)
        : (await setDocumentArchived(row.id, true).catch(() => ({ ok: false as const }))).ok;
      if (!ok) failed += 1;
      else if (row.kind === "document") announceDocumentsArchived([row.id]);
    }
    onRestore();
    reload();
    if (failed) toast.show({ kind: "error", text: `Couldn’t put ${rows.length === 1 ? `“${rows[0].name}”` : countLabel(failed, "item")} back in Archive. Try again.` });
  }

  /** Restores, or deletes forever after a confirm, one row or many. */
  async function change(rows: ArchiveEntry[], remove: boolean) {
    if (!rows.length || busy) return;
    const one = rows.length === 1;
    const docs = rows.filter(({ kind }) => kind === "document");
    const nouns = new Set(rows.map(({ kind }) => kind));
    const noun = nouns.size === 1 ? rows[0].kind : "item";
    if (remove && nouns.has("project")) {
      toast.show({ text: PROJECT_FOREVER_IN_SURVEY });
      return;
    }
    if (remove && !await confirm({
      title: one ? `Delete “${rows[0].name}” forever?` : `Delete ${countLabel(rows.length, noun)} forever?`,
      message: docs.length
        ? `${one ? "Its" : "Their"} Nodes, photos, notes and recordings go too. This can’t be undone.`
        : `${one ? "Its" : "Their"} Categories go too. Nodes already placed keep their look. This can’t be undone.`,
      confirmLabel: "Delete forever",
      danger: true,
    })) return;
    setBusy(true);
    setError("");
    const done: ArchiveEntry[] = [];
    let failed = 0;
    let reason = "";
    let why: unknown;
    let refused = "";
    const broke = (error: unknown) => {
      why ??= error;
      return false;
    };
    try {
      if (remove) {
        // 100 at a time, as the action takes (KAL-931 D13).
        const chunks = docs.length ? await deleteWalkthroughsInChunks(docs.map(({ id }) => id)) : null;
        if (chunks?.reason) refused = chunks.reason;
        const gone = new Set(chunks?.deleted);
        for (const row of rows) {
          if (row.kind !== "template") continue;
          const result = await deleteTemplateForeverAction(row.id).catch((error: unknown) => ({ ok: broke(error) }));
          if (result.ok) gone.add(row.id);
        }
        done.push(...rows.filter(({ id }) => gone.has(id)));
        // An open tab of a document that is gone has nothing left to show.
        for (const row of done) {
          if (row.kind === "document") dispatchWalkthroughEvent("walkthrough.close", { walkthroughId: row.id });
        }
        failed = rows.length - done.length;
      } else {
        for (const row of rows) {
          const ok = row.kind === "template"
            ? await restoreTemplatesAction([row.id]).then((result) => {
              if (!result.ok) reason = result.reason;
              return result.ok;
            }, broke)
            : row.kind === "project"
            ? await restoreSuiteProject(row.id).then(() => true, broke)
            : await setDocumentArchived(row.id, false).then((result) => {
              if (!result.ok) reason = result.reason ?? reason;
              return result.ok;
            }, broke);
          if (ok) done.push(row);
          else failed += 1;
        }
      }
    } finally {
      setBusy(false);
    }
    const doneKeys = new Set(done.map(({ key }) => key));
    const notDone = `Couldn’t ${remove ? "delete" : "restore"} ${one ? `“${rows[0].name}”` : countLabel(failed, noun)}`;
    setDocuments((previous) => previous?.filter(({ id }) => !doneKeys.has(`document:${id}`)) ?? null);
    setProjects((previous) => previous.filter(({ key }) => !doneKeys.has(key)));
    setTemplates((previous) => previous.filter(({ key }) => !doneKeys.has(key)));
    if (!remove && done.length) {
      announceDocumentsRestored(done.filter(({ kind }) => kind === "document").map(({ id }) => id));
      onRestore();
    }
    if (failed === 0 && done.length === picked.length) exitSelectMode();
    toast.show({
      kind: failed && !isPlanLimit(reason) ? "error" : "ok",
      undo: !remove && done.length ? () => { void archiveAgain(done); } : undefined,
      many: done.length > 1,
      // The Free plan's own limit: trying again never works.
      action: failed && isPlanLimit(reason) && !purchaseUiHidden() && !done.length
        ? { label: "See plans", onClick: () => router.push(PLANS_HREF) } : undefined,
      text: failed && reason && (one || isPlanLimit(reason))
        ? `${done.length ? `Restored ${done.length}. ` : ""}${planLimitWords(reason)}`
        : one && !failed
        ? `${remove ? "Deleted" : "Restored"} “${rows[0].name}”`
        : failed && !done.length && (why || refused)
        ? refused ? failureWords(notDone, refused, { alwaysSay: true }) : unplannedFailureWords(notDone, why)
        : batchResultMessage(done.length, failed, remove
          ? { past: "deleted", verb: "delete", noun }
          : { past: "restored", verb: "restore", noun }),
    });
  }

  const onRowClick = (entry: ArchiveEntry) => (event: MouseEvent<HTMLButtonElement>) => {
    const tap = opensOnTap(event, lastPointerType.current);
    if (!selectMode && (phone || tap)) {
      // A phone row has no room for its buttons: a tap starts Select mode
      // with the row picked, as Survey's phone Archive does.
      setSelectMode(true);
      setSelected(new Set([entry.key]));
      anchor.current = entry.key;
      return;
    }
    // A desktop click picks as Documents' does; Select mode toggles.
    const next = nextSelection({
      order: visibleKeys,
      selected,
      anchor: anchor.current,
      id: entry.key,
      mode: selectionModeFromEvent(event, selectMode),
    });
    anchor.current = next.anchor;
    setSelected(next.selected);
    if (!selectMode && next.selected.has(entry.key)) {
      setPreviewKey(entry.key);
      setPreviewOpen(true);
    }
  };
  /** A right-click shows its row, unless it is one of several picks. */
  const onRowMenu = (entry: ArchiveEntry) => (event: MouseEvent<HTMLButtonElement>) => {
    if (phone || selectMode) return;
    event.preventDefault();
    if (!(picked.length > 1 && selected.has(entry.key))) {
      setSelected(new Set([entry.key]));
      anchor.current = entry.key;
      setPreviewKey(entry.key);
      setPreviewOpen(true);
    }
    const row = event.currentTarget;
    const box = row.getBoundingClientRect();
    // The keyboard's menu key comes with no pointer place.
    const byKey = event.button !== 2 && event.clientX === 0 && event.clientY === 0;
    rowMenu.open(entry, {
      ...(byKey ? { x: box.left + 280, y: box.top + box.height / 2 } : { x: event.clientX + 2, y: event.clientY + 2 }),
      touch: false,
      fromPointer: !byKey,
      // No trigger, so a second right-click on the row moves the menu.
    });
  };

  const everyPicked = allPicked(selected, visibleKeys);
  const onToggleAll = () => setSelected(toggleAll(selected, visibleKeys));
  const can = busy ? "Working…" : true;
  const foreverCan = busy ? "Working…" : picked.some(({ kind }) => kind === "project") ? PROJECT_FOREVER_IN_SURVEY : true;
  // Survey's Archive keeps Select on the count's line, as Documents does
  // (KAL-907 round 4): the same 24px box; a phone keeps its own row.
  const selectToggle = entries ? (
    <SelectToggle look="count" active={selectMode} disabled={!visible.length} onChange={(on) => (on ? setSelectMode(true) : exitSelectMode())} />
  ) : null;
  const headCount = holding
    ? `${picked.length} selected`
    : entries ? countLabel(visible.length, "item") : " ";
  const phoneHead = phone && phoneHeaderSlot !== null;
  const selectBar = holding ? (
    <SelectModeBar
      phone={phone}
      rowBar={phoneHead}
      count={picked.length}
      total={visibleKeys.length}
      allSelected={everyPicked}
      onToggleAll={onToggleAll}
      onExplain={(reason) => toast.show({ text: reason })}
      actions={[
        { key: "restore", label: "Restore", verb: "restore", icon: SELECT_ICONS.restore, can, run: () => void change(picked, false) },
        { key: "delete", label: "Delete forever", verb: "delete", icon: SELECT_ICONS.delete, danger: true, can: foreverCan, run: () => void change(picked, true) },
      ]}
    />
  ) : null;

  // Survey's type filter: a button that names what shows, and its Show menu.
  const filterButton = !entries?.length ? null : phone ? (
    <PhoneArchiveMenu filters={FILTERS} filter={filter} onFilter={setFilter} sort={sort} onSort={setSort} />
  ) : (
    <button
      type="button"
      data-testid="archive-filter"
      aria-haspopup="menu"
      aria-expanded={filterAt !== null}
      onPointerDown={(event) => { filterTouch.current = event.pointerType === "touch"; }}
      onClick={(event) => {
        const button = event.currentTarget;
        const box = button.getBoundingClientRect();
        setFilterAt((open) => (open ? null : { ...menuAtButton(button, filterTouch.current, FILTER_MENU_WIDTH), endX: undefined, x: box.left }));
      }}
      className={`${DOCUMENT_EXPORT} min-w-[92px] justify-start! gap-1.5`}
    >
      <HomeIcon name="filter" size={12} style={{ width: 12, height: 12 }} />
      <span className="truncate">{filter === "all" ? "All types" : FILTERS.find(({ id }) => id === filter)?.label}</span>
    </button>
  );

  const pane = (entry: ArchiveEntry, leaving = false) => (
    <ArchivePreviewPane
      entry={entry}
      kept={keptFor(entry)}
      urgent={isUrgent(entry)}
      busy={busy}
      leaving={leaving}
      deleteReason={entry.kind === "project" ? PROJECT_FOREVER_IN_SURVEY : null}
      onClose={() => setPreviewOpen(false)}
      onRestore={() => void change([entry], false)}
      onDelete={() => void change([entry], true)}
      onExplain={(reason) => toast.show({ text: reason })}
    />
  );

  return (
    <main ref={mainRef} data-home-docs="" className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--paper-deep)]"
      data-surface="home" data-surface-current="">
      {/* Survey's page head, the same on every Home page (KAL-907). */}
      {phoneHead && phoneHeaderSlot ? (
        <PhoneHeaderRow slot={phoneHeaderSlot} count={headCount} countTestId="archive-count">{selectToggle}</PhoneHeaderRow>
      ) : null}
      <header data-toast-chrome="" className={`${PAGE_HEAD} ${phoneHead ? PHONE_HEAD : "phone:flex-wrap phone:gap-3 phone:px-3"}`}>
        {phoneHead ? null : (
          <div className={`${PAGE_HEAD_TITLE} shrink-0`}>
            <h1 className={PAGE_TITLE}>Archive</h1>
            {/* Documents' count row: the count, Select, then Select mode's
                actions on the same line. */}
            <div className={`${PAGE_HEAD_COUNT} gap-2.5`} data-testid="archive-count-row">
              <span className="leading-[1.4]" data-testid="archive-count"><CountWords label={headCount} /></span>
              <span className="inline-flex items-center">
                {selectToggle}
                {selectBar}
              </span>
            </div>
          </div>
        )}
        {/* Nothing to search: a phone's head is the title's row alone (Survey). */}
        <div className={`${PAGE_HEAD_ACTIONS} ${phoneHead && entries?.length === 0 ? "hidden" : ""} ${phoneHead ? PHONE_HEAD_ACTIONS : "phone:w-full phone:flex-wrap"}`}>
          {phone ? null : filterButton}
          {/* On a phone the Select-mode actions take the search field's row. */}
          {phoneHead && selectMode ? selectBar : entries?.length === 0 ? null : <HomeSearchField shortcut label="Search archive" value={query} onChange={setQuery} />}
          {phone && !(phoneHead && selectMode) ? filterButton : null}
        </div>
      </header>
      <div
        className="flex min-h-0 flex-1 flex-col px-2 pb-2 phone:px-2.5 phone:pb-2.5 phone:pt-2"
        onPointerDownCapture={(event) => { lastPointerType.current = event.pointerType; }}
      >
        {/* One card down to the foot of the page: the list, its rows
            scrolling inside, and the preview pane, as Documents' card. */}
        <div
          className={`home-card-glide relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden ${PAGE_CARD}`}
          data-testid="archive-card"
          data-home-card=""
          data-preview={showPreview ? "open" : "closed"}
          style={phone ? undefined : { gridTemplateColumns: showPreview || holdsPane ? "minmax(0, 2.2fr) minmax(0, 1fr)" : "minmax(0, 1fr) minmax(0, 0fr)" }}
        >
        <div className={`home-ledger-scroll min-h-0 min-w-0 overflow-y-auto ${paneShown || holdsPane ? "border-r border-r-[var(--rule)]" : ""}`}>
          {!entries ? (
            error ? (
              <div role="alert" className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
                <p className="text-[13px] text-[var(--ink-soft)]">{error}</p>
                <TryAgainButton className={BUTTON_PRIMARY} onAgain={() => { setError(""); setAttempt((value) => value + 1); }} />
              </div>
            ) : (
              <ListRowsSkeleton rows={5} secondLine={false} label="Loading Archive…" className="[&_.sk-list-row]:px-3!" />
            )
          ) : entries.length === 0 ? (
            <div role="status">
              <HomeEmptyState
                top={96}
                icon="clock"
                line="Nothing in Archive"
                description="Documents and templates you delete wait here until you restore them or delete them forever. Projects wait 30 days."
                actionIcon="document"
                actionLabel={onOpenDocuments ? "Go to documents" : undefined}
                onAction={onOpenDocuments}
              />
            </div>
          ) : visible.length === 0 ? (
            <div role="status">
              <HomeEmptyState
                top={48}
                icon={search ? "search" : "filter"}
                line={search ? "No archived items match your search" : "No archived items of this type"}
                description={search ? searchedFor(query) : undefined}
                secondaryLabel={search ? "Clear search" : "Show all types"}
                onSecondary={() => (search ? setQuery("") : setFilter("all"))}
              />
            </div>
          ) : (
            <>
              {phone ? null : (
                <div role="presentation" className={`${LEDGER_HEAD} rounded-t-[10px] ${GRID}`}>
                  {selectMode ? (
                    <span className="-my-[7px] flex justify-center">
                      <SelectAllBox count={picked.length} total={visibleKeys.length} onToggleAll={onToggleAll} />
                    </span>
                  ) : <span />}
                  <span />
                  <span className="px-[14px]">
                    <SortHead label="Name" active={sort.key === "name"} dir={sort.dir}
                      onClick={() => setSort((now) => ({ key: "name", dir: now.key === "name" && now.dir === "asc" ? "desc" : "asc" }))} />
                  </span>
                  <span className="archive-col-type">Type</span>
                  <span className="archive-col-archived">
                    <SortHead label="Archived" active={sort.key === "archived"} dir={sort.dir}
                      onClick={() => setSort((now) => ({ key: "archived", dir: now.key === "archived" && now.dir === "desc" ? "asc" : "desc" }))} />
                  </span>
                  <span className="archive-col-days">Days remaining</span>
                  <span />
                </div>
              )}
              <ul className={phone ? "divide-y divide-[var(--rule)]" : ""} aria-label="Archived documents, projects and templates">
                {visible.map((entry) => {
                  const isPicked = selected.has(entry.key);
                  const project = entry.kind === "project";
                  const pick = {
                    type: "button" as const,
                    "data-archive-row": entry.id,
                    "data-archive-kind": entry.kind,
                    "aria-pressed": isPicked,
                    onClick: onRowClick(entry),
                    "data-held-menu": "",
                    onContextMenu: onRowMenu(entry),
                    onMouseDown: (event: MouseEvent) => { if (event.shiftKey || event.metaKey || event.ctrlKey) event.preventDefault(); },
                  };
                  const art = project || entry.kind === "template" ? <HomeIcon name={project ? "folder" : "template"} size={24} style={{ width: 24, height: 24 }} /> : (
                      <RowPictureHeight.Provider value={ROW_THUMB}>
                        <RowPictureMaxWidth.Provider value={46}>
                          <WalkthroughThumbnail walkthroughId={entry.id} thumbnail={entry.thumbnail} variant="row" />
                        </RowPictureMaxWidth.Provider>
                      </RowPictureHeight.Provider>
                    );
                  if (phone) {
                    return (
                      <li key={entry.key} style={{ background: isPicked ? "var(--bg-elev-3)" : undefined }}>
                        <button {...pick} className={PHONE_ROW}>
                          <span className="grid place-items-center">{selectMode ? <SelectCheckbox checked={isPicked} /> : null}</span>
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate font-bold text-[var(--ink)]" data-archive-name="">{entry.name}</span>
                            <span className="mt-1 text-[11px] leading-[1.35] text-[var(--ink-muted)]" data-archive-meta="">{archiveRowMeta(entry)}</span>
                          </span>
                          <span className="grid place-items-center text-[var(--ink-muted)]">{art}</span>
                        </button>
                      </li>
                    );
                  }
                  // The pane's row keeps its fill while no other is picked.
                  const filled = isPicked || (!selectMode && selected.size === 0 && entry.key === preview?.key);
                  return (
                    <li key={entry.key} data-filled={filled ? "true" : undefined} data-home-row="" className={`${LEDGER_ROW} ${GRID} group relative h-[51px] ${filled ? "bg-[var(--bg-elev-3)]" : ""}`}>
                      {/* The whole row picks; its More sits above it. */}
                      <button {...pick} aria-label={entry.name} className="absolute inset-0 cursor-pointer" />
                      <span className="pointer-events-none relative flex justify-center">{selectMode ? <SelectCheckbox checked={isPicked} /> : null}</span>
                      <span className="pointer-events-none relative flex justify-center text-[var(--ink-muted)]">
                        {art}
                      </span>
                      <span className="pointer-events-none relative flex min-w-0 items-center px-[14px]">
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-[var(--ink)]" data-archive-name="">{entry.name}</span>
                          <span className="archive-row-meta truncate text-[11px] text-[var(--ink-muted)]">{archiveRowMeta(entry)}</span>
                        </span>
                        {entry.documentCount ? <span className="ml-2 shrink-0 text-[11px] text-[var(--ink-muted)]">{countLabel(entry.documentCount, "Survey document")}</span> : null}
                      </span>
                      <span className="archive-col-type pointer-events-none relative text-[12px] text-[var(--ink-muted)]">{KIND_NAME[entry.kind]}</span>
                      <span className="archive-col-archived pointer-events-none relative text-[11px] tabular-nums text-[var(--ink)]">{fmtLongDate(entry.archivedAt) || "\u2014"}</span>
                      <span className="archive-col-days pointer-events-none relative text-[11px] tabular-nums" style={{ color: isUrgent(entry) ? "var(--danger-text)" : "var(--ink)" }}>{keptFor(entry)}</span>
                      <span className="relative flex justify-center">
                        <RowMoreButton name={entry.name} menuId={entry.key} open={rowMenu.menu?.row.key === entry.key} onOpen={(at) => rowMenu.open(entry, at)} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
        {showPreview ? pane(preview) : paneLeaving && lastPreview ? (
          <div inert aria-hidden="true" data-home-pane="" data-pane-leaving="" className="min-w-0 overflow-hidden">{pane(lastPreview, true)}</div>
        ) : holdsPane ? <ArchivePreviewSkeleton /> : null}
        </div>
      </div>
      <HomeRowMenu
        at={menuRow ? rowMenu.menu?.at ?? null : null}
        label={menuRows.length > 1 ? `Actions for ${menuRows.length} items` : `Actions for ${menuRow?.name ?? "item"}`}
        testId="archive-row-menu"
        items={[
          { key: "restore", label: "Restore", icon: SELECT_ICONS.restore, reason: busy ? "Working…" : null },
          {
            key: "delete",
            label: "Delete forever",
            icon: SELECT_ICONS.delete,
            danger: true,
            reason: busy ? "Working…" : menuRows.some(({ kind }) => kind === "project") ? PROJECT_FOREVER_IN_SURVEY : null,
          },
        ]}
        onClose={rowMenu.close}
        onExplain={(reason) => toast.show({ text: reason })}
        onPick={(key) => void change(menuRows, key === "delete")}
      />
      <HomeRowMenu
        at={filterAt}
        label="Show"
        width={FILTER_MENU_WIDTH}
        testId="archive-filter-menu"
        items={FILTERS.map(({ id, label }, index) => ({
          key: id,
          label,
          heading: index === 0 ? "Show" : undefined,
          icon: filter === id ? <HomeIcon name="check" /> : undefined,
          checked: filter === id,
        }))}
        onClose={() => setFilterAt(null)}
        onPick={(key) => setFilter(key as ArchiveFilter)}
      />
      {dialog}
      {toast.node}
    </main>
  );
}

function SortHead({ label, active, dir, onClick }: { label: string; active: boolean; dir: "asc" | "desc"; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Sort by ${label}`}
      aria-pressed={active}
      onClick={onClick}
      className={`${SORT_HEAD} -mx-1.5 px-1.5 pointer-coarse:min-h-11 phone:min-h-11`}
      style={{ color: active ? "var(--ink)" : "inherit" }}
    >
      {label}
      {active ? <span aria-hidden="true" className="whitespace-pre">{dir === "asc" ? " ↑" : " ↓"}</span> : null}
    </button>
  );
}

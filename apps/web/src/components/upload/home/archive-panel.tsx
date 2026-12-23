"use client";

import { useBackLayer } from "@/lib/back-layer";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { ListRowsSkeleton } from "@/components/skeleton/skeleton";
import { listArchivedDocuments, setDocumentArchived } from "@/app/actions/document-archive-actions";
import { listArchivedSuiteProjects, restoreSuiteProject } from "@/lib/suite/project-client";
import {
  BUTTON,
  BUTTON_DANGER,
  LEDGER_HEAD,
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
import { CountWords } from "./count-words";
import { PhoneHeaderRow } from "./phone-header";
import { opensOnTap, useHomePhone } from "./home-pointer";
import { useHomeToast } from "./home-toast";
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
import { Segment } from "./settings-controls-primitives";
import { announceDocumentsRestored } from "./use-document-actions";
import { deleteWalkthroughsInChunks } from "./delete-in-chunks";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import { matchesSearch } from "@/lib/search-match";

type DocumentRow = Awaited<ReturnType<typeof listArchivedDocuments>>[number];

/** One row of Archive: a Walkthru document, or a project in Survey's Archive. */
export type ArchiveEntry = {
  /** The row's own key: the kind and the id, as the two may share an id. */
  key: string;
  id: string;
  kind: "document" | "project";
  name: string;
  archivedAt: string | null;
  /** When Survey's sweep deletes it forever (projects only). */
  expiresAt?: string | null;
  /** The Survey documents that went with a project. */
  documentCount?: number;
};

export type ArchiveSort = { key: "archived" | "name"; dir: "asc" | "desc" };
export type ArchiveFilter = "all" | "document" | "project";

export const PROJECT_FOREVER_IN_SURVEY = "Delete a project forever in Survey";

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

/** The line under a row's name: kind, date archived, and the countdown. */
export function archiveRowMeta(entry: ArchiveEntry, now = Date.now()): string {
  const kind = entry.kind === "project"
    ? `Project${entry.documentCount ? ` · ${countLabel(entry.documentCount, "Survey document")}` : ""}`
    : "Document";
  const archived = fmtLongDate(entry.archivedAt);
  return [kind, archived ? `Archived ${archived}` : "", deletesInLabel(entry.expiresAt, now)].filter(Boolean).join(" · ");
}

const ROW = "flex min-h-11 flex-wrap items-center gap-2 px-3 py-1 text-[13px] pointer-coarse:min-h-[52px]";

/**
 * Home's Archive, built as Survey's (ArchiveScreen, KAL-932): your own
 * documents deleted from Documents, and your projects deleted from Home or
 * Survey (with their Survey documents), to restore. Each row says when it
 * was archived; a project says when Survey deletes it for good (Walkthru's
 * own documents wait until you delete them). Documents also delete forever
 * here; a project is deleted forever in Survey.
 *
 * On a desktop a click picks rows as Documents does (Shift-click a range,
 * Cmd/Ctrl-click one more) and the bar acts on them; Select mode adds the
 * checkboxes. On a phone a tap starts Select mode with that row picked.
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
  const phone = useHomePhone();

  useEffect(() => {
    let active = true;
    listArchivedDocuments().then((rows) => { if (active) setDocuments(rows); },
      () => { if (active) setError("Could not load Archive."); });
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
    return () => { active = false; };
  }, [attempt]);

  const entries = useMemo<ArchiveEntry[] | null>(() => documents
    ? [
      ...documents.map((row): ArchiveEntry => ({
        key: `document:${row.id}`, id: row.id, kind: "document", name: row.name, archivedAt: row.archived_at ?? null,
      })),
      ...projects,
    ]
    : null, [documents, projects]);

  const search = query.trim().toLowerCase();
  const visible = useMemo(
    () => sortArchive(entries?.filter((entry) =>
      (filter === "all" || entry.kind === filter) && matchesSearch(entry.name, search)) ?? [], sort),
    [entries, filter, search, sort],
  );
  const visibleKeys = useMemo(() => visible.map(({ key }) => key), [visible]);
  const picked = visible.filter(({ key }) => selected.has(key));
  const holding = selectMode || picked.length > 0;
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

  /** Restores, or deletes forever after a confirm, one row or many. */
  async function change(rows: ArchiveEntry[], remove: boolean) {
    if (!rows.length || busy) return;
    const one = rows.length === 1;
    const docs = rows.filter(({ kind }) => kind === "document");
    if (remove && rows.length !== docs.length) {
      toast.show({ text: PROJECT_FOREVER_IN_SURVEY });
      return;
    }
    if (remove && !await confirm({
      title: one ? `Delete “${rows[0].name}” forever?` : `Delete ${rows.length} documents forever?`,
      message: `${one ? "Its" : "Their"} Nodes, photos, notes and recordings go too. This can’t be undone.`,
      confirmLabel: "Delete forever",
      danger: true,
    })) return;
    setBusy(true);
    setError("");
    const done: ArchiveEntry[] = [];
    let failed = 0;
    try {
      if (remove) {
        // 100 at a time, as the action takes (KAL-931 D13).
        const { deleted } = await deleteWalkthroughsInChunks(rows.map(({ id }) => id));
        const gone = new Set(deleted);
        done.push(...rows.filter(({ id }) => gone.has(id)));
        failed = rows.length - done.length;
      } else {
        for (const row of rows) {
          const ok = row.kind === "project"
            ? await restoreSuiteProject(row.id).then(() => true, () => false)
            : (await setDocumentArchived(row.id, false).catch(() => ({ ok: false as const }))).ok;
          if (ok) done.push(row);
          else failed += 1;
        }
      }
    } finally {
      setBusy(false);
    }
    const doneKeys = new Set(done.map(({ key }) => key));
    setDocuments((previous) => previous?.filter(({ id }) => !doneKeys.has(`document:${id}`)) ?? null);
    setProjects((previous) => previous.filter(({ key }) => !doneKeys.has(key)));
    if (!remove && done.length) {
      announceDocumentsRestored(done.filter(({ kind }) => kind === "document").map(({ id }) => id));
      onRestore();
    }
    if (failed === 0 && done.length === picked.length) exitSelectMode();
    const noun = rows.every(({ kind }) => kind === "project") ? "project" : rows.every(({ kind }) => kind === "document") ? "document" : "item";
    toast.show({
      kind: failed ? "error" : "ok",
      text: one && !failed
        ? `${remove ? "Deleted" : "Restored"} “${rows[0].name}”`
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
  };

  const everyPicked = allPicked(selected, visibleKeys);
  const onToggleAll = () => setSelected(toggleAll(selected, visibleKeys));
  const can = busy ? "Working…" : true;
  const foreverCan = busy ? "Working…" : picked.some(({ kind }) => kind === "project") ? PROJECT_FOREVER_IN_SURVEY : true;
  // Survey's Archive keeps Select on the count's line, as Documents does
  // (KAL-907 round 4): the same 24px box; a phone keeps its own row.
  const selectToggle = entries?.length ? (
    <SelectToggle look="count" active={selectMode} onChange={(on) => (on ? setSelectMode(true) : exitSelectMode())} />
  ) : null;
  const docCount = documents?.length ?? 0;
  const projectCount = projects.length;
  const countText = !entries
    ? " "
    : [
      docCount || projectCount ? countLabel(docCount, "document") : "0 items",
      projectCount ? countLabel(projectCount, "project") : "",
    ].filter(Boolean).join(", ");
  const headCount = selectMode ? `${picked.length} selected` : countText;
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
        { key: "delete", label: "Delete forever…", verb: "delete", icon: SELECT_ICONS.delete, danger: true, can: foreverCan, run: () => void change(picked, true) },
      ]}
    />
  ) : null;

  return (
    <main ref={mainRef} className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--paper-deep)]"
      data-surface="home" data-surface-current="">
      {/* Survey's page head, the same on every Home page (KAL-907). */}
      {phoneHead && phoneHeaderSlot ? (
        <PhoneHeaderRow slot={phoneHeaderSlot} count={headCount} countTestId="archive-count">{selectToggle}</PhoneHeaderRow>
      ) : null}
      <header className={`${PAGE_HEAD} ${phoneHead ? PHONE_HEAD : "phone:flex-wrap phone:gap-3 phone:px-3"}`}>
        {phoneHead ? null : (
          <div className={`${PAGE_HEAD_TITLE} shrink-0`}>
            <h1 className={PAGE_TITLE}>Archive</h1>
            {/* Documents' count row: the count, Select, then Select mode's
                actions on the same line. */}
            <div className={`${PAGE_HEAD_COUNT} gap-2.5`} data-testid="archive-count-row">
              <span className="leading-[1.4]" data-testid="archive-count"><CountWords label={headCount} /></span>
              <span className="inline-flex items-center">
                {selectToggle}
                {selectBar ? <span className="ml-2 inline-flex items-center">{selectBar}</span> : null}
              </span>
            </div>
          </div>
        )}
        <div className={`${PAGE_HEAD_ACTIONS} ${phoneHead ? PHONE_HEAD_ACTIONS : "phone:w-full phone:flex-wrap"}`}>
          {/* On a phone the Select-mode actions take the search field's row. */}
          {phoneHead && selectMode ? selectBar : entries?.length === 0 ? null : <HomeSearchField shortcut label="Search archive" value={query} onChange={setQuery} />}
        </div>
      </header>
      {projectCount ? (
        // Survey's Archive filter: everything, or one kind.
        <div className="px-[18px] pb-2 phone:px-2 phone:pb-0 phone:pt-2" data-testid="archive-filter">
          <Segment<ArchiveFilter>
            value={filter}
            onChange={setFilter}
            options={[{ id: "all", label: "All" }, { id: "document", label: "Documents" }, { id: "project", label: "Projects" }]}
          />
        </div>
      ) : null}
      <div
        className="flex min-h-0 flex-1 flex-col px-2 pb-2 phone:pt-2"
        onPointerDownCapture={(event) => { lastPointerType.current = event.pointerType; }}
      >
        {/* One card down to the foot of the page, its rows scrolling inside. */}
        <div className={`${PAGE_CARD} min-h-0 flex-1 overflow-y-auto`} data-testid="archive-card">
          {!entries ? (
            error ? (
              <div role="alert" className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
                <p className="text-[13px] text-[var(--ink-soft)]">{error}</p>
                <button type="button" className={BUTTON} onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</button>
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
                description="Documents and projects you delete wait here, so you can restore them."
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
                line={search ? "No archived items match your search" : "Nothing of this kind in Archive"}
                secondaryLabel={search ? "Clear search" : "Show everything"}
                onSecondary={() => { setQuery(""); setFilter("all"); }}
              />
            </div>
          ) : (
            <>
              <div role="presentation" className={`${LEDGER_HEAD} flex items-center gap-2.5 rounded-t-[10px] px-3`}>
                {selectMode ? (
                  <span className="-mx-[7px] -my-[7px] flex pointer-coarse:-mx-[15px]">
                    <SelectAllBox count={picked.length} total={visibleKeys.length} onToggleAll={onToggleAll} />
                  </span>
                ) : null}
                <SortHead label="Name" active={sort.key === "name"} dir={sort.dir}
                  onClick={() => setSort((now) => ({ key: "name", dir: now.key === "name" && now.dir === "asc" ? "desc" : "asc" }))} />
                <span className="ml-auto">
                  <SortHead label="Archived" active={sort.key === "archived"} dir={sort.dir}
                    onClick={() => setSort((now) => ({ key: "archived", dir: now.key === "archived" && now.dir === "desc" ? "asc" : "desc" }))} />
                </span>
              </div>
              <ul className="divide-y divide-[var(--rule)]" aria-label="Archived documents and projects">
                {visible.map((entry) => {
                  const isPicked = selected.has(entry.key);
                  const project = entry.kind === "project";
                  return (
                    <li key={entry.key} className={ROW} style={{ background: isPicked ? "var(--bg-elev-3)" : undefined }}>
                      <button
                        type="button"
                        data-archive-row={entry.id}
                        data-archive-kind={entry.kind}
                        aria-pressed={isPicked}
                        onClick={onRowClick(entry)}
                        onMouseDown={(event) => { if (event.shiftKey || event.metaKey || event.ctrlKey) event.preventDefault(); }}
                        className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-1 text-left"
                      >
                        {selectMode ? <SelectCheckbox checked={isPicked} /> : null}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="break-words font-medium text-[var(--ink)]" data-archive-name="">{entry.name}</span>
                          <span className="text-[12px] leading-[1.4] text-[var(--ink-muted)]" data-archive-meta="">{archiveRowMeta(entry)}</span>
                        </span>
                      </button>
                      {selectMode || phone ? null : (
                        <>
                          <button type="button" className={BUTTON} disabled={busy} onClick={() => void change([entry], false)}>Restore</button>
                          <button
                            type="button"
                            className={project ? `${BUTTON} border-[var(--border-1)]! text-[var(--disabled-ink)]! cursor-not-allowed!` : BUTTON_DANGER}
                            disabled={busy && !project}
                            aria-disabled={project || undefined}
                            data-tip={project ? PROJECT_FOREVER_IN_SURVEY : undefined}
                            onClick={() => {
                              if (project) toast.show({ text: PROJECT_FOREVER_IN_SURVEY });
                              else void change([entry], true);
                            }}
                          >
                            Delete forever…
                          </button>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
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

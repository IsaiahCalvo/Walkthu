"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { ListRowsSkeleton } from "@/components/skeleton/skeleton";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { listArchivedDocuments, setDocumentArchived } from "@/app/actions/document-archive-actions";
import {
  BUTTON,
  BUTTON_DANGER,
  LEDGER_HEAD,
  PAGE_CARD,
  PAGE_COUNT,
  PAGE_HEAD,
  PAGE_HEAD_ACTIONS,
  PAGE_HEAD_COUNT,
  PAGE_TITLE,
  buttonClass,
} from "./home-control-classes";
import { HomeSearchField } from "./home-search-field";
import { useHomePhone } from "./home-pointer";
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

type Entry = Awaited<ReturnType<typeof listArchivedDocuments>>[number];
export type ArchiveSort = { key: "archived" | "name"; dir: "asc" | "desc" };

/** Archive's rows in the order picked: the server sends newest archived
 * first; Name sorts A to Z or back. */
export function sortArchive<T extends { name: string }>(entries: readonly T[], sort: ArchiveSort): T[] {
  const rows = [...entries];
  if (sort.key === "name") {
    rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
    return sort.dir === "asc" ? rows : rows.reverse();
  }
  return sort.dir === "desc" ? rows : rows.reverse();
}

const ROW = "flex min-h-11 flex-wrap items-center gap-2 px-3 py-2 text-[13px] pointer-coarse:min-h-[52px]";

/**
 * Home's Archive, built as Survey's (ArchiveScreen, KAL-932): your own
 * documents deleted from Documents, to restore or delete forever. Select
 * mode picks several (All, Shift-click a range) to restore or delete at
 * once, and a toast counts what worked. On a phone a tap on a row starts
 * Select mode with that row picked.
 */
export function ArchivePanel({ onRestore }: { onRestore: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [sort, setSort] = useState<ArchiveSort>({ key: "archived", dir: "desc" });
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();
  const toast = useHomeToast();
  const phone = useHomePhone();

  useEffect(() => {
    let active = true;
    listArchivedDocuments().then((rows) => { if (active) setEntries(rows); },
      () => { if (active) setError("Could not load Archive."); });
    return () => { active = false; };
  }, [attempt]);

  const search = query.trim().toLowerCase();
  const visible = useMemo(
    () => sortArchive(entries?.filter(({ name }) => name.toLowerCase().includes(search)) ?? [], sort),
    [entries, search, sort],
  );
  const visibleIds = useMemo(() => visible.map(({ id }) => id), [visible]);
  const picked = visible.filter(({ id }) => selected.has(id));

  // A row restored, deleted or searched away is no longer picked.
  useEffect(() => {
    setSelected((prev) => pruneSelection(prev, visibleIds));
  }, [visibleIds]);

  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
  }

  useEffect(() => {
    if (!selectMode) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || keyIsForSomethingElse(event.target)) return;
      if (event.key === "Escape") {
        setSelectMode(false);
        setSelected(new Set());
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectMode]);

  /** Restores, or deletes forever after a confirm, one row or many. */
  async function change(rows: Entry[], remove: boolean) {
    if (!rows.length || busy) return;
    const one = rows.length === 1;
    if (remove && !await confirm({
      title: one ? `Delete “${rows[0].name}” forever?` : `Delete ${rows.length} documents forever?`,
      message: `${one ? "Its" : "Their"} Nodes, photos, notes and recordings go too. This can’t be undone.`,
      confirmLabel: "Delete forever",
      danger: true,
    })) return;
    setBusy(true);
    setError("");
    const done: Entry[] = [];
    let failed = 0;
    try {
      if (remove) {
        const result = await deleteWalkthroughsAction(rows.map(({ id }) => id)).catch(() => ({ ok: false as const }));
        if (result.ok) done.push(...rows);
        else failed = rows.length;
      } else {
        for (const row of rows) {
          const result = await setDocumentArchived(row.id, false).catch(() => ({ ok: false as const }));
          if (result.ok) done.push(row);
          else failed += 1;
        }
      }
    } finally {
      setBusy(false);
    }
    const doneIds = new Set(done.map(({ id }) => id));
    setEntries((previous) => previous?.filter(({ id }) => !doneIds.has(id)) ?? null);
    if (!remove && done.length) onRestore();
    if (selectMode && failed === 0 && done.length === picked.length) exitSelectMode();
    toast.show({
      kind: failed ? "error" : "ok",
      text: one && !failed
        ? `${remove ? "Deleted" : "Restored"} “${rows[0].name}”`
        : batchResultMessage(done.length, failed, remove
          ? { past: "deleted", verb: "delete" }
          : { past: "restored", verb: "restore" }),
    });
  }

  const onRowClick = (entry: Entry) => (event: MouseEvent<HTMLButtonElement>) => {
    if (!selectMode) {
      // A phone row has no room for two buttons: a tap starts Select mode
      // with the row picked, as Survey's phone Archive does.
      setSelectMode(true);
      setSelected(new Set([entry.id]));
      anchor.current = entry.id;
      return;
    }
    const next = nextSelection({
      order: visibleIds,
      selected,
      anchor: anchor.current,
      id: entry.id,
      mode: selectionModeFromEvent(event, true),
    });
    anchor.current = next.anchor;
    setSelected(next.selected);
  };

  const everyPicked = allPicked(selected, visibleIds);
  const onToggleAll = () => setSelected(toggleAll(selected, visibleIds));
  const can = busy ? "Working…" : true;
  const selectToggle = entries?.length ? (
    <SelectToggle active={selectMode} onChange={(on) => (on ? setSelectMode(true) : exitSelectMode())} />
  ) : null;

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--paper-deep)]"
      data-surface="home" data-surface-current="">
      {/* Survey's page head, the same on every Home page (KAL-907). */}
      <header className={`${PAGE_HEAD} max-sm:flex-wrap max-sm:gap-3 max-sm:px-3`}>
        <div className="min-w-0 shrink-0">
          <h1 className={PAGE_TITLE}>Archive</h1>
          <p className={PAGE_HEAD_COUNT} data-testid="archive-count">
            {entries ? `${entries.length} document${entries.length === 1 ? "" : "s"}` : " "}
          </p>
        </div>
        <div className={`${PAGE_HEAD_ACTIONS} max-sm:w-full`}>
          {/* On a phone the Select-mode actions take the search field's
              row, and Done stays first in it (Survey's hub head). */}
          {phone && selectMode ? null : <HomeSearchField label="Search archive" value={query} onChange={setQuery} />}
          {phone ? selectToggle : null}
          {selectMode ? (
            <SelectModeBar
              phone={phone}
              count={picked.length}
              total={visibleIds.length}
              allSelected={everyPicked}
              onToggleAll={onToggleAll}
              onExplain={(reason) => toast.show({ text: reason })}
              actions={[
                { key: "restore", label: "Restore", verb: "restore", icon: SELECT_ICONS.restore, can, run: () => void change(picked, false) },
                { key: "delete", label: "Delete forever", verb: "delete", icon: SELECT_ICONS.delete, danger: true, can, run: () => void change(picked, true) },
              ]}
            />
          ) : null}
          {phone ? null : selectToggle}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 max-sm:px-0">
        <div className={`${PAGE_CARD} max-sm:rounded-none max-sm:border-x-0`}>
          {!entries ? (
            error ? (
              <div role="alert" className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
                <p className="text-[13px] text-[var(--ink-soft)]">{error}</p>
                <button type="button" className={BUTTON} onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</button>
              </div>
            ) : (
              <ListRowsSkeleton rows={5} secondLine={false} label="Loading Archive…" />
            )
          ) : entries.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-4 py-12 text-center">
              <p className="text-[13px] font-semibold text-[var(--ink)]" role="status">Nothing in Archive</p>
              <p className={PAGE_COUNT}>Documents you delete from Documents wait here, so you can restore them.</p>
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-4 py-12 text-center">
              <p className="text-[13px] font-semibold text-[var(--ink)]" role="status">No archived documents match.</p>
              <p className={PAGE_COUNT}>No document in Archive has &ldquo;{query.trim()}&rdquo; in its name.</p>
              <button type="button" className={buttonClass("ghost")} onClick={() => setQuery("")}>Clear search</button>
            </div>
          ) : (
            <>
              <div role="presentation" className={`${LEDGER_HEAD} flex items-center gap-2 rounded-t-[10px] px-3`}>
                {selectMode ? (
                  <span className="-my-[7px] flex">
                    <SelectAllBox count={picked.length} total={visibleIds.length} onToggleAll={onToggleAll} />
                  </span>
                ) : null}
                <SortHead label="Name" active={sort.key === "name"} dir={sort.dir}
                  onClick={() => setSort((now) => ({ key: "name", dir: now.key === "name" && now.dir === "asc" ? "desc" : "asc" }))} />
                <span className="ml-auto">
                  <SortHead label="Archived" active={sort.key === "archived"} dir={sort.dir}
                    onClick={() => setSort((now) => ({ key: "archived", dir: now.key === "archived" && now.dir === "desc" ? "asc" : "desc" }))} />
                </span>
              </div>
              <ul className="divide-y divide-[var(--rule)]" aria-label="Archived documents">
                {visible.map((entry) => {
                  const isPicked = selected.has(entry.id);
                  return (
                    <li key={entry.id} className={ROW} style={{ background: isPicked ? "var(--bg-elev-3)" : undefined }}>
                      {selectMode || phone ? (
                        <button
                          type="button"
                          data-archive-row={entry.id}
                          aria-pressed={selectMode ? isPicked : undefined}
                          onClick={onRowClick(entry)}
                          className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          {selectMode ? <SelectCheckbox checked={isPicked} /> : null}
                          <span className="min-w-0 flex-1 break-words">{entry.name}</span>
                        </button>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 break-words" data-archive-row={entry.id}>{entry.name}</span>
                          <button type="button" className={BUTTON} disabled={busy} onClick={() => void change([entry], false)}>Restore</button>
                          <button type="button" className={BUTTON_DANGER} disabled={busy} onClick={() => void change([entry], true)}>Delete forever</button>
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
      data-plain-states=""
      aria-label={`Sort by ${label}`}
      aria-pressed={active}
      onClick={onClick}
      className="flex min-h-7 cursor-pointer select-none items-center whitespace-nowrap pointer-coarse:min-h-11"
      style={{ color: active ? "var(--ink)" : "inherit" }}
    >
      {label}
      {active ? <span aria-hidden="true">{dir === "asc" ? " ↑" : " ↓"}</span> : null}
    </button>
  );
}

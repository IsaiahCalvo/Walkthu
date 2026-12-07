"use client";

import { useEffect, useState } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { listArchivedDocuments, setDocumentArchived } from "@/app/actions/document-archive-actions";
import { BUTTON, BUTTON_DANGER, FIELD, PAGE_CARD, PAGE_COUNT, PAGE_TITLE } from "./home-control-classes";

type Entry = Awaited<ReturnType<typeof listArchivedDocuments>>[number];

export function ArchivePanel({ onRestore }: { onRestore: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { confirm, dialog } = useConfirmDialog();
  useEffect(() => {
    let active = true;
    listArchivedDocuments().then((rows) => { if (active) setEntries(rows); },
      () => { if (active) setError("Could not load Archive."); });
    return () => { active = false; };
  }, [attempt]);

  async function change(entry: Entry, remove: boolean) {
    if (remove && !await confirm({
      title: `Delete “${entry.name}” permanently?`,
      message: "Its nodes, photos, notes and recordings will be removed.",
      confirmLabel: "Delete permanently",
      danger: true,
    })) return;
    setBusy(true);
    setError("");
    try {
      const result = remove ? await deleteWalkthroughsAction([entry.id]) : await setDocumentArchived(entry.id, false);
      if (!result.ok) throw new Error("Archive update failed.");
      setEntries((previous) => previous?.filter(({ id }) => id !== entry.id) ?? null);
      if (!remove) onRestore();
    } catch {
      setError(remove ? "Could not delete the document." : "Could not restore the document.");
    } finally {
      setBusy(false);
    }
  }

  const search = query.trim().toLowerCase();
  const visible = entries?.filter(({ name }) => name.toLowerCase().includes(search)) ?? [];
  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--paper-deep)] px-[18px] py-4"
      data-surface="home" data-surface-current="">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className={PAGE_TITLE}>Archive</h1>
        <label className="relative w-56 max-sm:w-full">
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
            className="pointer-events-none absolute left-2.5 top-1/2 size-[13px] -translate-y-1/2 text-[var(--ink-muted)]">
            <circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" strokeLinecap="round" />
          </svg>
          <input type="search" aria-label="Search archive" placeholder="Search archive…" value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={`${FIELD} h-7 w-full rounded-[6px] bg-[var(--paper)] pl-[30px] pr-2 text-xs max-sm:min-h-11 max-sm:text-sm pointer-coarse:min-h-11`} />
        </label>
      </header>
      {error && <p role="alert" className="my-3 text-sm text-[var(--danger-text)]">{error}</p>}
      {!entries && (error ? <button className={BUTTON} onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</button> :
        <p role="status" className={PAGE_COUNT}>Loading Archive…</p>)}
      {entries && <div className={`mt-3 ${PAGE_CARD}`}>
        {visible.length ? <ul className="divide-y divide-[var(--rule)]">
          {visible.map((entry) => <li key={entry.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="min-w-0 flex-1 break-words">{entry.name}</span>
            <button className={BUTTON} disabled={busy} onClick={() => void change(entry, false)}>Restore</button>
            <button className={BUTTON_DANGER} disabled={busy} onClick={() => void change(entry, true)}>Delete permanently</button>
          </li>)}
        </ul> : <p className="px-4 py-12 text-center text-sm font-semibold" role="status">{entries.length ? "No archived documents match." : "Nothing in Archive"}</p>}
      </div>}
      {dialog}
    </main>
  );
}

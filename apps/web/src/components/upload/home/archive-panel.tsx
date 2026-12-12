"use client";

import { useEffect, useState } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { listArchivedDocuments, setDocumentArchived } from "@/app/actions/document-archive-actions";
import { BUTTON, BUTTON_DANGER, PAGE_CARD, PAGE_COUNT, PAGE_HEAD, PAGE_HEAD_ACTIONS, PAGE_HEAD_TITLE, PAGE_HEAD_COUNT, PAGE_TITLE } from "./home-control-classes";
import { HomeSearchField } from "./home-search-field";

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
    <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--paper-deep)]"
      data-surface="home" data-surface-current="">
      {/* Survey's page head, the same on every Home page (KAL-907). */}
      <header className={`${PAGE_HEAD} max-sm:flex-wrap max-sm:gap-3 max-sm:px-3`}>
        <div className={`${PAGE_HEAD_TITLE} shrink-0`}>
          <h1 className={PAGE_TITLE}>Archive</h1>
          <p className={PAGE_HEAD_COUNT} data-testid="archive-count">
            {entries ? `${entries.length} document${entries.length === 1 ? "" : "s"}` : "\u00a0"}
          </p>
        </div>
        <div className={`${PAGE_HEAD_ACTIONS} max-sm:w-full`}>
          <HomeSearchField label="Search archive" value={query} onChange={setQuery} />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 max-sm:px-0">
      {error && <p role="alert" className="mx-2.5 my-3 text-sm text-[var(--danger-text)]">{error}</p>}
      {!entries && (error ? <button className={BUTTON} onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</button> :
        <p role="status" className={`px-2.5 ${PAGE_COUNT}`}>Loading Archive…</p>)}
      {entries && <div className={PAGE_CARD}>
        {visible.length ? <ul className="divide-y divide-[var(--rule)]">
          {visible.map((entry) => <li key={entry.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="min-w-0 flex-1 break-words">{entry.name}</span>
            <button className={BUTTON} disabled={busy} onClick={() => void change(entry, false)}>Restore</button>
            <button className={BUTTON_DANGER} disabled={busy} onClick={() => void change(entry, true)}>Delete permanently</button>
          </li>)}
        </ul> : <p className="px-4 py-12 text-center text-sm font-semibold" role="status">{entries.length ? "No archived documents match." : "Nothing in Archive"}</p>}
      </div>}
      </div>
      {dialog}
    </main>
  );
}

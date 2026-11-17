"use client";

import { useEffect, useState } from "react";
import { MicrosoftCodeBox } from "@/components/upload/microsoft-code-box";
import { timeAgo } from "@/lib/time-ago";
import type { NodeSheetSync } from "./use-node-sheet-sync";

export { syncSummaryLines } from "./use-node-sheet-sync";

function syncedAgo(at: string | null, now: number): string {
  // The clock ticks every 30s, so a sync that just landed can be newer than it.
  return at ? `Synced ${timeAgo(at, Math.max(now, Date.parse(at) || 0))}` : "";
}

/**
 * Sync node list with Excel (Nightly flag `onedrive`, KAL-644 slice 4): one
 * live workbook per walkthrough in OneDrive › Walkthru. Node, Location and
 * Notes changed in Excel come in; everything else is written from Walkthru.
 * It keeps in step on its own while the walk is open (KAL-756); the work
 * lives in useNodeSheetSync, which stays on while the menu is shut.
 */
export function SyncNodeListWithExcel({ sheet }: { sheet: NodeSheetSync }) {
  const { link, state, live } = sheet;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(clock);
  }, []);

  if (link === undefined) return null;

  const busy = state.kind === "busy";
  const small =
    "shrink-0 cursor-pointer rounded px-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] active:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60";
  const item =
    "flex h-9 w-full items-center gap-2 rounded px-2 text-left text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] disabled:cursor-progress disabled:opacity-60";

  return (
    <div className="text-xs">
      <button type="button" role="menuitem" disabled={busy} aria-busy={busy} onClick={() => void sheet.run(!link)} className={item}>
        <SheetIcon className="h-4 w-4 shrink-0" />
        {link ? "Sync node list with Excel" : "Make a live Excel node list"}
      </button>
      {link ? (
        // Several short lines, as for Save back: the menu is narrow.
        <div className="grid gap-0.5 px-2 pb-1 text-[var(--text-muted)]">
          {link.webUrl ? (
            <a href={link.webUrl} target="_blank" rel="noreferrer" className="min-w-0 cursor-pointer truncate underline transition-colors hover:text-[var(--text-primary)] active:text-[var(--accent)]">
              {link.name}
            </a>
          ) : (
            <span className="min-w-0 truncate">{link.name}</span>
          )}
          <span className="min-w-0 truncate">
            {syncedAgo(link.lastSyncedAt, now) || "Not synced yet"}. {live ? "Syncs on its own." : "Syncs when you press it."}
          </span>
          {/* Buttons on a row of their own: beside the words they pushed Stop syncing out of the menu. */}
          <div className="-mx-1 flex items-center gap-1">
            <button type="button" disabled={busy} onClick={() => sheet.setLive(!live)} className={small}>
              {live ? "Turn off" : "Turn on"}
            </button>
            <button type="button" disabled={busy} onClick={() => void sheet.stop()} className={small}>
              Stop syncing
            </button>
          </div>
        </div>
      ) : null}
      {state.kind === "busy" ? <p className="px-2 pb-1 text-[var(--text-muted)]">{state.text}</p> : null}
      {state.kind === "error" ? (
        <p role="alert" className="px-2 pb-1 text-[var(--danger-text)]">
          {state.text}
        </p>
      ) : null}
      {state.kind === "busy" && state.connecting ? <MicrosoftCodeBox onDone={() => undefined} /> : null}
      {state.kind === "error" && state.connect ? <MicrosoftCodeBox onDone={() => void sheet.run(!link)} /> : null}
      {state.kind === "done" ? (
        <ul className="grid gap-0.5 px-2 pb-1 text-[var(--text-muted)]">
          {state.lines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function SheetIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 10h16M4 15h16M10 4v16" />
    </svg>
  );
}

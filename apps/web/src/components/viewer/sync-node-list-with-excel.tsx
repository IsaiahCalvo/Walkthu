"use client";

import { useEffect, useState } from "react";
import { MicrosoftCodeBox } from "@/components/upload/microsoft-code-box";
import { timeAgo } from "@/lib/time-ago";
import { safeHttpsUrl } from "@/lib/safe-https-url";
import { lateWindow } from "@/components/late-window";
import type { NodeSheetSync } from "./use-node-sheet-sync";
import { FolderRowIcon, SHARE_MENU_DETAIL } from "./share-menu-icons";

const SaveDialog = lateWindow(() => import("@/components/upload/onedrive-save-dialog").then((module) => module.OneDriveSaveDialog), "Couldn’t open OneDrive");

export { syncSummaryLines } from "./use-node-sheet-sync";

function syncedAgo(at: string | null, now: number): string {
  // The clock ticks every 30s, so a sync that just landed can be newer than it.
  return at ? `Synced ${timeAgo(at, Math.max(now, Date.parse(at) || 0))}` : "";
}

/**
 * Sync node list with Excel (flag `onedrive`, KAL-644 slice 4): one
 * live workbook per walkthrough in OneDrive › Walkthru. Node, Location and
 * Notes changed in Excel come in; everything else is written from Walkthru.
 * It keeps in step on its own while the walk is open (KAL-756); the work
 * lives in useNodeSheetSync, which stays on while the menu is shut.
 */
export function SyncNodeListWithExcel({ sheet, title }: { sheet: NodeSheetSync; title?: string }) {
  const { link, state, live } = sheet;
  const [choose, setChoose] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(clock);
  }, []);

  if (link === undefined) return null;

  const workbookUrl = safeHttpsUrl(link?.webUrl);
  const busy = state.kind === "busy";
  const small =
    "shrink-0 cursor-pointer rounded px-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] active:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60";
  const item =
    "menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60";

  return (
    <div className="text-xs">
      <button type="button" role="menuitem" disabled={busy} aria-busy={busy} onClick={() => void sheet.run(!link)} className={item}>
        <SheetIcon className="h-4 w-4 shrink-0" />
        {link ? "Sync node list with Excel" : "Make a live Excel node list"}
      </button>
      {!link && title ? (
        <button type="button" role="menuitem" disabled={busy || choose} className={item} onClick={() => setChoose(true)}>
          <FolderRowIcon /> Choose a location for live Excel
        </button>
      ) : null}
      {choose && title ? (
        <SaveDialog heading="Create a live Excel workbook" formats={[{ value: "xlsx", label: "Excel", name: `${title} - nodes.xlsx` }]}
          saveFile={sheet.chooseDestination} onSaved={() => undefined} onClose={() => setChoose(false)} />
      ) : null}
      {link ? (
        // Several short lines, as for Save back: the menu is narrow.
        <div className={`${SHARE_MENU_DETAIL} grid gap-0.5 text-[var(--text-muted)]`}>
          {workbookUrl ? (
            <a href={workbookUrl} target="_blank" rel="noreferrer" className="min-w-0 cursor-pointer truncate underline transition-colors hover:text-[var(--text-primary)] active:text-[var(--accent)]">
              {link.name}
            </a>
          ) : (
            <span className="min-w-0 truncate">{link.name}</span>
          )}
          <span className="min-w-0">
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
      {state.kind === "busy" ? <p className={`${SHARE_MENU_DETAIL} text-[var(--text-muted)]`}>{state.text}</p> : null}
      {state.kind === "error" ? (
        <p role="alert" className={`${SHARE_MENU_DETAIL} text-[var(--danger-text)]`}>
          {state.text}
        </p>
      ) : null}
      {state.kind === "busy" && state.connecting ? (
        <div className={SHARE_MENU_DETAIL}>
          <button type="button" onClick={sheet.cancelSignIn} className={small}>
            Cancel
          </button>
          <MicrosoftCodeBox onDone={() => undefined} />
        </div>
      ) : null}
      {state.kind === "error" && state.connect ? <div className={SHARE_MENU_DETAIL}><MicrosoftCodeBox onDone={() => void sheet.afterSignIn(!link)} /></div> : null}
      {state.kind === "done" ? (
        <ul className={`${SHARE_MENU_DETAIL} grid gap-0.5 text-[var(--text-muted)]`}>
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
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon="sheet">
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 10h16M4 15h16M10 4v16" />
    </svg>
  );
}

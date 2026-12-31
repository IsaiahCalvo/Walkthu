"use client";

import { useEffect, useState } from "react";
import { MicrosoftCodeBox } from "@/components/upload/microsoft-code-box";
import { timeAgo } from "@/lib/time-ago";
import { safeHttpsUrl } from "@/lib/safe-https-url";
import { lateWindow } from "@/components/late-window";
import type { NodeSheetSync } from "./use-node-sheet-sync";
import { ExcelRowIcon, SHARE_MENU_ACTION as small, SHARE_MENU_ACTIONS, SHARE_MENU_DETAIL, ShareRowWords } from "./share-menu-icons";

const SaveDialog = lateWindow(() => import("@/components/upload/onedrive-save-dialog").then((module) => module.OneDriveSaveDialog), "Couldn’t open OneDrive");

export { syncSummaryLines } from "./use-node-sheet-sync";

function syncedAgo(at: string | null, now: number): string {
  // The clock ticks every 30s, so a sync that just landed can be newer than it.
  return at ? `Synced ${timeAgo(at, Math.max(now, Date.parse(at) || 0))}` : "";
}

/**
 * Sync Excel workbook, the name Plot uses too (KAL-1071; flag `onedrive`, KAL-644 slice 4): one
 * live workbook per walkthrough, in the OneDrive folder picked the first time
 * (OneDrive › Walkthru when the document has no name). Node, Location and
 * Notes changed in Excel come in; everything else is written from Walkthru.
 * It keeps in step on its own while the walk is open (KAL-756); the work
 * lives in useNodeSheetSync, which stays on while the menu is shut.
 */
export function SyncNodeListWithExcel({ sheet, title }: { sheet: NodeSheetSync; title?: string }) {
  const { link, state, live } = sheet;
  const [choose, setChoose] = useState(false);
  const [asking, setAsking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(clock);
  }, []);

  if (link === undefined) return null;

  const workbookUrl = safeHttpsUrl(link?.webUrl);
  const busy = state.kind === "busy";
  const item =
    "menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60";

  return (
    <div className="text-xs">
      <button type="button" role="menuitem" disabled={busy} aria-busy={busy} className={item}
        onClick={() => (link || !title ? void sheet.run(!link) : setChoose(true))}>
        <ExcelRowIcon />
        <ShareRowWords words="Sync Excel workbook" />
      </button>
      {choose && title ? (
        <SaveDialog heading="Create a live Excel workbook" formats={[{ value: "xlsx", label: "Excel", name: `${title} - nodes.xlsx` }]}
          saveFile={sheet.chooseDestination} onSaved={() => undefined} onClose={() => setChoose(false)} />
      ) : null}
      {link ? (
        // Several short lines, as for Save back: the menu is narrow.
        <div className={`${SHARE_MENU_DETAIL} grid gap-0.5 text-[var(--text-muted)]`}>
          {workbookUrl ? (
            <a href={workbookUrl} target="_blank" rel="noreferrer" className="line-clamp-2 min-w-0 cursor-pointer break-words underline transition-colors hover:text-[var(--text-primary)] active:text-[var(--accent)]">
              {link.name}
            </a>
          ) : (
            <span className="line-clamp-2 min-w-0 break-words">{link.name}</span>
          )}
          <span>{syncedAgo(link.lastSyncedAt, now) || "Not synced yet"}.</span>
          {/* While it is stuck, the reason stands here instead. */}
          {state.kind === "error" ? null : <span>{live ? "Syncs on its own." : "Paused. Syncs when you press it."}</span>}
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
          <div className={SHARE_MENU_ACTIONS}>
            <button type="button" onClick={sheet.cancelSignIn} className={small}>
              Cancel
            </button>
          </div>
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
      {link && asking ? (
        // Making the link again makes a new workbook, so this one is asked.
        <div role="alertdialog" aria-label="Stop syncing?" className={`${SHARE_MENU_DETAIL} grid gap-0.5`}>
          <p className="text-[var(--text-primary)]">Stop syncing? The workbook stays in OneDrive.</p>
          <div className={SHARE_MENU_ACTIONS}>
            <button type="button" autoFocus onClick={() => setAsking(false)} className={small}>
              Keep syncing
            </button>
            <button type="button" disabled={busy} onClick={() => { setAsking(false); void sheet.stop(); }} className={`${small} !text-[var(--danger-text)]`}>
              Stop syncing
            </button>
          </div>
        </div>
      ) : link && !(state.kind === "busy" && state.connecting) ? (
        // On a row of their own: beside the words they pushed Stop syncing out of the menu.
        <div className={SHARE_MENU_DETAIL}>
          <div className={SHARE_MENU_ACTIONS}>
            <button type="button" disabled={busy} onClick={() => sheet.setLive(!live)} className={small}>
              {live ? "Pause" : "Resume"}
            </button>
            <button type="button" disabled={busy} onClick={() => setAsking(true)} className={small}>
              Stop syncing…
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

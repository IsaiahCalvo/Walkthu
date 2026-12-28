"use client";

import { safeHttpsUrl } from "@/lib/safe-https-url";
import { useEffect, useState } from "react";
import { MicrosoftCodeBox } from "@/components/upload/microsoft-code-box";
import { timeAgo } from "@/lib/time-ago";
import { SHARE_MENU_DETAIL } from "./share-menu-icons";
import { SAVE_BACK_MINUTE_CHOICES, type FloorSaveBack } from "./use-floor-save-back";

/** The line under the file's name: what saving back is doing now. */
export function saveBackLine(saveBack: Pick<FloorSaveBack, "link" | "dirtySince">, now: number): string {
  const { link, dirtySince } = saveBack;
  if (!link) return "";
  if (dirtySince) return link.syncOff ? "Changes not saved back yet" : "Changes save back soon";
  // The clock ticks every 30s, so a save that just landed can be newer than it.
  if (link.lastSavedAt) return `Saved back ${timeAgo(link.lastSavedAt, Math.max(now, Date.parse(link.lastSavedAt) || 0))}`;
  return "Not saved back yet";
}

/**
 * The share menu's Save back to OneDrive row (flag `onedrive`,
 * KAL-730, KAL-754): a floor whose plan was opened from OneDrive writes the
 * marked-up PDF back over that file, on a press or on its own a few minutes
 * after a change, as Survey does. If someone changed the file there since,
 * it asks first: save over it, or save a copy in OneDrive › Walkthru.
 * The work itself lives in useFloorSaveBack, which stays on while the menu
 * is shut so the timer keeps running.
 */
export function SaveBackToOneDrive({ saveBack }: { saveBack: FloorSaveBack }) {
  const { link, state } = saveBack;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(clock);
  }, []);
  if (!link) return null;

  const linkedUrl = safeHttpsUrl(link.webUrl);
  let target = link.name;
  if (linkedUrl) {
    try {
      const url = new URL(linkedUrl);
      const path = url.searchParams.get("id") || decodeURIComponent(url.pathname);
      if (path.endsWith("/" + link.name)) target = path.split("/").filter(Boolean).join(" › ");
    } catch {
      // Older links can lack a usable path.
    }
  }
  const busy = state.kind === "busy";
  const exportError = state.kind === "idle" && saveBack.exportStatus === "error" ? saveBack.exportError : null;
  const small =
    "shrink-0 cursor-pointer rounded px-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] active:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60";

  const savedUrl = state.kind === "done" ? safeHttpsUrl(state.webUrl) : null;

  return (
    <div className="text-xs">
      <button
        type="button"
        role="menuitem"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void saveBack.saveBack()}
        className="menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60"
      >
        <SaveBackIcon className="h-4 w-4 shrink-0" />
        Save back to OneDrive
      </button>
      {/* Several short lines, as for the live Excel list: the menu is narrow. */}
      <div className={`${SHARE_MENU_DETAIL} grid gap-0.5 text-[var(--text-muted)]`}>
        {linkedUrl ? (
          <a
            href={linkedUrl}
            title={target}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 cursor-pointer truncate underline transition-colors hover:text-[var(--text-primary)] active:text-[var(--accent)]"
          >
            {target}
          </a>
        ) : (
          <span className="min-w-0 truncate">{link.name}</span>
        )}
        <span className="min-w-0">{saveBackLine(saveBack, now)}</span>
        <div className="flex h-6 items-center">
          {link.syncOff ? (
            <span className="min-w-0 flex-1 truncate">Saves only when you press it</span>
          ) : (
            <label className="flex min-w-0 flex-1 items-center gap-1">
              <span className="shrink-0">Saves itself every</span>
              <select
                aria-label="Save back on its own every"
                value={(SAVE_BACK_MINUTE_CHOICES as readonly number[]).includes(link.syncMinutes) ? link.syncMinutes : 5}
                disabled={busy}
                onChange={(event) => void saveBack.setMinutes(Number(event.target.value))}
                className="h-6 min-w-0 rounded bg-transparent pl-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)]"
              >
                {SAVE_BACK_MINUTE_CHOICES.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes === 60 ? "1 hour" : `${minutes} min`}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {/* Buttons on a row of their own, so they never push out of the narrow menu. */}
        <div className="-mx-1 flex items-center gap-1">
          <button type="button" disabled={busy} onClick={() => void saveBack.setAutoOff(!link.syncOff)} className={small}>
            {link.syncOff ? "Turn on" : "Turn off"}
          </button>
          <button type="button" disabled={busy} onClick={() => void saveBack.unlink()} className={small}>
            Unlink
          </button>
        </div>
      </div>
      {state.kind === "busy" ? <p className={`${SHARE_MENU_DETAIL} text-[var(--text-muted)]`}>{state.text}</p> : null}
      {state.kind === "error" || exportError ? (
        <p role="alert" className={`${SHARE_MENU_DETAIL} text-[var(--danger-text)]`}>
          {state.kind === "error" ? state.text : exportError}
          {state.kind === "error" && state.gone ? " Unlink it, or save a new copy with Save to OneDrive." : null}
        </p>
      ) : null}
      {state.kind === "conflict" ? (
        <div role="alert" className={`${SHARE_MENU_DETAIL} grid gap-1`}>
          <p className="text-[var(--warn)]">{state.text}</p>
          <div className="-mx-1 flex flex-wrap gap-1">
            {!state.locked ? <button type="button" onClick={() => void saveBack.saveOver(state.pdf)} className={small}>
              Save over it
            </button> : null}
            <button type="button" onClick={() => void saveBack.saveCopy(state.pdf)} className={small}>
              Save a copy
            </button>
            <button type="button" onClick={saveBack.dismiss} className={small}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {/* While Connect waits it sees a typed code on its own; after it gave up, start again. */}
      {state.kind === "busy" && state.connecting ? (
        <div className={SHARE_MENU_DETAIL}>
          <button type="button" onClick={saveBack.dismiss} className={small}>
            Cancel
          </button>
          <MicrosoftCodeBox onDone={() => undefined} />
        </div>
      ) : null}
      {state.kind === "error" && state.connect ? <div className={SHARE_MENU_DETAIL}><MicrosoftCodeBox onDone={() => void saveBack.afterSignIn()} /></div> : null}
      {state.kind === "done" ? (
        <div className={`${SHARE_MENU_DETAIL} text-[var(--text-muted)]`} role="status">
          <p>{state.text}</p>
          {savedUrl ? (
            <a href={savedUrl} target="_blank" rel="noreferrer" className="underline">
              {/^https:\/\/[^/]+\.sharepoint\.com(?:[/:]|$)/i.test(savedUrl)
                ? "Open in SharePoint" : "Open in OneDrive"}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SaveBackIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5H7Z" />
      <path d="M12 16v-5M9.5 13.5 12 11l2.5 2.5" />
    </svg>
  );
}

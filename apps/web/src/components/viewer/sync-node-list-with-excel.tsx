"use client";

import { useEffect, useState } from "react";
import { MicrosoftCodeBox } from "@/components/upload/microsoft-code-box";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { NodeSheetLink, NodeSheetSyncResult } from "@/app/actions/node-sheet-actions";

type State =
  | { kind: "idle" }
  | { kind: "busy"; text: string; connecting?: boolean }
  | { kind: "done"; lines: string[] }
  | { kind: "error"; text: string; connect?: boolean };

const UNREACHABLE: NodeSheetSyncResult = { ok: false, reason: "Couldn't reach the server." };

export function syncSummaryLines(result: Extract<NodeSheetSyncResult, { ok: true }>, made: boolean): string[] {
  if (made) return ["Made the workbook in OneDrive › Walkthru. Change Node, Location or Notes there, then sync."];
  const lines = [
    result.broughtIn === 0
      ? "Synced. Nothing new came in from Excel."
      : `Synced. ${result.broughtIn} ${result.broughtIn === 1 ? "change" : "changes"} came in from Excel.`,
  ];
  if (result.idColumnMissing) lines.push("The hidden Walkthru id column is gone from the workbook, so nothing came in. Walkthru wrote it again.");
  for (const clash of result.clashes.slice(0, 5)) {
    lines.push(`${clash.node}: ${clash.field} changed in both. Walkthru's kept.`);
  }
  if (result.clashes.length > 5) lines.push(`${result.clashes.length - 5} more changed in both. Walkthru's kept.`);
  for (const no of result.refused.slice(0, 5)) lines.push(`${no.node}: ${no.field} not saved. ${no.reason}`);
  if (result.keptRows) {
    const one = result.keptRows === 1;
    lines.push(`${result.keptRows} ${one ? "row" : "rows"} typed in Excel ${one ? "has" : "have"} no node and ${one ? "stays" : "stay"} as typed.`);
  }
  return lines;
}

function syncedAgo(at: string | null, now: number): string {
  if (!at) return "";
  const minutes = Math.max(0, Math.round((now - Date.parse(at)) / 60_000));
  if (minutes < 1) return "Synced just now";
  if (minutes < 60) return `Synced ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Synced ${hours} h ago`;
  return `Synced ${new Date(at).toLocaleDateString()}`;
}

/**
 * Sync node list with Excel (Nightly flag `onedrive`, KAL-644 slice 4): one
 * live workbook per walkthrough in OneDrive › Walkthru. Node, Location and
 * Notes changed in Excel come in; everything else is written from Walkthru.
 */
export function SyncNodeListWithExcel({ walkthroughId }: { walkthroughId: string }) {
  const on = useWebFeatureOn("onedrive");
  const [link, setLink] = useState<NodeSheetLink | null | undefined>(undefined);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    void import("@/app/actions/node-sheet-actions")
      .then(({ nodeSheetStatusAction }) => nodeSheetStatusAction(walkthroughId))
      .then((status) => {
        if (!cancelled) setLink(status.ready ? status.link : undefined);
      })
      .catch(() => {
        if (!cancelled) setLink(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [on, walkthroughId]);

  if (!on || link === undefined) return null;

  async function run(make: boolean) {
    setState({ kind: "busy", text: make ? "Making the workbook…" : "Syncing with Excel…" });
    const actions = await import("@/app/actions/node-sheet-actions");
    const once = () =>
      (make ? actions.linkNodeSheetAction(walkthroughId) : actions.syncNodeSheetAction(walkthroughId)).catch(() => UNREACHABLE);
    let result = await once();
    if (!result.ok && (result.code === "not_connected" || result.code === "reconnect")) {
      setState({ kind: "busy", text: "Say yes on the Microsoft page in the new tab. Walkthru finishes on its own.", connecting: true });
      const [{ createClient }, drive] = await Promise.all([import("@/utils/supabase/client"), import("@/lib/microsoft-drive")]);
      const connected = await drive.connectMicrosoft(createClient());
      if (!connected.ok) {
        setState({ kind: "error", text: connected.error, connect: true });
        return;
      }
      setState({ kind: "busy", text: make ? "Making the workbook…" : "Syncing with Excel…" });
      result = await once();
    }
    if (!result.ok) {
      setState({ kind: "error", text: result.reason });
      return;
    }
    setLink(result.link);
    setNow(Date.now());
    setState({ kind: "done", lines: syncSummaryLines(result, make) });
  }

  async function stop() {
    setState({ kind: "busy", text: "Stopping…" });
    const { unlinkNodeSheetAction } = await import("@/app/actions/node-sheet-actions");
    const result = await unlinkNodeSheetAction(walkthroughId).catch(() => UNREACHABLE);
    if (!result.ok) {
      setState({ kind: "error", text: result.reason });
      return;
    }
    setLink(null);
    setState({ kind: "done", lines: ["Stopped syncing. The workbook stays in OneDrive."] });
  }

  const busy = state.kind === "busy";
  const item =
    "flex h-9 w-full items-center gap-2 rounded px-2 text-left text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] disabled:cursor-progress disabled:opacity-60";

  return (
    <div className="text-xs">
      <button type="button" role="menuitem" disabled={busy} aria-busy={busy} onClick={() => void run(!link)} className={item}>
        <SheetIcon className="h-4 w-4 shrink-0" />
        {link ? "Sync node list with Excel" : "Make a live Excel node list"}
      </button>
      {link ? (
        // Two lines: the menu is narrow, and beside the time and Stop syncing
        // the workbook's name shrank to its first letter.
        <div className="grid gap-0.5 px-2 pb-1 text-[var(--text-muted)]">
          {link.webUrl ? (
            <a href={link.webUrl} target="_blank" rel="noreferrer" className="min-w-0 truncate underline">
              {link.name}
            </a>
          ) : (
            <span className="min-w-0 truncate">{link.name}</span>
          )}
          <div className="flex items-center gap-2">
            <span className="min-w-0 truncate">{syncedAgo(link.lastSyncedAt, now)}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void stop()}
              className="ml-auto shrink-0 rounded px-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60"
            >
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
      {state.kind === "error" && state.connect ? <MicrosoftCodeBox onDone={() => void run(!link)} /> : null}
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

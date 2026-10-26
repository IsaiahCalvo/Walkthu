"use client";

import {useId, useMemo, useRef, useState} from "react";
import {useDrawingSync} from "./use-drawing-sync";
import type {DrawingSyncSnapshot} from "./drawing-sync-store";
import DismissBarrier from "./survey/components/DismissBarrier";
import {useTooltip} from "./survey/tabs/Tooltip";
import "./drawing-sync-status.css";

export function drawingSyncPresentation(snapshot: DrawingSyncSnapshot, readonly = false) {
  if (readonly) return {label: "Read-only drawing", detail: "This viewer cannot save drawing changes.", color: "var(--text-muted)"};
  switch (snapshot.state) {
    case "pending": return {label: "Saving drawing changes…", detail: `${snapshot.pending} drawing request${snapshot.pending === 1 ? " is" : "s are"} awaiting confirmation.`, color: "var(--warning, #989c4a)"};
    case "error": return {label: "Drawing save unconfirmed", detail: `${snapshot.failed} drawing request${snapshot.failed === 1 ? " was" : "s were"} not confirmed. Check the failed command before trying it again.`, color: "var(--danger, var(--destructive, #d95a56))"};
    case "offline": return {label: "Offline", detail: "No network connection. Drawing saves cannot be confirmed while offline.", color: "var(--danger, var(--destructive, #d95a56))"};
    case "synced": return {label: "Drawing changes confirmed", detail: "The drawing requests observed in this session were confirmed by the server.", color: "var(--success, #548c71)"};
    default: return {label: "Drawing status unconfirmed", detail: "No drawing save has been confirmed in this session.", color: "var(--text-muted)"};
  }
}

// Source SyncStatusChip presentation, adapted to the host's acknowledgement
// scope. It has no durable queue or safe generic replay, so activation is info.
export function DrawingSyncStatus({walkthroughId, ownsActiveViewer, readonly = false, compact = true}: {
  walkthroughId: string;
  ownsActiveViewer: boolean;
  readonly?: boolean;
  compact?: boolean;
}) {
  const snapshot = useDrawingSync(walkthroughId, ownsActiveViewer && !readonly);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const insideRefs = useMemo(() => [rootRef], []);
  const detailsId = useId();
  const tip = useTooltip();
  const view = drawingSyncPresentation(snapshot, readonly);
  if (!ownsActiveViewer) return null;
  return <div ref={rootRef} className="drawing-sync-root" data-drawing-sync-state={readonly ? "readonly" : snapshot.state}>
    <DismissBarrier active={open} insideRefs={insideRefs} onDismiss={() => setOpen(false)}/>
    <button type="button" className={compact ? "drawing-sync-chip chrome-icon-btn" : "drawing-sync-chip drawing-sync-chip--row"}
      aria-label={`${view.label.replace(/…$/, "")}. ${view.detail}`}
      aria-live="polite" aria-expanded={open} aria-controls={detailsId}
      {...(open ? {} : tip(view.label, compact ? "right" : "above"))}
      onClick={() => setOpen(value => !value)}>
      <span aria-hidden="true" className={`drawing-sync-dot${snapshot.state === "pending" && !readonly ? " is-pending" : ""}`} style={{background: view.color}}/>
      {!compact ? <span>{view.label}</span> : null}
    </button>
    {open ? <div id={detailsId} role="dialog" aria-label="Drawing sync status details" className={`drawing-sync-details${compact ? "" : " drawing-sync-details--row"}`}>
      <p>{view.detail}</p>
      {!readonly ? <>
        {snapshot.pending > 0 && snapshot.state !== "pending" ? <p>{snapshot.pending} drawing requests still await confirmation.</p> : null}
        {snapshot.failed > 0 ? <ul>{[...new Set(snapshot.errors)].map(error => <li key={error}>{error}</li>)}</ul> : null}
        {snapshot.acknowledgedAt ? <p>Last drawing confirmation: <time dateTime={new Date(snapshot.acknowledgedAt).toISOString()}>{new Date(snapshot.acknowledgedAt).toLocaleTimeString()}</time>.</p> : null}
        <p>Drawing requests only. Notes, Media, Audio, and pin saves have their own status.</p>
      </> : null}
    </div> : null}
  </div>;
}

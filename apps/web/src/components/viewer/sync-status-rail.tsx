"use client";

import { useEffect, useRef, useState } from "react";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { SyncStatusView } from "@/lib/sync-status";
import { Spinner } from "@/components/spinner";
import { useExitPresence } from "./use-exit-presence";
import { useSyncStatus } from "./use-sync-status";
import { useViewerMode } from "./viewer-mode";

// Nightly "sync-status": Survey keeps a sync status at the foot of its left
// rail (SyncStatusChip, compact). Here it sits under the rail's foot tools: a
// dot with one word under it, and a card with the whole story on a press.
// Survey's History button sits beside it there; Walkthru has no history
// list for a plan yet, so there is none here.

/** Gated wrapper: the flag, an account plan (not a PDF kept on this device), edit mode. */
export function SyncStatusRailFoot({ walkthroughId }: { walkthroughId: string }) {
  const flagOn = useWebFeatureOn("sync-status");
  const { mode, deviceFile } = useViewerMode();
  const shown = flagOn && mode === "edit" && !deviceFile;
  const { status, retry } = useSyncStatus(walkthroughId, shown);
  if (!shown) return null;
  return <SyncStatusControl status={status} onRetry={retry} />;
}

export function SyncStatusControl({
  status,
  onRetry,
}: {
  status: SyncStatusView;
  onRetry?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const canRetry = Boolean(onRetry) && status.state === "waiting";

  return (
    <div ref={rootRef} data-testid="sync-status" data-state={status.state} className="relative flex justify-center">
      <button
        ref={buttonRef}
        type="button"
        aria-label={`${status.label}. ${status.detail}`}
        aria-expanded={open}
        aria-controls={open ? "sync-status-card" : undefined}
        data-tip={open ? "" : status.label}
        data-tip-side="right"
        onClick={() => setOpen((value) => !value)}
        className="flex h-11 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[6px] text-[var(--text-secondary)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-out)]"
      >
        <StatusMark status={status} />
        <span className="text-[10px] font-medium leading-3">{status.short}</span>
      </button>
      {/* Read out when the words change, never on every poll. */}
      <span aria-live="polite" className="sr-only">
        {status.label}
      </span>
      {shown ? (
        <div
          id="sync-status-card"
          role="dialog"
          aria-label="Sync status"
          className={`absolute bottom-0 left-[calc(100%+13px)] z-[200] w-64 rounded-[6px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-3 text-[12px] text-[var(--text-primary)] shadow-[var(--shadow-float)] ${
            leaving
              ? "pointer-events-none [animation:wt-card-out-left_var(--motion-menu-exit)_var(--ease-in)_forwards]"
              : "[animation:wt-card-in-left_var(--motion-menu)_var(--ease-out)]"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            <StatusMark status={status} />
            <span>{status.label}</span>
          </div>
          <p className="mt-1 leading-[1.4] text-[var(--text-secondary)]">{status.detail}</p>
          {canRetry ? (
            <button
              type="button"
              onClick={() => {
                onRetry?.();
                setOpen(false);
              }}
              className="mt-2 h-7 cursor-pointer rounded-[6px] border border-[var(--edge)] px-2.5 text-[12px] text-[var(--text-primary)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-out)]"
            >
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The dot (or, while sending, the spinner). The words beside it carry the meaning. */
function StatusMark({ status }: { status: SyncStatusView }) {
  if (status.state === "saving") return <Spinner size={10} thickness={1.5} />;
  return (
    <span
      aria-hidden="true"
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{ background: status.tone === "ok" ? "var(--ok)" : "var(--warn)" }}
    />
  );
}

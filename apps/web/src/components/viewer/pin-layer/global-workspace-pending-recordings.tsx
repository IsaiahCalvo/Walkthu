"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  dropPendingRecording,
  listPendingRecordings,
  pendingRecordingFileName,
  pendingRecordingsVersion,
  requestPendingRecordingsRetry,
  retryRefusedPendingRecording,
  saveRecordingToDevice,
  subscribePendingRecordings,
  type PendingRecording,
} from "@/lib/pending-recordings";

/**
 * "Waiting to upload" list at the top of the Audio tab (KAL-684).
 *
 * Intended UX: a recording stopped with no connection is kept on this device
 * and shown here until it uploads by itself. "Try now" retries at once. One
 * the server refused shows why, with "Try again" (#598: a refusal can be
 * a server hiccup) and "Save to device" so the audio can still be kept as a
 * file; only then can it be removed from the list.
 */
export function GlobalWorkspacePendingRecordings({ walkthroughId }: { walkthroughId: string }) {
  const version = useSyncExternalStore(
    subscribePendingRecordings,
    pendingRecordingsVersion,
    () => 0,
  );
  const [items, setItems] = useState<PendingRecording[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let cancelled = false;
    void listPendingRecordings(walkthroughId).then((rows) => {
      if (!cancelled) setItems(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [walkthroughId, version]);

  if (items.length === 0) return null;
  const waiting = items.filter((item) => !item.refusedReason);

  return (
    <section
      data-pending-recordings
      className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]">
          Saved on this device ({items.length})
        </h3>
        {waiting.length > 0 ? (
          <button
            type="button"
            onClick={requestPendingRecordingsRetry}
            className="shrink-0 rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)]"
          >
            Try now
          </button>
        ) : null}
      </div>
      <ul className="mt-2 flex flex-col divide-y divide-[var(--border-1)]">
        {items.map((item) => (
          <li
            key={item.recordingId}
            data-pending-recording={item.recordingId}
            className="flex items-center justify-between gap-2 py-2"
          >
            <div className="min-w-0 text-[12px]">
              <div className="text-[var(--text-primary)]">{recordingLabel(item)}</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {item.refusedReason
                  ? `Didn't upload: ${item.refusedReason}`
                  : "Waiting to upload. It goes up when the connection is back."}
              </div>
            </div>
            {item.refusedReason ? (
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => void retryRefusedPendingRecording(item.recordingId)}
                  className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)]"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (saveRecordingToDevice(item.blob, pendingRecordingFileName(item))) {
                      setSavedIds((prev) => new Set(prev).add(item.recordingId));
                    }
                  }}
                  className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)]"
                >
                  Save to device
                </button>
                {savedIds.has(item.recordingId) ? (
                  <button
                    type="button"
                    onClick={() => void dropPendingRecording(item.recordingId)}
                    className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)]"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function recordingLabel(item: PendingRecording) {
  const at = new Date(item.startedAt ?? item.endedAt);
  const when = Number.isFinite(at.getTime())
    ? at.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : "Recording";
  const sizeMb = item.blob.size / (1024 * 1024);
  return `${when} · ${sizeMb >= 1 ? `${sizeMb.toFixed(1)} MB` : `${Math.max(1, Math.round(item.blob.size / 1024))} KB`}`;
}

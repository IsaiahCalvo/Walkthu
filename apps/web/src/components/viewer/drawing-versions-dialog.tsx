"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  listDrawingVersionsAction,
  openDrawingVersionAction,
} from "@/app/actions/drawing-revision-actions";
import type { DrawingVersion } from "@/lib/drawing-revisions";
import { uploadDrawingRevision } from "@/lib/drawing-revision-upload";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
export const DRAWING_FILE_ACCEPT = "application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp";

function shortDate(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Survey's document versions for one drawing: the current file, the files it
 * replaced (each opens read-only in a new tab) and Upload new version. Nodes
 * and annotations stay on their page numbers, so they move to the new file.
 */
export function DrawingVersionsDialog({
  walkthroughId,
  floorId,
  pageLabel,
  initialFile,
  onRevised,
  onClose,
}: {
  walkthroughId: string;
  floorId: string;
  /** e.g. "Page 3", for the subtitle. */
  pageLabel: string;
  /** A file picked from the page menu: its upload starts at once. */
  initialFile?: File | null;
  onRevised: (version: number) => void;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<DrawingVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const startedRef = useRef(false);
  const uploading = progress !== null;

  useEffect(() => {
    let live = true;
    void listDrawingVersionsAction({ walkthroughId, floorId }).then((result) => {
      if (!live) return;
      if (result.ok) setVersions(result.versions);
      else setError(result.reason);
    });
    return () => {
      live = false;
    };
  }, [floorId, walkthroughId]);

  const upload = useCallback(
    async (file: File) => {
      setError(null);
      setProgress(0);
      const result = await uploadDrawingRevision({
        walkthroughId,
        floorId,
        file,
        onProgress: setProgress,
      });
      if (result.ok) {
        onRevised(result.version);
        return;
      }
      setProgress(null);
      setError(result.reason);
      if (fileRef.current) fileRef.current.value = "";
    },
    [floorId, onRevised, walkthroughId],
  );

  useEffect(() => {
    if (!initialFile || startedRef.current) return;
    startedRef.current = true;
    void upload(initialFile);
  }, [initialFile, upload]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || uploading) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose, uploading]);

  const open = async (assetId: string) => {
    // Opened before the await so Safari doesn't block it as a popup.
    const tab = window.open("", "_blank");
    const result = await openDrawingVersionAction({ walkthroughId, floorId, assetId });
    if (!result.ok) {
      tab?.close();
      setError(result.reason);
      return;
    }
    if (tab) tab.location.href = result.url;
    else window.location.assign(result.url);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/40 px-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !uploading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Drawing versions"
        data-drawing-versions-dialog=""
        className="w-full max-w-[380px] rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] p-4 text-[var(--text-primary)] shadow-[0_8px_28px_rgba(0,0,0,0.4)]"
        style={{ fontFamily: FONT_FAMILY }}
      >
        <div className="text-[14px] font-medium">Drawing versions</div>
        <div className="mb-3 text-[11px] text-[var(--text-muted)]">
          The drawing on {pageLabel}. Nodes and annotations stay on their pages.
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-3 rounded border border-[var(--destructive)] bg-[var(--destructive-bg)] px-2 py-[6px] text-[12px]"
          >
            {error}
          </div>
        ) : null}

        {uploading ? (
          <div role="status" className="mb-3 text-[12px]" data-testid="drawing-revision-progress">
            Uploading new version… {progress}%
            <div className="mt-1 h-1 overflow-hidden rounded bg-[var(--bg-elev-2)]">
              <div className="h-full bg-[var(--accent)]" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : null}

        <ul className="mb-4 max-h-[240px] overflow-y-auto" aria-label="Versions">
          {versions === null && !error ? (
            <li className="py-2 text-[12px] text-[var(--text-muted)]">Loading…</li>
          ) : null}
          {versions?.map((item) => (
            <li
              key={item.assetId}
              className="flex items-center gap-2 border-t border-[var(--border-1)] py-[7px] first:border-t-0"
            >
              <span className="w-7 shrink-0 text-[12px] font-medium">v{item.version}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px]" title={item.fileName}>
                  {item.fileName}
                </span>
                <span className="block text-[11px] text-[var(--text-muted)]">
                  {item.current ? "Current · " : ""}
                  {shortDate(item.uploadedAt)}
                </span>
              </span>
              {item.current ? null : (
                <button
                  type="button"
                  className="shrink-0 rounded px-2 py-[4px] text-[12px] text-[var(--accent)] hover:bg-[var(--bg-elev-2)]"
                  onClick={() => void open(item.assetId)}
                >
                  Open
                </button>
              )}
            </li>
          ))}
        </ul>

        <div className="flex justify-end gap-2">
          <input
            ref={fileRef}
            type="file"
            aria-label="Choose the new version"
            className="sr-only"
            accept={DRAWING_FILE_ACCEPT}
            disabled={uploading}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void upload(file);
            }}
          />
          <button
            type="button"
            className="rounded px-3 py-[6px] text-[12px] text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-elev-2)] disabled:opacity-40"
            disabled={uploading}
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            className="rounded bg-[var(--accent)] px-3 py-[6px] text-[12px] font-medium text-[var(--on-accent)] disabled:opacity-40"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            Upload new version…
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

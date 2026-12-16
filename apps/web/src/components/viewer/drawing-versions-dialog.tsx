"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DialogCloseButton } from "../dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "../dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { createPortal } from "react-dom";
import {
  listDrawingVersionsAction,
  openDrawingVersionAction,
} from "@/app/actions/drawing-revision-actions";
import type { DrawingVersion } from "@/lib/drawing-revisions";
import { uploadDrawingRevision } from "@/lib/drawing-revision-upload";
import { ListRowsSkeleton } from "@/components/skeleton/skeleton";

const FONT_FAMILY =
  "var(--font-geist-sans), system-ui, sans-serif";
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
  const [listError, setListError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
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
      else setListError(result.reason);
    }).catch(() => {
      if (live) setListError("Couldn’t load drawing versions. Check your connection.");
    });
    return () => {
      live = false;
    };
  }, [floorId, walkthroughId, attempt]);

  const upload = useCallback(
    async (file: File) => {
      setError(null);
      setProgress(0);
      const result = await uploadDrawingRevision({
        walkthroughId,
        floorId,
        file,
        onProgress: setProgress,
      }).catch(() => {
        // The server may have saved the revision before the connection dropped.
        setListError(null);
        setVersions(null);
        setAttempt((value) => value + 1);
        return {
          ok: false as const,
          reason: "Couldn’t confirm the upload. Check the current version before trying again.",
        };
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
    setError(null);
    const tab = window.open("", "_blank");
    const result = await openDrawingVersionAction({ walkthroughId, floorId, assetId }).catch(() => ({
      ok: false as const,
      reason: "Couldn’t open this version. Check your connection and try again.",
    }));
    if (!result.ok) {
      tab?.close();
      setError(result.reason);
      return;
    }
    if (tab) tab.location.href = result.url;
    else window.location.assign(result.url);
  };

  return createPortal(
    <DialogScrim
      onBack={() => {
        if (!uploading) onClose();
      }}
      className="z-[1300]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !uploading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Drawing versions"
        data-drawing-versions-dialog=""
        className={`${DIALOG_CARD} max-w-[400px]`}
        style={{ fontFamily: FONT_FAMILY }}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <div className={DIALOG_TITLE}>Drawing versions</div>
            <div className={DIALOG_SUB}>
              The drawing on {pageLabel}. Nodes and annotations stay on their pages.
            </div>
          </div>
          <DialogCloseButton onClick={onClose} disabled={uploading} label="Close drawing versions" />
        </div>
        <div className={DIALOG_BODY}>

        {listError ? (
          <div role="alert" className="mb-3 text-[12px]">
            {listError}
            <button
              type="button"
              className={buttonClass("ghost")}
              disabled={uploading}
              onClick={() => {
                setListError(null);
                setAttempt((value) => value + 1);
              }}
            >
              Retry loading versions
            </button>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="mb-3 rounded-[6px] border border-[var(--destructive)] bg-[var(--destructive-bg)] px-2.5 py-1.5 text-[12px]"
          >
            {error}
          </div>
        ) : null}

        {uploading ? (
          <div role="status" className="mb-3 text-[12px]" data-testid="drawing-revision-progress">
            Uploading new version… {progress}%
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-[var(--bg-elev-3)]">
              <div className="h-full bg-[var(--accent)]" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : null}

        <ul className="max-h-[240px] overflow-y-auto" aria-label="Versions">
          {versions === null && !listError ? (
            // Survey's still rows shaped like the versions (KAL-850).
            <li>
              <ListRowsSkeleton rows={2} lead="paper" label="Loading versions…" />
            </li>
          ) : null}
          {versions?.map((item) => (
            <li
              key={item.assetId}
              className="flex min-h-11 items-center gap-2 border-t border-[var(--rule)] py-2 first:border-t-0"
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
                  className={buttonClass("ghost")}
                  onClick={() => void open(item.assetId)}
                >
                  Open
                </button>
              )}
            </li>
          ))}
        </ul>

        </div>
        <div className={DIALOG_FOOT}>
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
            className={buttonClass("ghost")}
            disabled={uploading}
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            aria-busy={uploading || undefined}
            className={buttonClass("primary")}
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            Upload new version…
          </button>
        </div>
      </div>
    </DialogScrim>,
    document.body,
  );
}

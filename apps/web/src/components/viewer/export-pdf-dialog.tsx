"use client";

import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { Spinner } from "@/components/spinner";
import type { PdfExportChoice } from "@/lib/pdf-export/export-choice";
import { personLabel } from "@/lib/annotation-comments";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { commentsCsv, commentsCsvFileName } from "@/vendor/survey-viewer/src/utils/commentsCsv";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import Icon from "@/vendor/survey-viewer/src/Icons";
import { useComments } from "./comments/comments-store";
import { saveBlob } from "./export-download";
import { count, usePdfChoices } from "./export-pdf-choices";
import { DownloadRowIcon, FilePdfRowIcon } from "./share-menu-icons";
import type { BuiltPdf } from "./use-pdf-export";
import { useViewerMode } from "./viewer-mode";
import "./export-pdf-dialog.css";

/**
 * Export PDF, Survey's dialog (components/ExportPdfDialog.jsx): marks or none,
 * which pages, a line that says what will be made, then Cancel and Export.
 */
export function ExportPdfDialog({
  walkthroughId,
  fileName,
  busy,
  progress = null,
  error,
  onExport,
  onClose,
}: {
  walkthroughId: string;
  /** The walk's name, under the heading. */
  fileName: string;
  busy: boolean;
  /** How far a file of several plans has got: "3 of 21". */
  progress?: string | null;
  error: string | null;
  onExport: (choice: PdfExportChoice) => Promise<BuiltPdf | null>;
  onClose: () => void;
}) {
  const { choice, marks, pageCount, entries, form } = usePdfChoices(walkthroughId, { busy, onEnter: () => void run() });

  // A shared link and a walk kept on this device have no comments of the team's.
  const sharedLink = useViewerMode().sharedLink;
  const [withComments, setWithComments] = useState(false);
  const { comments, people } = useComments(walkthroughId, !sharedLink && !isDeviceWalkthrough(walkthroughId));
  const pageNumbers = useMemo(
    () => new Map(entries.map((entry, index) => [`${entry.floorId}:${entry.pageIndex}`, index + 1])),
    [entries],
  );
  // Comments of a deleted page go with it, as its marks do.
  const written = useMemo(
    () =>
      comments.flatMap((comment) => {
        const pageNumber = pageNumbers.get(`${comment.floorId}:${comment.pageIndex}`);
        return pageNumber && !comment.deletedAt ? [{ ...comment, pageNumber }] : [];
      }),
    [comments, pageNumbers],
  );
  const saveComments = () => {
    const csv = commentsCsv(written, {
      documentName: fileName,
      nameOf: (id) => personLabel(people.find((person) => person.id === id)),
    });
    // The mark at the front makes Excel read accents and other alphabets right.
    saveBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }), commentsCsvFileName(fileName));
  };

  const summary = [pageCount ? count(pageCount, "page") : "", marks === "plain" ? "no marks" : "editable marks", withComments && written.length ? "comments CSV" : ""].filter(Boolean).join(" · ");

  const pressedScrim = useRef(false);
  const close = () => {
    if (!busy) onClose();
  };
  const run = async () => {
    if (busy || !choice) return;
    const built = await onExport(choice);
    if (!built) return;
    if (withComments && written.length) saveComments();
    showToast(`Exported ${built.fileName}`, "success");
    onClose();
  };

  return createPortal(
    <DialogScrim
      onClose={onClose}
      busy={busy}
      className="z-[1000] phone:px-0"
      onPointerDown={(event) => {
        pressedScrim.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedScrim.current && event.target === event.currentTarget) close();
        pressedScrim.current = false;
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Export PDF" className="xpdf-card" data-plain-states="">
        <div className="xpdf-head">
          <span className="xpdf-head-icon" aria-hidden="true"><FilePdfRowIcon /></span>
          <div className="xpdf-title">
            <h2 className="xpdf-h">Export PDF</h2>
            <div className="xpdf-sub">{fileName}</div>
          </div>
          <DialogCloseButton onClick={close} touchTarget />
        </div>
        <div className="xpdf-body">
          {form}
          {written.length ? (
            <div className="xpdf-section">
              <div className="xpdf-pages">
                <button type="button" role="checkbox" aria-checked={withComments} disabled={busy}
                  className={`xpdf-page${withComments ? " is-on" : ""}`} onClick={() => setWithComments((on) => !on)}>
                  <span className="xpdf-check" aria-hidden="true">{withComments ? <Icon name="check" size={11} /> : null}</span>
                  <span className="xpdf-page__label">Save comments as a separate CSV</span>
                  <span className="xpdf-page__count">{written.length}</span>
                </button>
              </div>
              <p className="xpdf-help">Comment threads are not drawn on the PDF. Turn this on to download them as a CSV file.</p>
            </div>
          ) : null}
        </div>
        <div className="xpdf-foot">
          {busy
            ? <span className="xpdf-busy" role="status"><Spinner /> Preparing export{progress ? ` ${progress}` : ""}…</span>
            // In the summary's place, so the window never grows for it.
            : error ? <span className="xpdf-summary is-error" role="alert">{error}</span>
            : <span className="xpdf-summary" aria-live="polite">{summary.charAt(0).toUpperCase() + summary.slice(1)}</span>}
          <button type="button" className={buttonClass("ghost")} onClick={close} disabled={busy}>Cancel</button>
          <button type="button" className={buttonClass("primary")} onClick={() => void run()} disabled={busy || !choice}>
            <DownloadRowIcon />
            Export
          </button>
        </div>
      </div>
    </DialogScrim>,
    document.body,
  );
}

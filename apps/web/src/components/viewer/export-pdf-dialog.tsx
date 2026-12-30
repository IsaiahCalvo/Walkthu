"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { Spinner } from "@/components/spinner";
import { Expander } from "@/components/ui/expander";
import {
  EXPORT_MARK_MODES,
  parsePageList,
  type ExportMarks,
  type ExportPagesChoice,
  type PdfExportChoice,
} from "@/lib/pdf-export/export-choice";
import { personLabel } from "@/lib/annotation-comments";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { commentsCsv, commentsCsvFileName } from "@/vendor/survey-viewer/src/utils/commentsCsv";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import Icon from "@/vendor/survey-viewer/src/Icons";
import { useComments } from "./comments/comments-store";
import { saveBlob } from "./export-download";
import { pagesWithSourceMarks, readExportPages } from "./export-pages";
import { useSheetMarks } from "./floor-rail-sheet-marks";
import { DownloadRowIcon, FilePdfRowIcon } from "./share-menu-icons";
import type { BuiltPdf } from "./use-pdf-export";
import { useViewerMode } from "./viewer-mode";
import "./export-pdf-dialog.css";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Arrow keys, Home and End move between the choices of a radio row and pick them. */
function moveChoice(event: KeyboardEvent<HTMLElement>) {
  const keys = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];
  if (!keys.includes(event.key)) return;
  const choices = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'));
  const at = choices.indexOf(event.target as HTMLButtonElement);
  if (at < 0) return;
  event.preventDefault();
  const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
  const next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 : (at + step + choices.length) % choices.length;
  choices[next]?.focus();
  choices[next]?.click();
}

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
  const [marks, setMarks] = useState<ExportMarks>("annotated");
  const [pages, setPages] = useState<ExportPagesChoice>("all");
  const [custom, setCustom] = useState("");
  // The field can take focus only once its section has begun to open.
  const customInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (pages !== "custom") return;
    const frame = requestAnimationFrame(() => customInput.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [pages]);
  // The pages as they stood when the dialog opened; nothing behind it changes.
  const [{ entries, activePageKey }] = useState(() => readExportPages(walkthroughId));
  const [sourceMarked, setSourceMarked] = useState<ReadonlySet<string> | null>(null);
  const { marksOf } = useSheetMarks(walkthroughId, true);

  useEffect(() => {
    let live = true;
    pagesWithSourceMarks(entries, () => !live).then(
      (found) => live && setSourceMarked(found),
      // Not readable here: the pages with Walkthru's own marks still count.
      () => live && setSourceMarked(new Set()),
    );
    return () => {
      live = false;
    };
  }, [entries]);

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

  const numPages = entries.length;
  const currentPage = entries.findIndex(({ key }) => key === activePageKey) + 1;
  const marked = useMemo(
    () =>
      sourceMarked &&
      entries.flatMap((entry, index) =>
        entry.nodeCount > 0 || sourceMarked.has(entry.key) || (marksOf(entry.key)?.length ?? 0) > 0 ? [index + 1] : [],
      ),
    [entries, marksOf, sourceMarked],
  );
  const customCheck = pages === "custom" && custom.trim() && numPages ? parsePageList(custom, numPages) : null;
  const customPages = customCheck && "pages" in customCheck ? customCheck.pages : null;
  const picked = pages === "all" ? null : pages === "current" ? [currentPage] : pages === "marked" ? marked ?? [] : customPages ?? [];
  const pageCount = picked ? picked.length : numPages;
  const blocked = pages !== "all" && pageCount === 0;
  const summary = [pageCount ? count(pageCount, "page") : "", marks === "plain" ? "no marks" : "editable marks", withComments && written.length ? "comments CSV" : ""].filter(Boolean).join(" · ");
  const mode = EXPORT_MARK_MODES.find(({ id }) => id === marks)!;

  const choices: Array<{ id: ExportPagesChoice; label: string; name?: string; detail?: string; count?: number; disabled?: boolean }> = [
    { id: "all", label: "All pages", name: numPages ? `All ${count(numPages, "page")}` : undefined, count: numPages || undefined },
    {
      id: "current",
      label: "This page",
      name: currentPage ? `This page (${currentPage})` : undefined,
      detail: currentPage ? `Page ${currentPage}` : undefined,
      count: currentPage ? 1 : undefined,
      disabled: !currentPage,
    },
    {
      id: "marked",
      label: "Pages with marks",
      name: marked ? `Pages with marks (${marked.length})` : undefined,
      count: marked?.length,
      disabled: !marked?.length,
    },
    { id: "custom", label: "Choose pages", disabled: !numPages },
  ];

  const pressedScrim = useRef(false);
  const close = () => {
    if (!busy) onClose();
  };
  const run = async () => {
    if (busy || blocked) return;
    const built = await onExport({ marks, pages: picked });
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
          <div className="xpdf-section">
            <span className="xpdf-label" id="export-pdf-marks">Marks</span>
            <div role="radiogroup" aria-labelledby="export-pdf-marks" className="xpdf-modes" onKeyDown={moveChoice}>
              {EXPORT_MARK_MODES.map(({ id, label, short }) => (
                <button key={id} type="button" role="radio" aria-checked={marks === id} aria-label={`${label}. ${short}`}
                  tabIndex={marks === id ? 0 : -1} disabled={busy} onClick={() => setMarks(id)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="xpdf-mode-detail" data-export-mode-detail={marks}>
              <MarksPreview marks={marks} />
              <p>{mode.short}</p>
            </div>
          </div>
          <div className="xpdf-section">
            <span className="xpdf-label" id="export-pdf-pages">Pages</span>
            <div role="radiogroup" aria-labelledby="export-pdf-pages" className="xpdf-pages" onKeyDown={moveChoice}>
              {choices.map((choice) => (
                <button key={choice.id} type="button" role="radio" aria-checked={pages === choice.id} aria-label={choice.name ?? choice.label}
                  tabIndex={pages === choice.id ? 0 : -1} disabled={busy || choice.disabled}
                  className={`xpdf-page${pages === choice.id ? " is-on" : ""}`} onClick={() => setPages(choice.id)}>
                  <span className="xpdf-radio" aria-hidden="true" />
                  <span className="xpdf-page__label">{choice.label}</span>
                  {choice.detail ? <span className="xpdf-page__detail">{choice.detail}</span> : null}
                  {choice.count === undefined ? null : <span className="xpdf-page__count">{choice.count}</span>}
                </button>
              ))}
            </div>
            <Expander open={pages === "custom"} className="xpdf-fold">
              <div className="xpdf-custom">
                <input
                  className="xpdf-input"
                  aria-label="Pages to export"
                  placeholder={numPages > 3 ? `Like 1-3, ${numPages}` : "Like 1-2"}
                  value={custom}
                  ref={customInput}
                  disabled={busy}
                  onChange={(event) => setCustom(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void run();
                  }}
                />
                <p className={`xpdf-help${customCheck && "error" in customCheck ? " is-error" : ""}`}>
                  {customPages
                    ? count(customPages.length, "page")
                    : customCheck && "error" in customCheck ? customCheck.error : "Pages and ranges, split by commas."}
                </p>
              </div>
            </Expander>
          </div>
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
          <button type="button" className={buttonClass("primary")} onClick={() => void run()} disabled={busy || blocked}>
            <DownloadRowIcon />
            Export
          </button>
        </div>
      </div>
    </DialogScrim>,
    document.body,
  );
}

/** A small page picture of the choice: marks with handles, or the bare drawing. */
function MarksPreview({ marks }: { marks: ExportMarks }) {
  return (
    <svg className="xpdf-preview" viewBox="0 0 64 48" aria-hidden="true" focusable="false">
      <rect x="14" y="3" width="36" height="42" rx="2" className="xpdf-preview__page" />
      <path d="M19 12h20M19 17h26M19 22h14M19 36h22M19 40h16" className="xpdf-preview__lines" />
      {marks === "annotated" ? (
        <>
          <rect x="22" y="25" width="18" height="8" rx="1" className="xpdf-preview__mark" />
          <circle cx="42" cy="13" r="4.5" className="xpdf-preview__mark" />
          <g className="xpdf-preview__handles">
            <rect x="20.5" y="23.5" width="3" height="3" />
            <rect x="38.5" y="23.5" width="3" height="3" />
            <rect x="20.5" y="31.5" width="3" height="3" />
            <rect x="38.5" y="31.5" width="3" height="3" />
          </g>
        </>
      ) : null}
    </svg>
  );
}

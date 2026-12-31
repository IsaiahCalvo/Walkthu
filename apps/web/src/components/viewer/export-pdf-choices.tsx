"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Expander } from "@/components/ui/expander";
import {
  EXPORT_MARK_MODES,
  parsePageList,
  type ExportMarks,
  type ExportPagesChoice,
  type PdfExportChoice,
} from "@/lib/pdf-export/export-choice";
import { pagesWithSourceMarks, readExportPages } from "./export-pages";
import { useSheetMarks } from "./floor-rail-sheet-marks";
import type { SheetEntry } from "./floor-rail-model";
import "./export-pdf-dialog.css";

export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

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

export type PdfChoices = {
  /** Null while the pages typed are not pages of this walk. */
  choice: PdfExportChoice | null;
  marks: ExportMarks;
  pageCount: number;
  /** Why there is no choice yet. */
  problem: string | null;
  /** On one line of a save window: "All pages, editable marks". */
  words: string;
  entries: readonly SheetEntry[];
  form: ReactNode;
};

/** Marks or none, and which pages: the same choices for a download and a drive, as Survey's. */
export function usePdfChoices(walkthroughId: string, { busy = false, onEnter }: { busy?: boolean; onEnter?: () => void } = {}): PdfChoices {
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

  const form = (
    <>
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
                if (event.key === "Enter") onEnter?.();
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
    </>
  );
  return {
    choice: blocked ? null : { marks, pages: picked },
    marks,
    pageCount,
    problem: blocked ? (customCheck && "error" in customCheck ? customCheck.error : "Type the pages you want, such as 1-3, 5.") : null,
    words: `${blocked ? "No pages picked" : picked ? count(pageCount, "page") : "All pages"}, ${marks === "plain" ? "no marks" : "editable marks"}`,
    entries,
    form,
  };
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

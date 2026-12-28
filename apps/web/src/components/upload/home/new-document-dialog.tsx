"use client";

import { useRef, useState, type FormEvent } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_BODY, DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_INPUT, DIALOG_LABEL, DIALOG_TITLE, buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { Spinner } from "@/components/spinner";
import { ValueSelect } from "@/components/ui/value-select";
import {
  BLANK_PAGE_SIZES, BLANK_PAPERS, MAX_BLANK_PAGES, buildBlankPdf, clampBlankPages, uniqueDocumentName, type BlankPaper,
} from "@/lib/blank-pdf";
import { readUnits } from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";
import { presetPageSizePt, type PageOrientation } from "@/lib/page-sizes";

export const ORIENTATIONS = [
  { id: "portrait", label: "Portrait" },
  { id: "landscape", label: "Landscape" },
] as const;
export const SIZE_OPTIONS = BLANK_PAGE_SIZES.map((size) => ({ value: size.id, label: `${size.label} (${size.note})` }));
const LABEL = `${DIALOG_LABEL} mb-1.5 block`;

// The sketch's paper, drawn with CSS so nothing heavy runs per keystroke.
const INK = "rgba(120, 150, 190, 0.45)";
const SKETCH: Record<BlankPaper, { backgroundImage?: string; backgroundSize?: string }> = {
  blank: {},
  lined: { backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 5px, ${INK} 5px 6px)` },
  grid: { backgroundImage: `linear-gradient(${INK} 1px, transparent 1px), linear-gradient(90deg, ${INK} 1px, transparent 1px)`, backgroundSize: "5px 5px" },
  dots: { backgroundImage: `radial-gradient(${INK} 0.8px, transparent 1px)`, backgroundSize: "5px 5px" },
};

/** One pick of a few, in a row. Survey's; the blank page window uses it too. */
export function ChoiceRow<T extends string>({ label, options, value, onChange, disabled }: {
  label: string;
  options: readonly { id: T; label: string }[];
  /** null: none is picked. */
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <span className={LABEL} aria-hidden="true">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex gap-1.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={value === option.id}
            disabled={disabled}
            className="dialog-choice"
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * New blank document, Survey's (NewDocumentDialog): name, page size, pages,
 * orientation and paper, with a small sketch of the page. The PDF is made in
 * the browser and goes through the same upload as a picked file, then opens.
 */
export function NewDocumentDialog({ existingNames, onCreate, onClose }: {
  existingNames: readonly string[];
  /** Uploads the file and opens it, unless `wanted()` is false by then; it
   * reports its own failures. */
  onCreate: (file: File, wanted: () => boolean) => Promise<void> | void;
  onClose: () => void;
}) {
  const [name, setName] = useState(() => uniqueDocumentName("Blank document", existingNames));
  const [sizeId, setSizeId] = useState(() => (readUnits() === "metric" ? "a4" : "letter"));
  const [orientation, setOrientation] = useState<PageOrientation>("portrait");
  const [pages, setPages] = useState("1");
  const [paper, setPaper] = useState<BlankPaper>("blank");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // `busy` turns the button off only after a render; three presses in one go
  // beat that and made three documents (#1067), so this says it at once.
  const making = useRef(false);
  // Closed while the file is being made: it is still made and listed, but it
  // does not open over Home a moment later, and a slow upload never holds the
  // dialog open.
  const dismissed = useRef(false);
  const dismiss = () => {
    dismissed.current = true;
    onClose();
  };

  const box = presetPageSizePt(sizeId, orientation) ?? { widthPt: 612, heightPt: 792 };
  const scale = 72 / Math.max(box.widthPt, box.heightPt);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (making.current || !name.trim()) return;
    making.current = true;
    setBusy(true);
    setError("");
    try {
      const title = uniqueDocumentName(name.trim().replace(/\.pdf$/i, ""), existingNames);
      await onCreate(await buildBlankPdf({ title, sizeId, orientation, pages: clampBlankPages(pages), paper }), () => !dismissed.current);
      if (!dismissed.current) onClose();
    } catch {
      making.current = false;
      setBusy(false);
      setError("Could not make the document. Try again.");
    }
  }

  return (
    <DialogScrim
      onClose={dismiss}
      className="z-[120]"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        dismiss();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-blank-document-title"
        data-testid="new-document-dialog"
        className={`${DIALOG_CARD} max-w-[400px]`}
        onSubmit={(event) => void submit(event)}
      >
        <div className={DIALOG_HEAD}>
          <h2 id="new-blank-document-title" className={DIALOG_TITLE}>New blank document</h2>
          <DialogCloseButton onClick={dismiss} touchTarget />
        </div>
        <div className={`${DIALOG_BODY} grid gap-3.5`}>
          <div className="flex items-end gap-3.5">
            <label className="min-w-0 flex-1">
              <span className={LABEL}>Name</span>
              <input
                data-autofocus=""
                className={DIALOG_INPUT}
                value={name}
                maxLength={120}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
                onFocus={(event) => event.target.select()}
              />
            </label>
            {/* One size of room for every page shape: turning the page moves nothing. */}
            <span className="flex h-[72px] w-[72px] flex-none items-end justify-center">
              <span
                aria-hidden="true"
                data-new-document-sketch={`${orientation} ${paper}`}
                className="flex-none rounded-[2px] border border-[var(--rule-strong)] bg-white"
                style={{ width: Math.round(box.widthPt * scale), height: Math.round(box.heightPt * scale), ...SKETCH[paper] }}
              />
            </span>
          </div>
          <div className="flex gap-2.5">
            <div className="min-w-0 flex-1">
              <span className={LABEL} aria-hidden="true">Page size</span>
              <ValueSelect label="Page size" value={sizeId} options={SIZE_OPTIONS} disabled={busy} onChange={setSizeId} />
            </div>
            <label className="w-[84px] flex-none">
              <span className={LABEL}>Pages</span>
              <input
                className={DIALOG_INPUT}
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_BLANK_PAGES}
                value={pages}
                disabled={busy}
                onChange={(event) => setPages(event.target.value)}
                onBlur={() => setPages(String(clampBlankPages(pages)))}
              />
            </label>
          </div>
          <ChoiceRow label="Orientation" options={ORIENTATIONS} value={orientation} onChange={setOrientation} disabled={busy} />
          <ChoiceRow label="Paper" options={BLANK_PAPERS} value={paper} onChange={setPaper} disabled={busy} />
          {error ? <p role="alert" className="text-[12px] text-[var(--danger-text)]">{error}</p> : null}
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" className={buttonClass("ghost")} onClick={dismiss}>Cancel</button>
          <button type="submit" className={buttonClass("primary")} disabled={busy || !name.trim()} aria-busy={busy || undefined}>
            {busy ? <Spinner size={12} /> : null}
            {busy ? "Creating…" : "Create"}
          </button>
        </div>
      </form>
    </DialogScrim>
  );
}

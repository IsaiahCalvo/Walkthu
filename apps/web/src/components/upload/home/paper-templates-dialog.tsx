"use client";

import { useRef, useState, type FormEvent } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_BODY, DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_INPUT, DIALOG_LABEL, DIALOG_TITLE, buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { ValueSelect } from "@/components/ui/value-select";
import { BLANK_PAGE_SIZES, MAX_BLANK_PAGES, buildBlankPdf, clampBlankPages, uniqueDocumentName, type BlankPaper } from "@/lib/blank-pdf";
import type { PageOrientation } from "@/lib/page-sizes";
import { sheetPaths, type NewPaper } from "@/vendor/survey-home/newImport.js";
import {
  PAPER_TEMPLATES, TEMPLATE_GROUPS, templateLabel, templatePreviewPaths, type PaperTemplateId,
} from "@/vendor/survey-home/paperTemplates.js";
import { ChoiceRow, ORIENTATIONS } from "./choice-row";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

const LABEL = `${DIALOG_LABEL} mb-1.5 block`;
export const SIZE_OPTIONS = BLANK_PAGE_SIZES.map((size) => ({ value: size.id, label: `${size.label} (${size.note})` }));
const LETTER = { width: 612, height: 792 };
const SMALL = { width: 42, height: 54 };

// The basic papers (lib/blank-pdf.ts) stand among the templates too.
type PaperId = BlankPaper | PaperTemplateId;
type Tile = { id: PaperId; group: string; label: string };
const BASIC: readonly Tile[] = [
  { id: "lined", group: "notes", label: "Lined" },
  { id: "dots", group: "notes", label: "Dots" },
  { id: "grid", group: "grids", label: "Grid" },
];
const BLANK_FIRST = PAPER_TEMPLATES.filter(({ id }) => id === "blank");
const TILES: readonly Tile[] = [...BLANK_FIRST, ...BASIC, ...PAPER_TEMPLATES.filter(({ id }) => id !== "blank")];
const NAMES: Partial<Record<PaperId, string>> = { blank: "Blank document", lined: "Lined paper", dots: "Dot paper", grid: "Grid paper" };
const nameFor = (id: PaperId) => NAMES[id] ?? templateLabel(id);

// Each tile draws the real page small, in the colours the PDF prints.
const PREVIEWS = Object.fromEntries(TILES.map(({ id }) => {
  const basic = BASIC.some((tile) => tile.id === id);
  return [id, basic ? { box: SMALL, paths: sheetPaths(id, SMALL) } : { box: LETTER, paths: templatePreviewPaths(id, LETTER) }];
}));

function TemplatePreview({ id }: { id: PaperId }) {
  const { box, paths } = PREVIEWS[id];
  return (
    <svg className="paper-template-preview" viewBox={`0 0 ${box.width} ${box.height}`} {...SMALL} aria-hidden="true">
      {Object.entries(paths).map(([tone, path]) => (
        <path key={tone} d={path} data-tone={tone} strokeWidth={tone === "rule" ? 0.5 : 0.8} vectorEffect="non-scaling-stroke" fill="none" />
      ))}
    </svg>
  );
}

/**
 * New / Import > More, Survey's (home/PaperTemplatesDialog.jsx): every paper
 * there is. Pick one by its picture, set the name, size, pages and
 * orientation, and the PDF is made in the browser and added like a picked
 * file. The four papers used most are one press in the window itself.
 */
export function PaperTemplatesDialog({ existingNames, start, onCreate, onClose }: {
  existingNames: readonly string[];
  /** The size and turn picked in the window before it. */
  start: NewPaper;
  onCreate: (file: File) => void;
  onClose: () => void;
}) {
  const [template, setTemplate] = useState<PaperId>("blank");
  // Null until the person types one: the name follows the picked paper.
  const [typedName, setTypedName] = useState<string | null>(null);
  const [sizeId, setSizeId] = useState(start.sizeId);
  const [orientation, setOrientation] = useState<PageOrientation>(start.orientation);
  const [pages, setPages] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Says "being made" at once; `busy` only after a render (three presses in one go).
  const making = useRef(false);
  const dismissed = useRef(false);
  const name = typedName ?? uniqueDocumentName(nameFor(template), existingNames);

  function dismiss() {
    dismissed.current = true;
    onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (making.current || !name.trim()) return;
    making.current = true;
    setBusy(true);
    setError("");
    try {
      const title = uniqueDocumentName(name.trim().replace(/\.pdf$/i, ""), existingNames);
      const file = await buildBlankPdf({ title, sizeId, orientation, pages: clampBlankPages(pages), paper: template });
      if (!dismissed.current) onCreate(file);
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
        aria-labelledby="paper-templates-title"
        data-testid="paper-templates-dialog"
        className={`${DIALOG_CARD} flex max-h-[calc(100dvh-32px)] max-w-[640px] flex-col`}
        onSubmit={(event) => void submit(event)}
      >
        <div className={`${DIALOG_HEAD} flex-none`}>
          <h2 id="paper-templates-title" className={DIALOG_TITLE}>New from template</h2>
          <DialogCloseButton onClick={dismiss} touchTarget />
        </div>
        <div className={`${DIALOG_BODY} grid min-h-0 gap-3.5 overflow-y-auto`}>
          <div className="grid gap-3">
            {TEMPLATE_GROUPS.map((group) => (
              <div key={group.id} role="radiogroup" aria-label={group.label}>
                <span className={LABEL} aria-hidden="true">{group.label}</span>
                <div className="paper-template-tiles">
                  {TILES.filter((item) => item.group === group.id).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={template === item.id}
                      // Focus starts on the paper, so a phone brings up no keyboard.
                      data-autofocus={template === item.id ? "" : undefined}
                      disabled={busy}
                      className="dialog-choice paper-template-tile"
                      onClick={() => setTemplate(item.id)}
                    >
                      <TemplatePreview id={item.id} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <label>
            <span className={LABEL}>Name</span>
            <input
              className={DIALOG_INPUT}
              value={name}
              maxLength={120}
              disabled={busy}
              onChange={(event) => setTypedName(event.target.value)}
              onFocus={(event) => event.target.select()}
            />
          </label>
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
          {error ? <p role="alert" className="text-[12px] text-[var(--danger-text)]">{error}</p> : null}
        </div>
        <div className={`${DIALOG_FOOT} flex-none`}>
          <button type="button" className={buttonClass("ghost")} onClick={dismiss}>Cancel</button>
          <button type="submit" className={buttonClass("primary")} disabled={busy || !name.trim()} aria-busy={busy || undefined}>
            <BusyLabel busy={busy} doing="Creating…">Create</BusyLabel>
          </button>
        </div>
      </form>
    </DialogScrim>
  );
}

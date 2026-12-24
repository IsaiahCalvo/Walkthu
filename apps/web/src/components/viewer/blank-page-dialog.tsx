"use client";

import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { DialogScrim } from "@/components/dialog-presence";
import { ValueSelect } from "@/components/ui/value-select";
import { PAGE_SIZE_PRESETS, presetPageSizePt, type PageOrientation } from "@/lib/page-sizes";
import { DialogCloseButton } from "../dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_LABEL,
  DIALOG_TITLE,
  buttonClass,
} from "../dialog-look";
import { ChoiceRow, ORIENTATIONS } from "../upload/home/new-document-dialog";

const SAME = "same";
const SIZE_OPTIONS = [
  { value: SAME, label: "Same as this page" },
  ...PAGE_SIZE_PRESETS.map((preset) => ({ value: preset.id, label: `${preset.label} (${preset.note})` })),
];
const PLACES = [
  { id: "before", label: "Above" },
  { id: "after", label: "Below" },
] as const;

/**
 * Survey's Add blank page window (BlankPageDialog.jsx): a paper size (or this
 * page's size), which way up, and above or below the page the menu acted on.
 */
export function BlankPageDialog({
  defaultPosition = "after",
  onAdd,
  onClose,
}: {
  defaultPosition?: "before" | "after";
  onAdd: (
    position: "before" | "after",
    size: { widthPt: number; heightPt: number } | undefined,
  ) => void;
  onClose: () => void;
}) {
  const [sizeId, setSizeId] = useState(SAME);
  const [orientation, setOrientation] = useState<PageOrientation>("portrait");
  const [position, setPosition] = useState(defaultPosition);
  const same = sizeId === SAME;

  // Escape, Tab and the focus are the dialog shell's (DialogScrim).
  return createPortal(
    <DialogScrim
      onClose={onClose}
      className="z-[1300]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Add blank page"
        data-blank-page-dialog=""
        className={`${DIALOG_CARD} max-w-[340px]`}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          onClose();
          onAdd(position, same ? undefined : presetPageSizePt(sizeId, orientation) ?? undefined);
        }}
      >
        <div className={DIALOG_HEAD}>
          <h2 className={DIALOG_TITLE}>Add blank page</h2>
          <DialogCloseButton onClick={onClose} touchTarget />
        </div>
        <div className={`${DIALOG_BODY} grid gap-3.5`}>
          <div>
            <span className={`${DIALOG_LABEL} mb-1.5 block`} aria-hidden="true">Size</span>
            <ValueSelect label="Size" value={sizeId} options={SIZE_OPTIONS} onChange={setSizeId} />
          </div>
          <ChoiceRow label="Orientation" options={ORIENTATIONS} value={same ? null : orientation} onChange={setOrientation} disabled={same} />
          <ChoiceRow label="Where" options={PLACES} value={position} onChange={setPosition} />
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" className={buttonClass("ghost")} onClick={onClose}>Cancel</button>
          <button type="submit" className={buttonClass("primary")}>Add page</button>
        </div>
      </form>
    </DialogScrim>,
    document.body,
  );
}

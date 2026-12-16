"use client";

import { useEffect, useRef, useState } from "react";
import { DialogCloseButton } from "../dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "../dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { PICK_OFF, PICK_ON } from "../upload/home/home-control-classes";
import { createPortal } from "react-dom";
import { PAGE_SIZE_PRESETS, presetPageSizePt, type PageOrientation } from "@/lib/page-sizes";

const FONT_FAMILY =
  "var(--font-geist-sans), system-ui, sans-serif";
const SAME = "same";

/**
 * Survey's Insert blank page picker: a paper size (or this page's size), an
 * orientation and a side. The page is added when the user presses Add.
 */
export function BlankPageDialog({
  pageLabel,
  defaultPosition = "after",
  onAdd,
  onClose,
}: {
  /** e.g. "Page 3", for the title. */
  pageLabel: string;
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
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    ref.current?.querySelector<HTMLSelectElement>("select")?.focus();
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const same = sizeId === SAME;
  // A segmented pick, as Settings and Survey draw them.
  const choice = (selected: boolean) =>
    `h-7 flex-1 px-2.5 text-[12px] disabled:cursor-not-allowed disabled:text-[var(--text-off)] [&+&]:border-l [&+&]:border-[var(--rule-strong)] ${
      selected ? `${PICK_ON} font-semibold` : PICK_OFF
    }`;
  const group = "mb-3 flex overflow-hidden rounded-[6px] border border-[var(--rule-strong)] bg-[var(--paper-deep)]";
  return createPortal(
    <DialogScrim
      onBack={onClose}
      className="z-[1300]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Add blank page"
        data-blank-page-dialog=""
        className={`${DIALOG_CARD} max-w-[340px]`}
        style={{ fontFamily: FONT_FAMILY }}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <div className={DIALOG_TITLE}>Add blank page</div>
            <div className={DIALOG_SUB}>Next to {pageLabel}</div>
          </div>
          <DialogCloseButton onClick={onClose} />
        </div>
        <div className={DIALOG_BODY}>
        <label className={`${DIALOG_LABEL} mb-1.5 block`} htmlFor="blank-page-size">
          Size
        </label>
        <select
          id="blank-page-size"
          value={sizeId}
          onChange={(event) => setSizeId(event.target.value)}
          className={`${DIALOG_INPUT} mb-3 cursor-pointer`}
        >
          <option value={SAME}>Same as this page</option>
          {PAGE_SIZE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label} ({preset.note})
            </option>
          ))}
        </select>
        <div className={`${DIALOG_LABEL} mb-1.5`}>Orientation</div>
        <div role="radiogroup" aria-label="Orientation" className={group}>
          {(["portrait", "landscape"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={!same && orientation === value}
              disabled={same}
              data-active={!same && orientation === value}
              className={choice(!same && orientation === value)}
              onClick={() => setOrientation(value)}
            >
              {value === "portrait" ? "Portrait" : "Landscape"}
            </button>
          ))}
        </div>
        <div className={`${DIALOG_LABEL} mb-1.5`}>Where</div>
        <div role="radiogroup" aria-label="Where" className={group.replace("mb-3 ", "")}>
          {(["before", "after"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={position === value}
              data-active={position === value}
              className={choice(position === value)}
              onClick={() => setPosition(value)}
            >
              {value === "before" ? "Above" : "Below"}
            </button>
          ))}
        </div>
        </div>
        <div className={DIALOG_FOOT}>
          <button
            type="button"
            className={buttonClass("ghost")}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className={buttonClass("primary")}
            onClick={() => {
              onClose();
              onAdd(position, same ? undefined : presetPageSizePt(sizeId, orientation) ?? undefined);
            }}
          >
            Add page
          </button>
        </div>
      </div>
    </DialogScrim>,
    document.body,
  );
}

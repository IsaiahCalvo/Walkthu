"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PAGE_SIZE_PRESETS, presetPageSizePt, type PageOrientation } from "@/lib/page-sizes";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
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
  const choice = (selected: boolean) =>
    `flex-1 rounded px-2 py-[6px] text-[12px] disabled:opacity-40 ${
      selected
        ? "bg-[var(--accent-bg)] text-[var(--accent)] font-medium"
        : "text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-elev-2)]"
    }`;
  return createPortal(
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/40 px-4"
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
        className="w-full max-w-[320px] rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] p-4 text-[var(--text-primary)] shadow-[0_8px_28px_rgba(0,0,0,0.4)]"
        style={{ fontFamily: FONT_FAMILY }}
      >
        <div className="text-[14px] font-medium">Add blank page</div>
        <div className="mb-3 text-[11px] text-[var(--text-muted)]">Next to {pageLabel}</div>
        <label className="mb-1 block text-[11px] text-[var(--text-muted)]" htmlFor="blank-page-size">
          Size
        </label>
        <select
          id="blank-page-size"
          value={sizeId}
          onChange={(event) => setSizeId(event.target.value)}
          className="mb-3 w-full rounded border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-[6px] text-[12px] text-[var(--text-primary)]"
        >
          <option value={SAME}>Same as this page</option>
          {PAGE_SIZE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label} ({preset.note})
            </option>
          ))}
        </select>
        <div className="mb-1 text-[11px] text-[var(--text-muted)]">Orientation</div>
        <div role="radiogroup" aria-label="Orientation" className="mb-3 flex gap-1 rounded border border-[var(--border-1)] p-[2px]">
          {(["portrait", "landscape"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={!same && orientation === value}
              disabled={same}
              className={choice(!same && orientation === value)}
              onClick={() => setOrientation(value)}
            >
              {value === "portrait" ? "Portrait" : "Landscape"}
            </button>
          ))}
        </div>
        <div className="mb-1 text-[11px] text-[var(--text-muted)]">Where</div>
        <div role="radiogroup" aria-label="Where" className="mb-4 flex gap-1 rounded border border-[var(--border-1)] p-[2px]">
          {(["before", "after"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={position === value}
              className={choice(position === value)}
              onClick={() => setPosition(value)}
            >
              {value === "before" ? "Above" : "Below"}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded px-3 py-[6px] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded bg-[var(--accent)] px-3 py-[6px] text-[12px] font-medium text-[var(--on-accent)]"
            onClick={() => {
              onClose();
              onAdd(position, same ? undefined : presetPageSizePt(sizeId, orientation) ?? undefined);
            }}
          >
            Add page
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

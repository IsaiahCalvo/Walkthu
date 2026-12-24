"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { DialogScrim } from "@/components/dialog-presence";
import {
  PAPER_TEMPLATES,
  TEMPLATE_GROUPS,
  templatePreviewPaths,
} from "@/vendor/survey-viewer/src/home/paperTemplates.js";
import { DialogCloseButton } from "../dialog-close-button";
import type { SheetPageActions } from "./floor-rail-sheets-panel";
import { shownPageSizePt } from "./survey-engine/open-sheets";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_LABEL,
  DIALOG_TITLE,
  buttonClass,
} from "../dialog-look";

const LETTER = { width: 612, height: 792 };
/** The colours the page itself prints, on its white sheet (Survey's paperTemplates.css). */
const TONES: Record<string, string> = { rule: "#b8cce6", major: "#7a9ecc", margin: "#e07373", ink: "#5a5a61" };

function PaperPreview({ id }: { id: string }) {
  const paths = templatePreviewPaths(id, LETTER) as Record<string, string>;
  return (
    <svg
      viewBox={`0 0 ${LETTER.width} ${LETTER.height}`}
      width="42"
      height="54"
      aria-hidden="true"
      className="block rounded-[2px] bg-white shadow-[0_0_0_1px_var(--edge)]"
    >
      {Object.entries(paths).map(([tone, d]) => (
        <path
          key={tone}
          d={d}
          stroke={TONES[tone] ?? TONES.rule}
          strokeWidth={tone === "rule" ? 0.5 : 0.8}
          vectorEffect="non-scaling-stroke"
          fill="none"
        />
      ))}
    </svg>
  );
}

/**
 * Adds the paper below a page, sized as that page shows. Beside a turned page
 * its lines still run across, as Survey's do, so it takes the turned shape
 * and not the turn.
 */
export async function addTemplatePage(actions: SheetPageActions | undefined, pageKey: string, paper: string) {
  const size = actions?.isPageTurned?.(pageKey) ? await shownPageSizePt(pageKey) : null;
  actions?.onInsertBlankPage?.(pageKey, "after", size ?? undefined, paper);
}

/**
 * Survey's Template page picker (PageTemplatePicker.jsx): a tap on a paper
 * adds the page below at once, sized like the page above it.
 */
export function TemplatePageDialog({ onPick, onClose }: { onPick: (paper: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("[data-paper-template]")?.focus({ preventScroll: true });
  }, []);
  return createPortal(
    <DialogScrim
      onClose={onClose}
      className="z-[1300]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Template page"
        data-page-template-picker=""
        className={`${DIALOG_CARD} flex max-h-[calc(100dvh-32px)] max-w-[640px] flex-col`}
        style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
      >
        <div className={DIALOG_HEAD}>
          <div className={DIALOG_TITLE}>Template page</div>
          <DialogCloseButton onClick={onClose} />
        </div>
        <div className={`${DIALOG_BODY} grid min-h-0 gap-3 overflow-y-auto pt-px`}>
          {TEMPLATE_GROUPS.map((group) => (
            <div key={group.id} role="group" aria-label={group.label}>
              <div className={`${DIALOG_LABEL} mb-1.5`}>{group.label}</div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-1.5">
                {PAPER_TEMPLATES.filter((paper) => paper.group === group.id && paper.id !== "blank").map((paper) => (
                  <button
                    key={paper.id}
                    type="button"
                    data-paper-template={paper.id}
                    className="flex min-h-11 cursor-pointer flex-col items-center gap-[5px] rounded-[8px] border border-[var(--rule)] bg-transparent px-1 py-[7px] text-center text-[12px] leading-[1.25] text-[var(--ink-soft)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--state-hover)] hover:text-[var(--ink)] active:bg-[var(--state-pressed)] active:duration-0"
                    onClick={() => {
                      onClose();
                      onPick(paper.id);
                    }}
                  >
                    <PaperPreview id={paper.id} />
                    <span>{paper.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" className={buttonClass("ghost")} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </DialogScrim>,
    document.body,
  );
}

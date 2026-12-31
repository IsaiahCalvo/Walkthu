"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { DialogScrim } from "@/components/dialog-presence";
import {
  applyToPagesTargets,
} from "@/vendor/survey-viewer/src/utils/applyToPages.js";
import { DialogCloseButton } from "../../dialog-close-button";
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
} from "../../dialog-look";
import { PICK_OFF, PICK_ON } from "../../upload/home/home-control-classes";

/**
 * Where the copies go, as Survey's (src/components/ApplyToPagesDialog.jsx):
 * all pages, or the pages typed (2-5, 8). The page the marks came from is
 * skipped. Enter applies.
 */
export function ApplyToPagesDialog({
  pageCount,
  sourcePage,
  markCount,
  onApply,
  onClose,
}: {
  pageCount: number;
  sourcePage: number;
  markCount: number;
  onApply: (pages: number[]) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"all" | "pages">("all");
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const target = applyToPagesTargets({ mode, text, pageCount, sourcePage });
  const showError = Boolean(target.error) && (tried || mode === "all");
  const what = markCount === 1 ? "this mark" : `these ${markCount} marks`;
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
        aria-label="Apply to pages"
        data-apply-to-pages-dialog=""
        className={`${DIALOG_CARD} max-w-[380px]`}
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (target.error) return;
          onClose();
          onApply(target.pages);
        }}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <div className={DIALOG_TITLE}>Apply to pages</div>
            <div className={DIALOG_SUB}>{`A copy of ${what} goes in the same spot on each page.`}</div>
          </div>
          <DialogCloseButton onClick={onClose} />
        </div>
        <div className={DIALOG_BODY}>
          <div
            role="radiogroup"
            aria-label="Which pages"
            className="flex overflow-hidden rounded-[6px] border border-[var(--rule-strong)] bg-[var(--paper-deep)]"
          >
            {(["all", "pages"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                data-active={mode === value}
                className={`h-7 flex-1 px-2.5 text-[12px] pointer-coarse:h-11 pointer-coarse:text-[14px] [&+&]:border-l [&+&]:border-[var(--rule-strong)] ${
                  mode === value ? `${PICK_ON} font-semibold` : PICK_OFF
                }`}
                onClick={() => {
                  setMode(value);
                  setTried(false);
                }}
              >
                {value === "all" ? "All pages" : "Pages"}
              </button>
            ))}
          </div>
          {mode === "pages" ? (
            <label className="mt-3 block">
              <span className={`${DIALOG_LABEL} mb-1.5 block`}>Pages, such as 2-5, 8</span>
              <input
                autoFocus
                type="text"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Pages"
                value={text}
                placeholder={pageCount > 1 ? `1-${pageCount}` : "1"}
                onChange={(event) => {
                  setText(event.target.value.replace(/[\u2013\u2014]/g, "-"));
                  setTried(false);
                }}
                className={DIALOG_INPUT}
              />
            </label>
          ) : null}
          {showError ? (
            <div role="alert" className="mt-2 text-[12px] text-[var(--danger-text)]">
              {target.error}
            </div>
          ) : null}
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" className={buttonClass("ghost")} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={buttonClass("primary")} disabled={showError}>
            {target.error
              ? "Apply"
              : `Apply to ${target.pages.length === 1 ? "1 page" : `${target.pages.length} pages`}`}
          </button>
        </div>
      </form>
    </DialogScrim>,
    document.body,
  );
}

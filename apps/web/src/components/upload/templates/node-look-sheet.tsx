"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_TITLE, buttonClass } from "@/components/dialog-look";
import { useDialogFocus } from "@/lib/dialog-focus";
import { prefersReducedMotion } from "@/lib/drag-motion";
import { useKeepFocusedFieldInView } from "./keep-field-in-view";

/** A sheet leaves on the dialog exit time (SUITE-RULES Motion: 120ms). */
const SHEET_EXIT_MS = 120;

export const NOTHING_TO_SAVE_REASON = "Nothing to save yet. Change the look first.";

/**
 * The picked Category's Node look on a phone: a sheet that rises from the
 * foot of the screen over the open template, as Survey's phone opens a
 * Category's colours, with Survey's grab handle (a 36x4 bar on a 20px row).
 * It sits in the part of the screen the keyboard leaves (the app viewport),
 * so the keyboard never covers a field or the footer, and a focused field
 * scrolls into sight. Tab stays inside it. The cross, Escape or the scrim
 * close it (the panel saves the look on the way out, as Survey does);
 * Cancel drops the edits. It leaves with the dialog exit motion.
 */
export function NodeLookSheet({
  categoryName,
  dirty,
  pending,
  readOnly = false,
  onClose,
  onCancel,
  onSave,
  children,
}: {
  categoryName: string;
  /** The look has edits that aren't saved yet. */
  dirty: boolean;
  pending: boolean;
  /** A template someone else owns: the look shows, nothing saves. */
  readOnly?: boolean;
  /** The cross, Escape or the scrim: the panel saves edits, then shuts it. */
  onClose: () => void;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLDivElement>(null);
  const keepFocus = useDialogFocus(card);
  const [leaving, setLeaving] = useState(false);
  const [saveHint, setSaveHint] = useState(false);
  useKeepFocusedFieldInView(body);
  // Focus the cross only after useDialogFocus noted the opener (the tile), so
  // closing gives focus back to it.
  useLayoutEffect(() => {
    closeButton.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);
  const pressedGround = useRef(false);
  const leave = (then: () => void) => {
    if (leaving) return;
    if (prefersReducedMotion()) {
      then();
      return;
    }
    setLeaving(true);
    window.setTimeout(then, SHEET_EXIT_MS);
  };
  return (
    <div
      data-leaving={leaving ? "" : undefined}
      className={`fixed inset-x-0 z-[120] flex items-end bg-[var(--scrim)] backdrop-blur-[8px] ${
        leaving
          ? "pointer-events-none [animation:wt-scrim-out_var(--motion-dialog-exit)_var(--ease-in)_forwards]"
          : "[animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)]"
      }`}
      // The visible part of the screen: above the keyboard when it is up.
      style={{ top: "var(--app-viewport-top, 0px)", height: "var(--app-viewport-height, 100dvh)" }}
      onPointerDown={(event) => {
        pressedGround.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const ground = pressedGround.current && event.target === event.currentTarget;
        pressedGround.current = false;
        if (ground) leave(onClose);
      }}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="node-look-sheet-title"
        data-testid="node-look-sheet"
        className={`flex w-full flex-col overflow-hidden rounded-t-[12px] border border-b-0 border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)] shadow-[var(--shadow-dialog)] ${
          leaving
            ? "[animation:wt-card-out-up_var(--motion-dialog-exit)_var(--ease-in)_forwards]"
            : "[animation:wt-card-in-up_var(--motion-panel)_var(--ease-out)]"
        }`}
        style={{ maxHeight: "calc(var(--app-viewport-height, 100dvh) * 0.88)" }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            leave(onClose);
            return;
          }
          keepFocus(event);
        }}
      >
        {/* Survey's grab handle: a 36x4 bar centred on a 20px row. */}
        <div aria-hidden="true" data-testid="node-look-sheet-handle" className="flex h-5 shrink-0 items-center justify-center">
          <span className="h-1 w-9 rounded-[2px] bg-[var(--edge)]" />
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--rule)] px-4 pb-2">
          <div className="min-w-0">
            <h2 id="node-look-sheet-title" className={DIALOG_TITLE}>
              Node look
            </h2>
            <p className="truncate text-[12px] text-[var(--ink-muted)]">{categoryName}</p>
          </div>
          <div ref={closeButton} className="shrink-0">
            <DialogCloseButton onClick={() => leave(onClose)} touchTarget />
          </div>
        </div>
        <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
          {children}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--rule)] bg-[var(--paper-deep)] px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
          {saveHint && !dirty ? (
            <p id="node-look-save-hint" role="status" className="mr-auto text-[12px] text-[var(--ink-muted)]">
              {NOTHING_TO_SAVE_REASON}
            </p>
          ) : null}
          {readOnly ? (
            <button type="button" onClick={() => leave(onClose)} className={buttonClass("ghost", "md")}>
              Close
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => leave(onCancel)}
                disabled={pending}
                className={buttonClass("ghost", "md")}
              >
                Cancel
              </button>
              <button
                type="button"
                // Nothing to save: it stays reachable and a tap says why
                // (a disabled button told a finger nothing).
                aria-disabled={!dirty || undefined}
                aria-describedby={saveHint && !dirty ? "node-look-save-hint" : undefined}
                onClick={() => {
                  if (!dirty) {
                    setSaveHint(true);
                    return;
                  }
                  leave(onSave);
                }}
                disabled={pending}
                data-tip={!dirty && !pending ? NOTHING_TO_SAVE_REASON : undefined}
                data-tip-side="above"
                className={`${buttonClass("primary", "md")} ${!dirty ? "cursor-not-allowed" : ""}`}
                // The disabled look, inline so it beats the coral fill.
                style={
                  !dirty
                    ? { background: "var(--bg-elev-1)", borderColor: "var(--border-1)", color: "var(--disabled-ink)" }
                    : undefined
                }
              >
                {pending ? "Saving…" : "Save"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

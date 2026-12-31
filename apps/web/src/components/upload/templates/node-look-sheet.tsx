"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PhoneSheet } from "@/components/phone-sheet";
import { buttonClass } from "@/components/dialog-look";
import { MOTION_MS, prefersReducedMotion } from "@/lib/motion";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";
import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";

export const NOTHING_TO_SAVE_REASON = "Nothing to save yet. Change the look first.";

/**
 * The picked Category's Node look on a phone: the suite's one phone sheet
 * (components/phone-sheet, Survey's useMobileSheetMotion), as the viewer's
 * sheets are. It rises from the foot of the screen over the open template
 * with Survey's grab handle; a drag down or a flick on the handle or the
 * head closes it, as do the cross, Escape, the dimmed backdrop and the back
 * gesture (lib/back-layer.ts). It stands on the keyboard, so a field is never
 * under the keys, and a focused field scrolls into sight. Tab stays inside.
 *
 * Closing any of those ways saves the look on the way out (the panel's
 * onClose, as Survey does); Cancel drops the edits. Cancel and Save stay
 * pinned at its foot, under the scrolling look. The sheet slides out before
 * the panel unmounts it.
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
  /** The cross, Escape, the backdrop, a drag down or Back: the panel saves edits, then shuts it. */
  onClose: () => void;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [saveHint, setSaveHint] = useState(false);
  const leaving = useRef(false);
  const callOff = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    callOff.current?.();
  }, []);
  // Slide out first, then let the panel act (and unmount the sheet).
  const leave = useCallback((then: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    setOpen(false);
    if (prefersReducedMotion()) {
      then();
      return;
    }
    callOff.current = afterExit(then, MOTION_MS.panel);
  }, []);
  const close = useCallback(() => leave(onClose), [leave, onClose]);

  const footer = readOnly ? (
    <button type="button" onClick={close} className={buttonClass("ghost")}>
      Close
    </button>
  ) : (
    <>
      {saveHint && !dirty ? (
        <p id="node-look-save-hint" role="status" className="mr-auto text-[12px] text-[var(--ink-muted)]">
          {NOTHING_TO_SAVE_REASON}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => leave(onCancel)}
        disabled={pending}
        className={buttonClass("ghost")}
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
        className={`${buttonClass("primary")} ${!dirty ? "cursor-not-allowed" : ""}`}
        // The disabled look, inline so it beats the coral fill.
        style={
          !dirty
            ? { background: "var(--bg-elev-1)", borderColor: "var(--border-1)", color: "var(--disabled-ink)" }
            : undefined
        }
      >
        <BusyLabel busy={pending} doing="Saving…">Save</BusyLabel>
      </button>
    </>
  );

  return (
    <PhoneSheet
      open={open}
      onClose={close}
      label="Node look"
      closeLabel="Close"
      title="Node look"
      subtitle={categoryName}
      testId="node-look-sheet"
      tall
      footer={footer}
    >
      <div className="pb-3">{children}</div>
    </PhoneSheet>
  );
}

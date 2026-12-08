"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_SCRIM,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "@/components/dialog-look";
import { useDialogFocus } from "@/lib/dialog-focus";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  /** A red button for a delete; the main coral one otherwise. */
  danger?: boolean;
};

/**
 * The app's own "are you sure?" box, in place of the browser's
 * window.confirm, which ignores the theme. `confirm()` resolves true or false.
 */
export function useConfirmDialog(): {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  dialog: ReactNode;
} {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolveRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolveRef.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);

  // On <body>, so a row that moves (a dragged bookmark, a glide) can't trap
  // the fixed box inside itself.
  const dialog =
    options && typeof document !== "undefined"
      ? createPortal(
          <ConfirmDialog
            options={options}
            // A double-clicked button must not also click what the box covered.
            onCancel={() => {
              swallowTrailingClicks();
              settle(false);
            }}
            onConfirm={() => {
              swallowTrailingClicks();
              settle(true);
            }}
          />,
          document.body,
        )
      : null;

  return { confirm, dialog };
}

export function ConfirmDialog({
  options,
  onCancel,
  onConfirm,
}: {
  options: ConfirmOptions;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  // Tab stays inside the box, and focus goes back to what opened it (#967).
  const keepFocus = useDialogFocus(card);
  // Focus the answer only after useDialogFocus has noted the opener:
  // autoFocus would run first and leave nothing to give focus back to.
  useLayoutEffect(() => confirmButton.current?.focus({ preventScroll: true }), []);
  return (
    <div
      className={`${DIALOG_SCRIM} z-[220]`}
      // React passes portal events up to the row that opened the box; stop
      // them so a click here never also picks or drags that row.
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target !== event.currentTarget) return;
        // No mousedown after this, so the press doesn't move focus to the
        // page once the box is gone: focus goes back to its opener (#967).
        event.preventDefault();
        onCancel();
      }}
    >
      <div
        ref={card}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby={options.message ? "confirm-dialog-message" : undefined}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
            return;
          }
          keepFocus(event);
        }}
        className={`${DIALOG_CARD} max-w-[380px]`}
      >
        {/* Survey's DialogCard: the message sits in the head, 8px under the title. */}
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <h2 id="confirm-dialog-title" className={DIALOG_TITLE}>
              {options.title}
            </h2>
            {options.message ? (
              <p id="confirm-dialog-message" className={DIALOG_SUB}>
                {options.message}
              </p>
            ) : null}
          </div>
          <DialogCloseButton onClick={onCancel} />
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" onClick={onCancel} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button
            ref={confirmButton}
            type="button"
            onClick={onConfirm}
            className={buttonClass(options.danger ? "danger" : "primary")}
          >
            {options.confirmLabel ?? "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}

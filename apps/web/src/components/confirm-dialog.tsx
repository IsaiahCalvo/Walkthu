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
  /**
   * A third answer between Cancel and the main one, such as Discard beside
   * Save. Only `choose()` reads it.
   */
  secondaryLabel?: string;
};

/** What `choose()` resolves to: the main button, the third one, or neither. */
export type ConfirmChoice = "confirm" | "secondary" | "cancel";

/**
 * The app's own "are you sure?" box, in place of the browser's
 * window.confirm, which ignores the theme. `confirm()` resolves true or false.
 */
export function useConfirmDialog(): {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** The same box with a third answer (`secondaryLabel`), such as Save / Discard / Cancel. */
  choose: (options: ConfirmOptions) => Promise<ConfirmChoice>;
  dialog: ReactNode;
} {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolveRef = useRef<((value: ConfirmChoice) => void) | null>(null);

  const settle = useCallback((value: ConfirmChoice) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setOptions(null);
  }, []);

  const choose = useCallback((next: ConfirmOptions) => {
    resolveRef.current?.("cancel");
    setOptions(next);
    return new Promise<ConfirmChoice>((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);

  const confirm = useCallback(
    (next: ConfirmOptions) =>
      choose({ ...next, secondaryLabel: undefined }).then((choice) => choice === "confirm"),
    [choose],
  );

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
              settle("cancel");
            }}
            onConfirm={() => {
              swallowTrailingClicks();
              settle("confirm");
            }}
            onSecondary={
              options.secondaryLabel
                ? () => {
                    swallowTrailingClicks();
                    settle("secondary");
                  }
                : undefined
            }
          />,
          document.body,
        )
      : null;

  return { confirm, choose, dialog };
}

export function ConfirmDialog({
  options,
  onCancel,
  onConfirm,
  onSecondary,
}: {
  options: ConfirmOptions;
  onCancel: () => void;
  onConfirm: () => void;
  /** Shown only with `options.secondaryLabel`. */
  onSecondary?: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  // Tab stays inside the box, and focus goes back to what opened it (#967).
  const keepFocus = useDialogFocus(card);
  const pressedGround = useRef(false);
  // Focus the answer only after useDialogFocus has noted the opener:
  // autoFocus would run first and leave nothing to give focus back to.
  useLayoutEffect(() => confirmButton.current?.focus({ preventScroll: true }), []);
  return (
    <div
      className={`${DIALOG_SCRIM} z-[220]`}
      // React passes portal events up to the row that opened the box; stop
      // them so a click here never also picks or drags that row.
      onPointerDown={(event) => {
        event.stopPropagation();
        pressedGround.current = event.target === event.currentTarget;
        // No mousedown after this, so the press doesn't move focus to the
        // page once the box is gone: focus goes back to its opener (#967).
        if (pressedGround.current) event.preventDefault();
      }}
      // A press that lets go inside the box is not a click on the ground,
      // though the browser aims that click at the ground (tester on 968).
      onPointerUp={(event) => {
        if (event.target !== event.currentTarget) pressedGround.current = false;
      }}
      // The ground closes the box on the click, not the press: closed on the
      // press, a tap's click landed on the link under it (tester on 968).
      onClick={(event) => {
        event.stopPropagation();
        const ground = pressedGround.current && event.target === event.currentTarget;
        pressedGround.current = false;
        if (ground) onCancel();
      }}
    >
      <div
        ref={card}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby={options.message ? "confirm-dialog-message" : undefined}
        // A press on the title or the message focuses the box, not the page,
        // so Escape still closes it (tester on 968).
        tabIndex={-1}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
            return;
          }
          keepFocus(event);
        }}
        className={`${DIALOG_CARD} max-w-[380px] outline-none`}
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
          {onSecondary && options.secondaryLabel ? (
            <button type="button" onClick={onSecondary} className={buttonClass("ghost")}>
              {options.secondaryLabel}
            </button>
          ) : null}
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

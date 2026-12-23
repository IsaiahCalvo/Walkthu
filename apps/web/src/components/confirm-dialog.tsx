"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_SUB,
  DIALOG_TITLE,
  DIALOG_EXIT_MS,
  buttonClass,
  dialogLeavingProps,
} from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { useKeptWhileLeaving } from "@/components/upload/home/home-popover";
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
  // It stays for the dialog exit, showing what it asked (KAL-907 round 5).
  const shown = useKeptWhileLeaving(options, DIALOG_EXIT_MS);
  const dialog =
    shown && typeof document !== "undefined"
      ? createPortal(
          <ConfirmDialog
            leaving={!options}
            options={shown}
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
  leaving = false,
}: {
  leaving?: boolean;
  options: ConfirmOptions;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  // Tab stays inside the box, and focus goes back to what opened it (#967).
  const keepFocus = useDialogFocus(card, !leaving);
  const pressedGround = useRef(false);
  // The close button takes the focus, as in Survey's ConfirmModal, so a stray
  // Enter never deletes. Only after useDialogFocus has noted the opener:
  // autoFocus would run first and leave nothing to give focus back to.
  useLayoutEffect(() => card.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  return (
    <DialogScrim
      onBack={leaving ? undefined : onCancel}
      className="z-[220]"
      {...dialogLeavingProps(leaving)}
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
          <button
            type="button"
            onClick={onConfirm}
            className={buttonClass(options.danger ? "danger" : "primary")}
          >
            {options.confirmLabel ?? "OK"}
          </button>
        </div>
      </div>
    </DialogScrim>
  );
}

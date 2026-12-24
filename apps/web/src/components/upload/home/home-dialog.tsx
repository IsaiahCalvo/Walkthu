"use client";

import { useId, type FormEventHandler, type ReactNode } from "react";
import { DIALOG_BODY, DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_SUB, DIALOG_TITLE } from "@/components/dialog-look";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DialogScrim } from "@/components/dialog-presence";

/**
 * A Home dialog as Survey's DialogCard lays it out: the title (and a quiet
 * line under it), the body, which scrolls when the window is short, and the
 * buttons on the footer. A press on the dim closes it, never while busy.
 */
export function HomeDialog({
  title, sub, width, busy = false, onClose, onSubmit, footer, children, testId, layer = "z-[120]",
}: {
  title: string;
  sub?: ReactNode;
  /** The card's full width, in px. */
  width: number;
  busy?: boolean;
  onClose: () => void;
  /** With it the card is a form, so Enter in a field saves. */
  onSubmit?: () => void;
  footer?: ReactNode;
  children?: ReactNode;
  testId?: string;
  /** A dialog over another dialog takes a higher one. */
  layer?: "z-[120]" | "z-[130]";
}) {
  const titleId = useId();
  const Card = onSubmit ? "form" : "div";
  const submit: FormEventHandler | undefined = onSubmit && ((event) => {
    event.preventDefault();
    event.stopPropagation();
    onSubmit();
  });
  return (
    <DialogScrim
      onClose={onClose}
      busy={busy}
      className={layer}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget || busy) return;
        event.preventDefault();
        onClose();
      }}
    >
      <Card
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        className={`${DIALOG_CARD} flex max-h-[calc(100dvh-32px)] flex-col`}
        style={{ maxWidth: width }}
        onSubmit={submit as never}
      >
        <div className={`${DIALOG_HEAD} shrink-0`}>
          <div className="min-w-0">
            <h2 id={titleId} className={`${DIALOG_TITLE} [overflow-wrap:anywhere]`}>{title}</h2>
            {sub ? <p className={`${DIALOG_SUB} [overflow-wrap:anywhere]`}>{sub}</p> : null}
          </div>
          <DialogCloseButton onClick={onClose} disabled={busy} touchTarget />
        </div>
        {children ? <div className={`${DIALOG_BODY} min-h-0 flex-1 overflow-y-auto`}>{children}</div> : null}
        {footer ? <div className={`${DIALOG_FOOT} shrink-0`}>{footer}</div> : null}
      </Card>
    </DialogScrim>
  );
}

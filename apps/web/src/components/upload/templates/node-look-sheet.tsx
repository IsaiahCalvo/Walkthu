"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_TITLE, buttonClass } from "@/components/dialog-look";
import { useDialogFocus } from "@/lib/dialog-focus";

/**
 * The picked Category's Node look on a phone: a sheet that rises from the
 * foot of the screen over the open template, as Survey's phone opens a
 * Category's colours. Tab stays inside it, Escape or the cross closes it, and
 * Cancel and Save stay pinned at its foot above the home bar while the look
 * scrolls. The desktop keeps the look as the page's third card.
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
  /** The cross, Escape or the scrim: the panel asks first about unsaved edits. */
  onClose: () => void;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLDivElement>(null);
  const keepFocus = useDialogFocus(card);
  // Focus the cross only after useDialogFocus noted the opener (the tile), so
  // closing gives focus back to it.
  useLayoutEffect(() => {
    closeButton.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);
  const pressedGround = useRef(false);
  return (
    <div
      className="fixed inset-0 z-[120] flex items-end bg-[var(--scrim)] backdrop-blur-[8px] [animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)]"
      onPointerDown={(event) => {
        pressedGround.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const ground = pressedGround.current && event.target === event.currentTarget;
        pressedGround.current = false;
        if (ground) onClose();
      }}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="node-look-sheet-title"
        data-testid="node-look-sheet"
        className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[12px] border border-b-0 border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)] shadow-[var(--shadow-dialog)] [animation:wt-card-in-up_var(--motion-panel)_var(--ease-out)]"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            onClose();
            return;
          }
          keepFocus(event);
        }}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--rule)] px-4 py-2">
          <div className="min-w-0">
            <h2 id="node-look-sheet-title" className={DIALOG_TITLE}>
              Node look
            </h2>
            <p className="truncate text-[12px] text-[var(--ink-muted)]">{categoryName}</p>
          </div>
          <div ref={closeButton} className="shrink-0">
            <DialogCloseButton onClick={onClose} touchTarget />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">{children}</div>
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--rule)] bg-[var(--paper-deep)] px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
          {readOnly ? (
            <button type="button" onClick={onClose} className={buttonClass("ghost", "md")}>
              Close
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onCancel}
                disabled={pending}
                className={buttonClass("ghost", "md")}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onSave}
                disabled={pending || !dirty}
                data-tip={!dirty && !pending ? "Nothing to save yet" : undefined}
                data-tip-side="above"
                className={buttonClass("primary", "md")}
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

"use client";

import { useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_BODY, DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_INPUT, DIALOG_LABEL, DIALOG_SCRIM, DIALOG_SUB, DIALOG_TITLE,
  buttonClass, dialogLeavingProps,
} from "@/components/dialog-look";
import { useModalTrap } from "@/lib/dialog-focus";

/**
 * Survey's "Delete account" box over Settings. Words under the row opened
 * below the fold, so the button seemed to do nothing.
 */
export function DeleteAccountDialog({ email, pending, error, leaving = false, onDelete, onClose }: {
  email: string;
  pending: boolean;
  error: string | null;
  leaving?: boolean;
  onDelete: (confirmation: string) => void;
  onClose: () => void;
}) {
  const card = useRef<HTMLFormElement>(null);
  useModalTrap(card);
  const [typed, setTyped] = useState("");
  const confirmed = Boolean(email) && typed.trim().toLowerCase() === email.trim().toLowerCase();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (confirmed && !pending) onDelete(typed);
  }

  return createPortal(
    <div
      className={`${DIALOG_SCRIM} z-[210]`}
      {...dialogLeavingProps(leaving)}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !pending) onClose();
      }}
      onKeyDown={(event) => {
        // Escape is this box's, not Settings' under it.
        event.stopPropagation();
        if (event.key === "Escape" && !pending) onClose();
      }}
    >
      <form ref={card} role="dialog" aria-modal="true" aria-labelledby="delete-account-title" aria-describedby="delete-account-words" onSubmit={submit} className={`${DIALOG_CARD} max-w-[400px]`}>
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <h2 id="delete-account-title" className={DIALOG_TITLE}>Delete account</h2>
            <p id="delete-account-words" className={DIALOG_SUB}>
              This can&rsquo;t be undone. It removes your account and personal
              content. Shared Company content passes to another member when
              there is one. A Company with no other member is removed. Files
              already downloaded by recipients are not affected.
            </p>
          </div>
          <DialogCloseButton onClick={onClose} disabled={pending} />
        </div>
        <label className={`${DIALOG_BODY} block`}>
          <span className={`mb-1.5 block ${DIALOG_LABEL}`}>Type {email} to confirm</span>
          <input
            autoFocus
            type="email"
            autoComplete="off"
            value={typed}
            disabled={pending}
            onChange={(event) => setTyped(event.target.value)}
            className={DIALOG_INPUT}
          />
        </label>
        {error ? <p role="alert" className={`${DIALOG_BODY} text-[12px] text-[var(--danger-text)]`}>{error}</p> : null}
        <div className={DIALOG_FOOT}>
          <button type="button" onClick={onClose} disabled={pending} className={buttonClass("ghost")}>Cancel</button>
          <button type="submit" disabled={!confirmed || pending} aria-busy={pending || undefined} className={buttonClass("danger")}>
            {pending ? "Deleting account…" : "Permanently delete account"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

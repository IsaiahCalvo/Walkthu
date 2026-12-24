"use client";

import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_BODY, DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_INPUT, DIALOG_LABEL, DIALOG_SUB, DIALOG_TITLE,
  buttonClass, dialogLeavingProps,
} from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { ACCOUNT_DELETION_CONFIRMATION, isAccountDeletionConfirmed } from "@/lib/account-deletion-words";

/**
 * The first of the two questions behind Delete account, in the words all
 * three apps use (Plot's src/suite/account-deletion.ts, KAL-1001): what goes,
 * from which apps, and DELETE typed to go on. The second is the app's own
 * confirm box. A Kal Voe account is one account for all three.
 */
export function DeleteAccountDialog({ leaving = false, onContinue, onClose }: {
  leaving?: boolean;
  onContinue: (typed: string) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const confirmed = isAccountDeletionConfirmed(typed);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (confirmed) onContinue(typed);
  }

  return createPortal(
    <DialogScrim
      className="z-[210]"
      {...dialogLeavingProps(leaving)}
      onClose={leaving ? undefined : onClose}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      // Keys here are this box's, not Settings' under it.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
        aria-describedby="delete-account-words"
        onSubmit={submit}
        className={`${DIALOG_CARD} max-w-[400px]`}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <h2 id="delete-account-title" className={DIALOG_TITLE}>Delete account</h2>
            <p id="delete-account-words" className={DIALOG_SUB}>
              This permanently removes your account, your documents, projects, issues, survey photos and audio, and
              the Walkthru walks you own, also for everyone you shared them with. Documents other people own stay
              with them, and walks in a shared Walkthru organization go to its next member. It is one account for
              Survey, Walkthru and Plot, so it is removed from all three.
            </p>
          </div>
          <DialogCloseButton onClick={onClose} />
        </div>
        <label className={`${DIALOG_BODY} block`}>
          <span className={`mb-1.5 block ${DIALOG_LABEL}`}>Type {ACCOUNT_DELETION_CONFIRMATION} to continue</span>
          <input
            data-autofocus=""
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className={DIALOG_INPUT}
          />
        </label>
        <div className={DIALOG_FOOT}>
          <button type="button" onClick={onClose} className={buttonClass("ghost")}>Cancel</button>
          <button type="submit" disabled={!confirmed} className={buttonClass("danger")}>Continue</button>
        </div>
      </form>
    </DialogScrim>,
    document.body,
  );
}

"use client";

import { useRef, useState, type FormEvent } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_SCRIM,
  DIALOG_TITLE,
  buttonClass,
  dialogLeavingProps,
} from "@/components/dialog-look";
import { Spinner } from "@/components/spinner";
import { useBackLayer } from "@/lib/back-layer";
import { useModalTrap } from "@/lib/dialog-focus";

/**
 * Survey's two questions (Dashboard.jsx hubToggleDocumentLock): "Lock this
 * document?" with an optional label, or "Unlock for editing?". `onConfirm`
 * answers with words to show, or null when it worked.
 */
export function DocumentLockDialog({ unlock, onConfirm, onClose, leaving = false }: {
  unlock: boolean;
  onConfirm: (label: string) => Promise<string | null>;
  onClose: () => void;
  leaving?: boolean;
}) {
  const dialog = useRef<HTMLFormElement>(null);
  useModalTrap(dialog);
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useBackLayer(!leaving, () => { if (!saving) onClose(); });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const failure = await onConfirm(label.trim());
    setSaving(false);
    if (failure) setError(failure);
    else onClose();
  }

  return (
    <div
      className={`${DIALOG_SCRIM} z-[210]`}
      {...dialogLeavingProps(leaving)}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="document-lock-title"
        aria-describedby="document-lock-message"
        data-testid="document-lock-dialog"
        onSubmit={(event) => void submit(event)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !saving) onClose();
        }}
        className={`${DIALOG_CARD} max-w-[380px]`}
      >
        <div className={DIALOG_HEAD}>
          <h2 id="document-lock-title" className={DIALOG_TITLE}>{unlock ? "Unlock for editing?" : "Lock this document?"}</h2>
          <DialogCloseButton onClick={onClose} disabled={saving} />
        </div>
        <div className={`${DIALOG_BODY} grid gap-3.5`}>
          <p id="document-lock-message" className="text-[13px] leading-[1.5] text-[var(--ink-soft)]">
            {unlock ? "This re-enables changes from everyone with edit access." : "It becomes read-only for everyone."}
          </p>
          {unlock ? null : (
            <label>
              <span className={`${DIALOG_LABEL} mb-1.5 block`}>Optional label</span>
              <input
                autoFocus
                value={label}
                maxLength={120}
                placeholder="e.g. Final v1"
                disabled={saving}
                onChange={(event) => setLabel(event.target.value)}
                className={`${DIALOG_INPUT} phone:text-[16px]`}
              />
            </label>
          )}
          {error ? <p role="alert" className="text-[12px] text-[var(--danger-text)]">{error}</p> : null}
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" onClick={onClose} disabled={saving} className={buttonClass("ghost")}>Cancel</button>
          <button type="submit" autoFocus={unlock} disabled={saving} aria-busy={saving || undefined} className={buttonClass("primary")}>
            {saving ? <Spinner size={12} /> : null}
            {unlock ? "Unlock" : "Lock document"}
          </button>
        </div>
      </form>
    </div>
  );
}

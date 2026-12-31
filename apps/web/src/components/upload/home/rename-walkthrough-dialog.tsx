"use client";

import { useRef, useState, type FormEvent } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_SCRIM,
  DIALOG_TITLE,
  buttonClass, dialogLeavingProps } from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { useModalTrap } from "@/lib/dialog-focus";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

/** Rename a walkthrough from Home. `onSave` returns an error to show, or null. */
export function RenameWalkthroughDialog({
  initialName,
  onSave,
  onClose,
  title = "Rename document",
  fieldLabel,
  maxLength = 200,
  leaving = false,
}: {
  /** Closed and fading out (KAL-907 round 5). */
  leaving?: boolean;
  initialName: string;
  /** The same dialog renames a project (KAL-932). */
  title?: string;
  /** The words over the field. A document's field says "Name". */
  fieldLabel?: string;
  maxLength?: number;
  onSave: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLFormElement>(null);
  // Tab stays in the dialog, and focus goes back after it (#702).
  useModalTrap(dialog);
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Here, not in who opens it: a document's Rename had no Back (KAL-1018).
  useBackLayer(!leaving, () => { if (!saving) onClose(); });

  // Off while there is nothing to save, so a press always does something.
  const trimmed = name.trim();
  const canSave = Boolean(trimmed) && trimmed !== initialName.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError(null);
    let failure: string | null;
    try {
      failure = await onSave(trimmed);
    } catch (error) {
      // A save that throws must not leave the dialog on "Saving…" (#1029).
      failure = unplannedFailureWords("Couldn’t save the name", error);
    }
    setSaving(false);
    if (failure) setError(failure);
    else onClose();
  }

  // Rendered inside Home (not portalled) so it keeps Home's palette vars.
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
        aria-labelledby="rename-walkthrough-title"
        onSubmit={submit}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !saving) onClose();
        }}
        className={`${DIALOG_CARD} max-w-[380px]`}
      >
        <div className={DIALOG_HEAD}>
          <h2 id="rename-walkthrough-title" className={DIALOG_TITLE}>
            {title}
          </h2>
          <DialogCloseButton onClick={onClose} disabled={saving} />
        </div>
        <label className={`${DIALOG_BODY} block`}>
          <span className={"mb-1.5 block text-[11px] leading-[1.5] text-[var(--ink-muted)]"}>{fieldLabel ?? "Name"}</span>
          <input
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={maxLength}
            aria-label={fieldLabel ?? "Document name"}
            className={DIALOG_INPUT}
          />
          {error ? (
            <p role="alert" className="mt-2 text-[12px]" style={{ color: "var(--danger-text)" }}>
              {error}
            </p>
          ) : null}
        </label>
        <div className={DIALOG_FOOT}>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className={buttonClass("ghost")}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !canSave}
            aria-busy={saving || undefined}
            className={buttonClass("primary")}
          >
            <BusyLabel busy={saving} doing="Saving…">Save</BusyLabel>
          </button>
        </div>
      </form>
    </div>
  );
}

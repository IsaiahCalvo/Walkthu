"use client";

import { useState, type FormEvent } from "react";

/** Rename a walkthrough from Home. `onSave` returns an error to show, or null. */
export function RenameWalkthroughDialog({
  initialName,
  onSave,
  onClose,
}: {
  initialName: string;
  onSave: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name cannot be blank.");
      return;
    }
    if (trimmed === initialName) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    const failure = await onSave(trimmed);
    setSaving(false);
    if (failure) setError(failure);
    else onClose();
  }

  // Rendered inside Home (not portalled) so it keeps Home's palette vars.
  return (
    <div
      className="fixed inset-0 z-[210] flex items-center justify-center bg-[var(--scrim)] px-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="rename-walkthrough-title"
        onSubmit={submit}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !saving) onClose();
        }}
        className="w-full max-w-sm rounded-[2px] border p-5 shadow-[0_18px_45px_rgba(0,0,0,0.3)]"
        style={{ background: "var(--paper)", borderColor: "var(--rule-strong)" }}
      >
        <h2
          id="rename-walkthrough-title"
          className="text-[15px] font-medium"
          style={{ color: "var(--ink)" }}
        >
          Rename walkthrough
        </h2>
        <input
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={200}
          aria-label="Walkthrough name"
          className="mt-4 h-10 w-full rounded-[2px] border px-3 text-[14px] outline-none focus:border-[var(--accent)]"
          style={{
            background: "var(--paper-deep)",
            borderColor: "var(--rule-strong)",
            color: "var(--ink)",
          }}
        />
        {error ? (
          <p role="alert" className="mt-2 text-[12px]" style={{ color: "var(--danger-text)" }}>
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-9 rounded-[2px] border px-3 text-[13px]"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink)" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 rounded-[2px] bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)] disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
}

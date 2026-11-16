"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PAGE_LOCATION_FIELD_MAX } from "@walkthrough/shared";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';

export type PageLocationValues = {
  building: string | null;
  wing: string | null;
  floorLabel: string | null;
};

export type SavePageLocation = (
  values: PageLocationValues,
) => Promise<{ ok: true } | { ok: false; reason: string }>;

const FIELDS = [
  { key: "building", label: "Building", placeholder: "e.g. HP 20" },
  { key: "wing", label: "Wing", placeholder: "e.g. East" },
  { key: "floorLabel", label: "Floor", placeholder: "e.g. Level 2" },
] as const;

/**
 * Sets one page's Building, Wing and Floor (KAL-587, behind the `suite`
 * flag). Every node on the page carries them, and so do nodes placed later.
 */
export function PageLocationDialog({
  pageLabel,
  initial,
  onSave,
  onClose,
}: {
  /** e.g. "Page 3", for the title. */
  pageLabel: string;
  initial: PageLocationValues | null;
  onSave: SavePageLocation;
  onClose: () => void;
}) {
  const [values, setValues] = useState({
    building: initial?.building ?? "",
    wing: initial?.wing ?? "",
    floorLabel: initial?.floorLabel ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    ref.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  async function save() {
    setSaving(true);
    setError(null);
    const result = await onSave({
      building: values.building.trim() || null,
      wing: values.wing.trim() || null,
      floorLabel: values.floorLabel.trim() || null,
    });
    setSaving(false);
    if (result.ok) onClose();
    else setError(result.reason);
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/40 px-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Building, Wing and Floor"
        data-page-location-dialog=""
        className="w-full max-w-[320px] rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] p-4 text-[var(--text-primary)] shadow-[0_8px_28px_rgba(0,0,0,0.4)]"
        style={{ fontFamily: FONT_FAMILY }}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="text-[14px] font-medium">Building, Wing and Floor</div>
        <div className="mb-3 text-[11px] text-[var(--text-muted)]">
          {pageLabel}. Every node on this page carries these.
        </div>
        {FIELDS.map((field) => (
          <div key={field.key} className="mb-3">
            <label
              className="mb-1 block text-[11px] text-[var(--text-muted)]"
              htmlFor={`page-location-${field.key}`}
            >
              {field.label}
            </label>
            <input
              id={`page-location-${field.key}`}
              value={values[field.key]}
              maxLength={PAGE_LOCATION_FIELD_MAX}
              placeholder={field.placeholder}
              onChange={(event) =>
                setValues((current) => ({ ...current, [field.key]: event.target.value }))
              }
              className="w-full rounded border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-[6px] text-[12px] text-[var(--text-primary)]"
            />
          </div>
        ))}
        {error ? (
          <div role="alert" className="mb-3 text-[11px] text-[var(--destructive)]">
            {error}
          </div>
        ) : null}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded px-3 py-[6px] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-[var(--accent)] px-3 py-[6px] text-[12px] font-medium text-[var(--on-accent)] disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

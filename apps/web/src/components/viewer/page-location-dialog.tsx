"use client";

import { useEffect, useRef, useState } from "react";
import { DialogCloseButton } from "../dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "../dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { createPortal } from "react-dom";
import { PAGE_LOCATION_FIELD_MAX } from "@walkthrough/shared";

const FONT_FAMILY =
  "var(--font-geist-sans), system-ui, sans-serif";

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
    <DialogScrim
      onBack={onClose}
      className="z-[1300]"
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
        className={`${DIALOG_CARD} max-w-[380px]`}
        style={{ fontFamily: FONT_FAMILY }}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <div className={DIALOG_TITLE}>Building, Wing and Floor</div>
            <div className={DIALOG_SUB}>
              {pageLabel}. Every node on this page carries these.
            </div>
          </div>
          <DialogCloseButton onClick={onClose} />
        </div>
        <div className={DIALOG_BODY}>
        {FIELDS.map((field) => (
          <div key={field.key} className="mb-3 last-of-type:mb-0">
            <label
              className={`${DIALOG_LABEL} mb-1.5 block`}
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
              className={DIALOG_INPUT}
            />
          </div>
        ))}
        {error ? (
          <div role="alert" className="text-[12px] text-[var(--danger-text)]">
            {error}
          </div>
        ) : null}
        </div>
        <div className={DIALOG_FOOT}>
          <button
            type="button"
            className={buttonClass("ghost")}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            aria-busy={saving || undefined}
            className={buttonClass("primary")}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </DialogScrim>,
    document.body,
  );
}

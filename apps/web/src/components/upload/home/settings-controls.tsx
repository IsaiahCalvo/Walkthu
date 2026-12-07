"use client";

import type { UserPreferences } from "@/lib/user-preferences";
import { PICK_OFF, PICK_ON, buttonClass } from "./home-control-classes";
import {
  offlinePackStatusCopy,
  settingsActionStatusLabel,
  transcriptionModeOptions,
} from "./settings-controls-model";
export {
  FieldDesc,
  FieldRow,
  Segment,
  SelectInput,
  SessionRow,
  SettingsBlock,
  TextInput,
  Toggle,
} from "./settings-controls-primitives";

export function SettingsActions({
  dirty,
  pending,
  savedAt,
  error,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  pending: boolean;
  savedAt: Date | null;
  error: string | null;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <>
      {error ? (
        <p role="alert" className="mt-4 text-[12px]" style={{ color: "var(--danger-text)" }}>
          {error}
        </p>
      ) : null}
      {dirty ? (
        <div className="mt-4 flex flex-wrap items-center gap-[5px] border-t pt-4" style={{ borderColor: "var(--rule)" }}>
          <span className="mr-auto whitespace-nowrap text-[12px] max-lg:basis-full" style={{ color: "var(--ink-quiet)" }}>
            {settingsActionStatusLabel({ dirty, pending, savedAt })}
          </span>
          <button
            type="button"
            onClick={onDiscard}
            disabled={!dirty || pending}
            className={buttonClass("ghost", "md")}
          >
            Discard
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={!dirty || pending}
            aria-busy={pending || undefined}
            className={buttonClass("primary", "md")}
          >
            Save changes
          </button>
        </div>
      ) : null}
    </>
  );
}

export function TranscriptionModePicker({
  value,
  onChange,
  cloudAllowed,
}: {
  value: UserPreferences["transcriptionMode"];
  onChange: (v: UserPreferences["transcriptionMode"]) => void;
  cloudAllowed: boolean;
}) {
  const options = transcriptionModeOptions(cloudAllowed);

  // Same look as Segment: the chosen mode takes the selected fill.
  return (
    <div
      className="inline-flex w-fit max-w-full self-start overflow-hidden rounded-[6px] max-sm:flex max-sm:w-full"
      style={{
        background: "var(--paper-deep)",
        border: "1px solid var(--rule-strong)",
      }}
    >
      {options.map((o, i) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (!o.disabled) onChange(o.id);
            }}
            disabled={o.disabled}
            aria-label={
              o.disabled ? `${o.label} (not available on this account)` : undefined
            }
            className={`h-7 px-2.5 text-[12px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] max-sm:h-auto max-sm:min-h-[44px] max-sm:min-w-0 max-sm:flex-1 max-sm:whitespace-normal max-sm:break-words max-sm:px-2 max-sm:py-1.5 max-sm:text-center disabled:cursor-not-allowed disabled:text-[var(--text-off)] ${
              active ? `${PICK_ON} font-semibold` : PICK_OFF
            }`}
            style={{
              borderRight:
                i < options.length - 1 ? "1px solid var(--rule-strong)" : "0",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function OfflinePackStatus({
  status,
}: {
  status: UserPreferences["offlineTranscriptionPack"];
}) {
  const copy = offlinePackStatusCopy(status);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span
        className="rounded-[6px] px-2.5 py-1.5 text-[12px]"
        style={{
          border: "1px solid var(--rule)",
          background: "var(--paper-deep)",
          color: copy.installed ? "var(--ink-soft)" : "var(--ink-quiet)",
        }}
      >
        {copy.label}
      </span>
      <span
        className="text-[12.5px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        {copy.description}
      </span>
    </div>
  );
}

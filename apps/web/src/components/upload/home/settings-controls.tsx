"use client";

import type { UserPreferences } from "@/lib/user-preferences";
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
        <p role="alert" className="mt-4 text-[13px]" style={{ color: "var(--accent)" }}>
          {error}
        </p>
      ) : null}
      <div className="mt-8 flex flex-wrap items-center gap-3 border-t pt-5" style={{ borderColor: "var(--rule)" }}>
        <span className="mr-auto whitespace-nowrap font-mono max-lg:basis-full text-[10.5px] uppercase tracking-[0.1em]" style={{ color: "var(--ink-quiet)" }}>
          {settingsActionStatusLabel({ dirty, pending, savedAt })}
        </span>
        <button
          type="button"
          onClick={onDiscard}
          disabled={!dirty || pending}
          className="whitespace-nowrap px-4 py-2 text-[13px]"
          style={{
            border: "1px solid var(--rule)",
            background: "var(--paper-deep)",
            color: "var(--ink)",
            opacity: dirty && !pending ? 1 : 0.5,
            cursor: dirty && !pending ? "pointer" : "not-allowed",
          }}
        >
          Discard
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={!dirty || pending}
          className="whitespace-nowrap px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ink)",
            background: "var(--ink)",
            color: "var(--paper)",
            opacity: dirty && !pending ? 1 : 0.5,
            cursor: dirty && !pending ? "pointer" : "not-allowed",
          }}
        >
          Save changes
        </button>
      </div>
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

  return (
    <div
      className="inline-flex"
      style={{
        background: "var(--paper-deep)",
        border: "1px solid var(--rule)",
      }}
    >
      {options.map((o, i) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => {
              if (!o.disabled) onChange(o.id);
            }}
            disabled={o.disabled}
            className="px-3.5 py-2 text-[13px]"
            title={o.disabled ? "Cloud transcription is not available." : undefined}
            style={{
              borderRight:
                i < options.length - 1 ? "1px solid var(--rule)" : "0",
              background: active ? "var(--ink)" : "transparent",
              color: active
                ? "var(--paper-deep)"
                : o.disabled
                  ? "var(--ink-quiet)"
                  : "var(--ink-muted)",
              cursor: o.disabled ? "not-allowed" : "pointer",
              opacity: o.disabled ? 0.6 : 1,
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
        className="px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em]"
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

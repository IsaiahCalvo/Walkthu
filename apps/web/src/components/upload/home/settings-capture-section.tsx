"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateAccountSettingsAction } from "@/app/actions/account-actions";
import { canUseCloudTranscription, labelForAccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import { fmtUpdated } from "./home-formatters";
import type { SettingsUser } from "./home-types";
import { FieldDesc, FieldRow, OfflinePackStatus, Segment, SettingsBlock, Toggle, TranscriptionModePicker } from "./settings-controls";
import { captureTranscriptionCopy } from "./settings-controls-model";

export function CaptureAudioSection({ user }: { user: SettingsUser }) {
  const initialPrefs = user.preferences;
  const [audioQuality, setAudioQuality] = useState(initialPrefs.audioQuality);
  const [autoPause, setAutoPause] = useState(initialPrefs.autoPause);
  const [photoSize, setPhotoSize] = useState(initialPrefs.photoSize);
  const [transcriptionMode, setTranscriptionMode] = useState(
    initialPrefs.transcriptionMode,
  );
  const [offlineTranscriptionPack, setOfflineTranscriptionPack] = useState(
    initialPrefs.offlineTranscriptionPack,
  );
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const router = useRouter();
  const cloudAllowed = canUseCloudTranscription(user.accountPlan);
  const transcriptionCopy = captureTranscriptionCopy(
    labelForAccountPlan(user.accountPlan),
  );

  function markDirty<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setDirty(true);
    };
  }

  function setMode(next: UserPreferences["transcriptionMode"]) {
    if (next === "cloud" && !cloudAllowed) {
      setSaveError("Cloud transcription is not available on this account.");
      return;
    }
    setTranscriptionMode(next);
    setDirty(true);
  }

  function handleSave() {
    setSaveError(null);
    startSaveTransition(async () => {
      const result = await updateAccountSettingsAction({
        displayName: user.displayName ?? "",
        preferences: {
          ...initialPrefs,
          audioQuality,
          autoPause,
          photoSize,
          transcriptionMode,
          offlineTranscriptionPack,
        },
      });
      if (!result.ok) {
        setSaveError(result.reason);
        return;
      }
      setAudioQuality(result.preferences.audioQuality);
      setAutoPause(result.preferences.autoPause);
      setPhotoSize(result.preferences.photoSize);
      setTranscriptionMode(result.preferences.transcriptionMode);
      setOfflineTranscriptionPack(result.preferences.offlineTranscriptionPack);
      setSavedAt(new Date());
      setDirty(false);
      router.refresh();
    });
  }

  function handleDiscard() {
    setAudioQuality(initialPrefs.audioQuality);
    setAutoPause(initialPrefs.autoPause);
    setPhotoSize(initialPrefs.photoSize);
    setTranscriptionMode(initialPrefs.transcriptionMode);
    setOfflineTranscriptionPack(initialPrefs.offlineTranscriptionPack);
    setSaveError(null);
    setDirty(false);
  }

  return (
    <>
      <p
        className="mb-12 max-w-[62ch] text-[16px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        Recording, upload, and transcription defaults for walkthrough capture.
        Transcription still runs only after recording stops.
      </p>

      <SettingsBlock
        title="Capture & Audio"
        sub="Defaults for the field app — overridable per walkthrough."
      >
        <FieldRow label="Audio quality" hint="Per second">
          <Segment
            value={audioQuality}
            onChange={markDirty(setAudioQuality)}
            options={[
              { id: "low", label: "Low (32 kbps)" },
              { id: "std", label: "Standard (64 kbps)" },
              { id: "high", label: "High (128 kbps)" },
            ]}
          />
          <FieldDesc>
            Standard is right for voice memos in noisy rooms. High doubles file
            size.
          </FieldDesc>
        </FieldRow>
        <FieldRow label="Auto-pause recording" hint="When inactive">
          <Toggle
            checked={autoPause}
            onChange={markDirty(setAutoPause)}
            label="Pause after 90 seconds of silence"
          />
        </FieldRow>
        <FieldRow label="Photo size" hint="On upload">
          <Segment
            value={photoSize}
            onChange={markDirty(setPhotoSize)}
            options={[
              { id: "orig", label: "Original" },
              { id: "2400", label: "Resized 2400px" },
              { id: "1200", label: "Resized 1200px" },
            ]}
          />
        </FieldRow>
      </SettingsBlock>

      <SettingsBlock
        title="Transcription"
        sub={transcriptionCopy.accountSummary}
      >
        <FieldRow label="Mode" hint="After recording">
          <TranscriptionModePicker
            value={transcriptionMode}
            onChange={setMode}
            cloudAllowed={cloudAllowed}
          />
          <FieldDesc>{transcriptionCopy.modeDescription}</FieldDesc>
        </FieldRow>
        <FieldRow
          label={transcriptionCopy.devicePackLabel}
          hint={transcriptionCopy.devicePackHint}
        >
          <OfflinePackStatus status={offlineTranscriptionPack} />
          <FieldDesc>{transcriptionCopy.devicePackDescription}</FieldDesc>
        </FieldRow>
        <FieldRow label="Cloud fallback" hint="Optional">
          <FieldDesc>
            Cloud mode uses the configured hosted speech-to-text model for
            higher quality or faster processing, then the configured cloud LLM
            for meeting notes.
          </FieldDesc>
        </FieldRow>
      </SettingsBlock>

      {saveError ? (
        <div
          role="alert"
          className="mt-6 px-3 py-2 text-[13px]"
          style={{
            border: "1px solid var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          Couldn&rsquo;t save: {saveError}
        </div>
      ) : null}

      <div
        className="sticky bottom-0 z-10 mt-12 flex flex-wrap items-center gap-3 py-5"
        style={{
          // Solid, so rows scrolling under the bar never show through it.
          background: "var(--paper)",
          borderTop: "1px solid var(--rule)",
        }}
      >
        <span
          className="mr-auto whitespace-nowrap font-mono max-lg:basis-full text-[11px] uppercase tracking-[0.08em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {savePending
            ? "Saving..."
            : dirty
              ? "Unsaved changes"
              : savedAt
                ? `Saved ${fmtUpdated(savedAt.toISOString())}`
                : "No changes"}
        </span>
        <button
          type="button"
          onClick={handleDiscard}
          disabled={!dirty || savePending}
          className="whitespace-nowrap px-4 py-2 text-[13px]"
          style={{
            border: "1px solid var(--rule)",
            background: "var(--paper-deep)",
            color: "var(--ink)",
            opacity: dirty && !savePending ? 1 : 0.5,
            cursor: dirty && !savePending ? "pointer" : "not-allowed",
          }}
        >
          Discard
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || savePending}
          className="whitespace-nowrap px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ink)",
            background: "var(--ink)",
            color: "var(--paper)",
            opacity: dirty && !savePending ? 1 : 0.5,
            cursor: dirty && !savePending ? "pointer" : "not-allowed",
          }}
        >
          Save changes
        </button>
      </div>
    </>
  );
}

"use client";

import { buttonClass } from "./home-control-classes";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getDailyCloudTranscriptionQuotaAction, updateAccountSettingsAction } from "@/app/actions/account-actions";
import { canUseCloudTranscription, labelForAccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { SettingsUser } from "./home-types";
import { FieldDesc, FieldRow, OfflinePackStatus, Segment, SettingsBlock, Toggle, TranscriptionModePicker } from "./settings-controls";
import { captureTranscriptionCopy } from "./settings-controls-model";

export function CaptureAudioSection({ user }: { user: SettingsUser }) {
  const [initialPrefs, setInitialPrefs] = useState(user.preferences);
  const [audioQuality, setAudioQuality] = useState(initialPrefs.audioQuality);
  const [autoPause, setAutoPause] = useState(initialPrefs.autoPause);
  const [photoSize, setPhotoSize] = useState(initialPrefs.photoSize);
  const [transcriptionMode, setTranscriptionMode] = useState(
    initialPrefs.transcriptionMode,
  );
  const [offlineTranscriptionPack, setOfflineTranscriptionPack] = useState(
    initialPrefs.offlineTranscriptionPack,
  );
  const dirty = audioQuality !== initialPrefs.audioQuality || autoPause !== initialPrefs.autoPause ||
    photoSize !== initialPrefs.photoSize || transcriptionMode !== initialPrefs.transcriptionMode ||
    offlineTranscriptionPack !== initialPrefs.offlineTranscriptionPack;
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const router = useRouter();
  const cloudAllowed = canUseCloudTranscription(user.accountPlan);
  const [quota, setQuota] = useState<Awaited<ReturnType<typeof getDailyCloudTranscriptionQuotaAction>> | undefined>();
  useEffect(() => {
    if (!cloudAllowed) return;
    let active = true;
    void Promise.resolve().then(getDailyCloudTranscriptionQuotaAction).then(
      (result) => { if (active) setQuota(result); },
      () => { if (active) setQuota(null); },
    );
    return () => { active = false; };
  }, [cloudAllowed, user.id]);
  const transcriptionCopy = captureTranscriptionCopy(
    labelForAccountPlan(user.accountPlan),
  );

  function setMode(next: UserPreferences["transcriptionMode"]) {
    if (next === "cloud" && !cloudAllowed) {
      setSaveError("Cloud transcription is not available on this account.");
      return;
    }
    setTranscriptionMode(next);
  }

  function handleSave() {
    setSaveError(null);
    startSaveTransition(async () => {
      // Only this page's settings; the name and the rest stay as saved (#565).
      const result = await updateAccountSettingsAction({
        preferences: {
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
      setInitialPrefs(result.preferences);
      setAudioQuality(result.preferences.audioQuality);
      setAutoPause(result.preferences.autoPause);
      setPhotoSize(result.preferences.photoSize);
      setTranscriptionMode(result.preferences.transcriptionMode);
      setOfflineTranscriptionPack(result.preferences.offlineTranscriptionPack);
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
  }

  return (
    <>
      <p
        className="mb-2 max-w-[60ch] text-[12px] leading-[1.5]"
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
            onChange={setAudioQuality}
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
            onChange={setAutoPause}
            label="Pause after 90 seconds of silence"
          />
        </FieldRow>
        <FieldRow label="Photo size" hint="On upload">
          <Segment
            value={photoSize}
            onChange={setPhotoSize}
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
        {cloudAllowed ? (
          <FieldRow label="Daily cloud transcription" hint="Rolling 24 hours">
            <FieldDesc>
              {quota === undefined ? "Checking usage…" : quota === null ? "Usage unavailable." :
                `${Math.floor(quota.remainingSeconds / 60)} of ${Math.floor(quota.limitSeconds / 60)} minutes left`}
            </FieldDesc>
          </FieldRow>
        ) : null}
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
            border: "1px solid var(--destructive)",
            borderRadius: 8,
            background: "var(--destructive-bg)",
            color: "var(--ink)",
          }}
        >
          Couldn&rsquo;t save: {saveError}
        </div>
      ) : null}

      {dirty ? (
        <div
          className="sticky bottom-0 z-10 mt-6 flex flex-wrap items-center gap-[5px] py-3"
          style={{
            // Solid, so rows scrolling under the bar never show through it.
            background: "var(--paper)",
            borderTop: "1px solid var(--rule)",
          }}
        >
          <span
            className="mr-auto whitespace-nowrap text-[12px] max-lg:basis-full"
            style={{ color: "var(--ink-quiet)" }}
          >
            {savePending ? "Saving…" : "Unsaved changes"}
          </span>
          <button
            type="button"
            onClick={handleDiscard}
            disabled={!dirty || savePending}
            className={buttonClass("ghost", "md")}
          >
            Discard
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || savePending}
            className={buttonClass("primary", "md")}
          >
            Save changes
          </button>
        </div>
      ) : null}
    </>
  );
}

"use client";

import { buttonClass } from "./home-control-classes";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getDailyCloudTranscriptionQuotaAction, updateAccountSettingsAction } from "@/app/actions/account-actions";
import { useTranscriptionReady } from "@/components/transcription-ready-context";
import { canUseCloudTranscription } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { SettingsUser } from "./home-types";
import { FieldDesc, FieldRow, Segment, SettingsBlock, TranscriptionModePicker } from "./settings-controls";

export function CaptureAudioSection({ user }: { user: SettingsUser }) {
  const [initialPrefs, setInitialPrefs] = useState(user.preferences);
  const [audioQuality, setAudioQuality] = useState(initialPrefs.audioQuality);
  const [transcriptionMode, setTranscriptionMode] = useState(
    initialPrefs.transcriptionMode,
  );
  const dirty = audioQuality !== initialPrefs.audioQuality ||
    transcriptionMode !== initialPrefs.transcriptionMode;
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const router = useRouter();
  const cloudAllowed = canUseCloudTranscription(user.accountPlan);
  // With no speech engine on this server there is only the cloud, so there is
  // nothing to pick, unless an older choice needs changing back.
  const canPickMode =
    useTranscriptionReady().local || initialPrefs.transcriptionMode === "offline";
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
        preferences: { audioQuality, transcriptionMode },
      });
      if (!result.ok) {
        setSaveError(result.reason);
        return;
      }
      setInitialPrefs(result.preferences);
      setAudioQuality(result.preferences.audioQuality);
      setTranscriptionMode(result.preferences.transcriptionMode);
      router.refresh();
    });
  }

  function handleDiscard() {
    setAudioQuality(initialPrefs.audioQuality);
    setTranscriptionMode(initialPrefs.transcriptionMode);
    setSaveError(null);
  }

  return (
    <>
      <SettingsBlock title="Capture & Audio" sub="Used for every walk you record.">
        <FieldRow label="Audio quality">
          <Segment
            value={audioQuality}
            onChange={setAudioQuality}
            options={[
              { id: "low", label: "Low" },
              { id: "std", label: "Standard" },
              { id: "high", label: "High" },
            ]}
          />
          <FieldDesc>
            Standard (64 kbps) is right for speech, even in a noisy room. High
            (128 kbps) makes files twice as big. Low (32 kbps) halves them. A
            long recording is saved in parts.
          </FieldDesc>
        </FieldRow>
      </SettingsBlock>

      <SettingsBlock
        title="Transcription"
        sub="A walk is transcribed when you press Transcribe, never on its own."
      >
        {canPickMode ? (
          <FieldRow label="Mode">
            <TranscriptionModePicker
              value={transcriptionMode}
              onChange={setMode}
              cloudAllowed={cloudAllowed}
            />
            <FieldDesc>
              Auto uses the cloud first, then this server. Offline uses only
              this server.
            </FieldDesc>
          </FieldRow>
        ) : null}
        {cloudAllowed ? (
          <FieldRow label="Cloud transcription" hint="Last 24 hours">
            <FieldDesc>
              {quota === undefined ? "Checking usage…" : quota === null ? "Usage unavailable." :
                `${Math.floor(quota.remainingSeconds / 60)} of ${Math.floor(quota.limitSeconds / 60)} minutes left`}
            </FieldDesc>
          </FieldRow>
        ) : null}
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

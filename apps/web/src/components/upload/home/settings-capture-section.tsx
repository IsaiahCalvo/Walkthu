"use client";

import { NoteFold } from "@/components/ui/note-fold";
import { useEffect, useState } from "react";
import { getCloudTranscriptionQuotaAction } from "@/app/actions/account-actions";
import { useTranscriptionReady } from "@/components/transcription-ready-context";
import { canUseCloudTranscription } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { SettingsUser } from "./home-types";
import { Segment } from "./settings-controls-primitives";
import { transcriptionModeOptions } from "./settings-controls-model";
import { PrefError, PrefRow, SettingsSection } from "./settings-row-primitives";
import { useSavedPreferences } from "./use-saved-preferences";

export function CaptureAudioSection({ user, onPreferences }: { user: SettingsUser; onPreferences?: (preferences: UserPreferences) => void }) {
  const { prefs, error, save } = useSavedPreferences(user, onPreferences);
  const cloudAllowed = canUseCloudTranscription(user.accountPlan);
  // With no speech engine on this server there is only the cloud, so there is
  // nothing to pick, unless an older choice needs changing back.
  const canPickMode =
    useTranscriptionReady().local || user.preferences.transcriptionMode === "offline";
  const [quota, setQuota] = useState<Awaited<ReturnType<typeof getCloudTranscriptionQuotaAction>> | undefined>();
  useEffect(() => {
    if (!cloudAllowed) return;
    let active = true;
    void Promise.resolve().then(getCloudTranscriptionQuotaAction).then(
      (result) => { if (active) setQuota(result); },
      () => { if (active) setQuota(null); },
    );
    return () => { active = false; };
  }, [cloudAllowed, user.id]);

  return (
    <>
      <SettingsSection title="Capture & Audio" labelId="settings-capture-heading">
        <PrefRow
          title="Audio quality"
          titleId="settings-pref-audio-quality"
          description="Standard is right for speech, even in a noisy room. High makes files twice as big; Low halves them. A long recording is saved in parts."
        >
          <Segment
            size="sm"
            labelledBy="settings-pref-audio-quality"
            value={prefs.audioQuality}
            onChange={(audioQuality) => save({ audioQuality })}
            options={[
              { id: "low", label: "Low" },
              { id: "std", label: "Standard" },
              { id: "high", label: "High" },
            ]}
          />
        </PrefRow>
        <NoteFold note={error}>{(words) => <PrefError>{words}</PrefError>}</NoteFold>
      </SettingsSection>

      <SettingsSection title="Transcription" labelId="settings-transcription-heading">
        {canPickMode ? (
          <PrefRow
            title="Mode"
            titleId="settings-pref-transcription-mode"
            description="Auto uses the cloud first, then this server. Offline uses only this server."
          >
            <Segment
              size="sm"
              labelledBy="settings-pref-transcription-mode"
              value={prefs.transcriptionMode}
              onChange={(transcriptionMode) => save({ transcriptionMode })}
              options={transcriptionModeOptions(cloudAllowed)}
            />
          </PrefRow>
        ) : null}
        {cloudAllowed ? (
          <PrefRow
            title={quota?.per === "day" ? "Cloud transcription, last 24 hours" : "Cloud transcription this month"}
            description="A walk is transcribed when you press Transcribe, never on its own."
          >
            <span className="text-[12px] text-[var(--text-3)]">
              {quota === undefined ? "Checking usage…" : quota === null ? "Usage unavailable" :
                `${Math.floor(quota.remainingSeconds / 60)} of ${Math.floor(quota.limitSeconds / 60)} minutes left`}
            </span>
          </PrefRow>
        ) : (
          <p className="text-[12px] leading-[1.45] text-[var(--text-3)]">A walk is transcribed when you press Transcribe, never on its own.</p>
        )}
      </SettingsSection>
    </>
  );
}

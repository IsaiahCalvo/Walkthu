"use client";

import { buttonClass } from "./home-control-classes";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getDailyCloudTranscriptionQuotaAction, updateAccountSettingsAction } from "@/app/actions/account-actions";
import { canUseCloudTranscription, labelForAccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { SettingsUser } from "./home-types";
import { FieldDesc, FieldRow, SettingsBlock, TranscriptionModePicker } from "./settings-controls";
import { captureTranscriptionCopy } from "./settings-controls-model";

// Audio quality, auto-pause and photo size left this page on 2026-12-22: no
// code reads them, so picking one changed nothing. Saved picks stay in the
// account (lib/user-preferences.ts).
export function CaptureAudioSection({ user }: { user: SettingsUser }) {
  const [initialPrefs, setInitialPrefs] = useState(user.preferences);
  const [transcriptionMode, setTranscriptionMode] = useState(
    initialPrefs.transcriptionMode,
  );
  const dirty = transcriptionMode !== initialPrefs.transcriptionMode;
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
        preferences: { transcriptionMode },
      });
      if (!result.ok) {
        setSaveError(result.reason);
        return;
      }
      setInitialPrefs(result.preferences);
      setTranscriptionMode(result.preferences.transcriptionMode);
      router.refresh();
    });
  }

  function handleDiscard() {
    setTranscriptionMode(initialPrefs.transcriptionMode);
    setSaveError(null);
  }

  return (
    <>
      <p
        className="mb-4 max-w-[60ch] text-[12px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        How Walkthru turns your recordings into text. It starts after you
        stop recording.
      </p>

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
        {cloudAllowed ? (
          <FieldRow label="Daily cloud transcription" hint="Rolling 24 hours">
            <FieldDesc>
              {quota === undefined ? "Checking usage…" : quota === null ? "Usage unavailable." :
                `${Math.floor(quota.remainingSeconds / 60)} of ${Math.floor(quota.limitSeconds / 60)} minutes left`}
            </FieldDesc>
          </FieldRow>
        ) : null}
        <FieldRow label="Meeting notes" hint="After the transcript">
          <FieldDesc>
            Cloud turns your recording into text, then AI writes the meeting
            notes from it.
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

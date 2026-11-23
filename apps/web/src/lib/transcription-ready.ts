import type { UserPreferences } from "@/lib/user-preferences";

/** What this server can transcribe with. Read from its env, sent to the page. */
export type TranscriptionReady = { cloud: boolean; local: boolean };

export function localTranscriptionConfigured(
  env: Record<string, string | undefined>,
): boolean {
  return Boolean(
    (env.WALKTHROUGH_WHISPER_BIN ?? env.WHISPER_CPP_BIN) &&
      (env.WALKTHROUGH_WHISPER_MODEL ?? env.WHISPER_CPP_MODEL),
  );
}

export function canTranscribeWith(
  ready: TranscriptionReady,
  mode: UserPreferences["transcriptionMode"],
): boolean {
  if (mode === "offline") return ready.local;
  if (mode === "cloud") return ready.cloud;
  return ready.cloud || ready.local;
}

import type { TranscriptCue } from "@walkthrough/shared";
import type { TranscriptionFailure } from "./cloud-transcription-failure";
import {
  transcribeWithCloudProviders,
  type CloudTranscriptionComparison,
  type CloudTranscriptionProvider,
} from "./cloud-transcription-providers";
import { transcribeAudioBlobWithLocalWhisper } from "./local-transcription";

export type TranscriptionMode = "auto" | "offline" | "cloud";
export type TranscriptionProvider = "offline" | "cloud";
export type { CloudTranscriptionProvider };

export type AudioTranscriptionOutput =
  | {
      ok: true;
      text: string;
      provider: TranscriptionProvider;
      model: string;
      providerName?: CloudTranscriptionProvider;
      requestId?: string;
      comparison?: CloudTranscriptionComparison;
      segments?: TranscriptCue[];
    }
  | TranscriptionFailure;

export async function transcribeAudioBlob(input: {
  recordingId: string;
  storagePath: string;
  blob: Blob;
  mode: TranscriptionMode;
  durationMs?: number | null;
  hints?: readonly string[];
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<AudioTranscriptionOutput> {
  const env = input.env ?? process.env;

  let cloudFailure: TranscriptionFailure | null = null;
  if (input.mode === "cloud" || input.mode === "auto") {
    const cloud = await transcribeWithCloudProviders({
      blob: input.blob,
      env,
      fetchImpl: input.fetchImpl ?? fetch,
      durationMs: input.durationMs,
      hints: input.hints,
    });
    if (cloud.ok) return cloud;
    if (input.mode === "cloud") return cloud;
    cloudFailure = cloud;
  }

  if (input.mode === "offline" || input.mode === "auto") {
    const offline = await transcribeAudioBlobWithLocalWhisper({
      recordingId: input.recordingId,
      storagePath: input.storagePath,
      blob: input.blob,
    });
    if (offline.ok) {
      return {
        ok: true,
        text: offline.text,
        provider: "offline",
        model: env.WALKTHROUGH_WHISPER_MODEL ?? env.WHISPER_CPP_MODEL ?? "whisper.cpp",
      };
    }
    if (input.mode === "offline") return offline;
  }
  // Auto with no local model: say why the cloud engine failed (busy, timed
  // out), not that there is no engine (#836).
  if (cloudFailure && cloudFailure.errorCode !== "provider_not_configured") return cloudFailure;

  return {
    ok: false,
    reason:
      "No transcription engine is available. Install the Offline Transcription Pack or configure cloud transcription.",
  };
}

import type { TranscriptCue } from "@walkthrough/shared";
import { transcribeWithAssemblyAi } from "./assemblyai-transcription-provider";
import { transcribeWithDeepgram } from "./deepgram-transcription-provider";
import {
  hasOpenAiTranscriptionKey,
  transcribeWithOpenAi,
} from "./openai-transcription-provider";
import { isCloudAiEnabled } from "./paid-ai-guard";

export type CloudTranscriptionProvider = "openai" | "deepgram" | "assemblyai";

export type CloudTranscriptionComparison = {
  providerName: CloudTranscriptionProvider;
  model: string;
  text: string;
  requestId?: string;
};

export type CloudTranscriptionProviderInput = {
  blob: Blob;
  env: Record<string, string | undefined>;
  fetchImpl: typeof fetch;
  /** The recording's length, used to hold its cost against the AI credit budget. */
  durationMs?: number | null;
  /** Words the walk is likely to hold, to help spell them right. */
  hints?: readonly string[];
};

export type CloudTranscriptionOutput =
  | {
      ok: true;
      text: string;
      provider: "cloud";
      providerName: CloudTranscriptionProvider;
      model: string;
      requestId?: string;
      comparison?: CloudTranscriptionComparison;
      /** Real line times, when the engine gives them. */
      segments?: TranscriptCue[];
    }
  | { ok: false; reason: string; failure?: CloudTranscriptionFailure };

/** What went wrong at the provider, for the line the Audio tab shows (#836). */
export type CloudTranscriptionFailure = { statusCode?: number; kind?: "provider_timeout" };

export async function transcribeWithCloudProviders(
  input: CloudTranscriptionProviderInput,
): Promise<CloudTranscriptionOutput> {
  if (!isCloudAiEnabled(input.env)) {
    return { ok: false, reason: "Cloud AI is currently disabled." };
  }

  const openAiConfigured = hasOpenAiTranscriptionKey(input.env);
  const deepgramConfigured = hasDeepgramKey(input.env);
  const assemblyAiConfigured = hasAssemblyAiKey(input.env);

  if (!openAiConfigured && !deepgramConfigured && !assemblyAiConfigured) {
    return { ok: false, reason: "Cloud transcription is not configured." };
  }

  // OpenAI first: it runs on the monthly API credits (owner 2026-11-24).
  // Too large a file, or a used-up allowance, moves on to the others.
  if (openAiConfigured) {
    const openai = await transcribeWithOpenAi(input);
    if (openai.ok || (!deepgramConfigured && !assemblyAiConfigured)) return openai;
  }

  if (deepgramConfigured) {
    const deepgram = await transcribeWithDeepgram(input);
    if (deepgram.ok) {
      if (assemblyAiConfigured && shouldRunAssemblyAiComparison(input.env)) {
        const comparison = await transcribeWithAssemblyAi(input);
        if (comparison.ok) {
          return {
            ...deepgram,
            comparison: {
              providerName: comparison.providerName,
              model: comparison.model,
              text: comparison.text,
              requestId: comparison.requestId,
            },
          };
        }
      }
      return deepgram;
    }
    if (!assemblyAiConfigured) return deepgram;
  }

  if (assemblyAiConfigured) {
    return transcribeWithAssemblyAi(input);
  }

  return { ok: false, reason: "Cloud transcription failed." };
}

function hasDeepgramKey(env: Record<string, string | undefined>): boolean {
  return Boolean(env.DEEPGRAM_API_KEY ?? env.WALKTHROUGH_DEEPGRAM_API_KEY);
}

function hasAssemblyAiKey(env: Record<string, string | undefined>): boolean {
  return Boolean(env.ASSEMBLYAI_API_KEY ?? env.WALKTHROUGH_ASSEMBLYAI_API_KEY);
}

function shouldRunAssemblyAiComparison(
  env: Record<string, string | undefined>,
): boolean {
  return env.WALKTHROUGH_ASSEMBLYAI_COMPARE === "true";
}

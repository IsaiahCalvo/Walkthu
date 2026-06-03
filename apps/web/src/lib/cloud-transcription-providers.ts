import { transcribeWithAssemblyAi } from "./assemblyai-transcription-provider";
import { transcribeWithDeepgram } from "./deepgram-transcription-provider";
import { isCloudAiEnabled } from "./paid-ai-guard";

export type CloudTranscriptionProvider = "deepgram" | "assemblyai";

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
    }
  | { ok: false; reason: string };

export async function transcribeWithCloudProviders(
  input: CloudTranscriptionProviderInput,
): Promise<CloudTranscriptionOutput> {
  if (!isCloudAiEnabled(input.env)) {
    return { ok: false, reason: "Cloud AI is currently disabled." };
  }

  const deepgramConfigured = hasDeepgramKey(input.env);
  const assemblyAiConfigured = hasAssemblyAiKey(input.env);

  if (!deepgramConfigured && !assemblyAiConfigured) {
    return { ok: false, reason: "Cloud transcription is not configured." };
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

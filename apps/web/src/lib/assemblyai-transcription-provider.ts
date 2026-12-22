import type {
  CloudTranscriptionOutput,
  CloudTranscriptionProviderInput,
} from "./cloud-transcription-providers";
import {
  CLOUD_NOT_CONFIGURED,
  engineCallFailed,
  NO_TRANSCRIPT_TEXT,
  refusedByEngine,
} from "./cloud-transcription-failure";
import {
  billableResponseJsonRecord,
  fetchBillableProvider,
} from "./billable-provider-fetch";

export async function transcribeWithAssemblyAi(
  input: CloudTranscriptionProviderInput,
): Promise<CloudTranscriptionOutput> {
  const apiKey =
    input.env.ASSEMBLYAI_API_KEY ?? input.env.WALKTHROUGH_ASSEMBLYAI_API_KEY;
  if (!apiKey) return CLOUD_NOT_CONFIGURED;
  const model = input.env.WALKTHROUGH_ASSEMBLYAI_MODEL ?? "universal-2";
  const baseUrl = (
    input.env.WALKTHROUGH_ASSEMBLYAI_BASE_URL ?? "https://api.assemblyai.com"
  ).replace(/\/+$/g, "");
  const pollIntervalMs = positiveInteger(
    input.env.WALKTHROUGH_ASSEMBLYAI_POLL_MS,
    3_000,
  );
  const timeoutMs = positiveInteger(
    input.env.WALKTHROUGH_ASSEMBLYAI_TIMEOUT_MS,
    10 * 60 * 1000,
  );
  const requestTimeoutMs = positiveInteger(
    input.env.WALKTHROUGH_ASSEMBLYAI_REQUEST_TIMEOUT_MS,
    2 * 60 * 1000,
  );

  try {
    const uploadResponse = await fetchBillableProvider({
      fetchImpl: input.fetchImpl,
      url: `${baseUrl}/v2/upload`,
      timeoutMs: requestTimeoutMs,
      init: {
        method: "POST",
        headers: {
          Authorization: apiKey,
          "Content-Type": input.blob.type || "application/octet-stream",
        },
        body: input.blob,
      },
    });
    const uploadRaw = await responseJsonRecord(uploadResponse);
    if (!uploadResponse.ok) {
      return refusedByEngine(uploadResponse.status, assemblyAiError(uploadRaw));
    }
    const uploadUrl = stringField(uploadRaw, "upload_url");
    if (!uploadUrl) {
      return { ok: false, reason: "AssemblyAI upload returned no audio URL." };
    }

    const submitResponse = await fetchBillableProvider({
      fetchImpl: input.fetchImpl,
      url: `${baseUrl}/v2/transcript`,
      timeoutMs: requestTimeoutMs,
      init: {
        method: "POST",
        headers: {
          Authorization: apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          audio_url: uploadUrl,
          speech_models: [model],
          format_text: true,
          punctuate: true,
        }),
      },
    });
    const submitRaw = await responseJsonRecord(submitResponse);
    if (!submitResponse.ok) {
      return refusedByEngine(submitResponse.status, assemblyAiError(submitRaw));
    }
    const transcriptId = stringField(submitRaw, "id");
    if (!transcriptId) {
      return { ok: false, reason: "AssemblyAI transcription returned no job id." };
    }

    const startedAt = Date.now();
    while (Date.now() - startedAt <= timeoutMs) {
      const pollResponse = await fetchBillableProvider({
        fetchImpl: input.fetchImpl,
        url: `${baseUrl}/v2/transcript/${encodeURIComponent(transcriptId)}`,
        timeoutMs: requestTimeoutMs,
        init: {
          method: "GET",
          headers: { Authorization: apiKey },
        },
      });
      const pollRaw = await responseJsonRecord(pollResponse);
      if (!pollResponse.ok) {
        return refusedByEngine(pollResponse.status, assemblyAiError(pollRaw));
      }

      const status = stringField(pollRaw, "status");
      if (status === "completed") {
        const text = stringField(pollRaw, "text")?.trim() ?? "";
        if (!text) return NO_TRANSCRIPT_TEXT;
        return {
          ok: true,
          text,
          provider: "cloud",
          providerName: "assemblyai",
          model,
          requestId: transcriptId,
        };
      }
      if (status === "error") {
        return {
          ok: false,
          reason: assemblyAiError(pollRaw) ?? "AssemblyAI transcription failed.",
        };
      }

      await sleep(pollIntervalMs);
    }

    return { ok: false, reason: "AssemblyAI transcription timed out.", errorCode: "provider_timeout" };
  } catch (error) {
    return engineCallFailed(error);
  }
}

async function responseJsonRecord(response: Response): Promise<Record<string, unknown>> {
  try {
    return await billableResponseJsonRecord(response);
  } catch {
    return {};
  }
}

function assemblyAiError(raw: Record<string, unknown>): string | null {
  return typeof raw.error === "string"
    ? raw.error
    : typeof raw.message === "string"
      ? raw.message
      : null;
}

function stringField(raw: Record<string, unknown>, field: string): string | null {
  const value = raw[field];
  return typeof value === "string" && value.trim() ? value : null;
}

function positiveInteger(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallback;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

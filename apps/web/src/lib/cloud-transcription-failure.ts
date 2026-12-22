import { normalizeProviderFailure } from "./ai-job-lifecycle";
import { isProviderTimeout } from "./billable-provider-fetch";

/** A failed engine call, with the named cause the Audio tab has words for (#836). */
export type TranscriptionFailure = { ok: false; reason: string; errorCode?: string };

export const CLOUD_NOT_CONFIGURED: TranscriptionFailure = {
  ok: false,
  reason: "Cloud transcription is not configured.",
  errorCode: "provider_not_configured",
};

export const NO_TRANSCRIPT_TEXT: TranscriptionFailure = {
  ok: false,
  reason: "Cloud transcription returned no text.",
  errorCode: "empty_output",
};

export function refusedByEngine(status: number, reason: string | null): TranscriptionFailure {
  // The status only: OpenAI repeats part of the key in its message.
  console.error("[transcription] engine refused the recording", status);
  return {
    ok: false,
    reason: reason ?? "Cloud transcription failed.",
    errorCode: normalizeProviderFailure({ statusCode: status }).errorCode,
  };
}

export function engineCallFailed(error: unknown): TranscriptionFailure {
  console.error("[transcription] engine call failed", error);
  return {
    ok: false,
    reason: error instanceof Error ? error.message : "Cloud transcription failed.",
    errorCode: isProviderTimeout(error) ? "provider_timeout" : "network_failure",
  };
}

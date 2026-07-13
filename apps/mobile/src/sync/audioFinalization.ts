import {
  createOutboxReplayError,
  sanitizeOutboxErrorMessage,
} from "@walkthrough/shared";
import { mobileAppUrl } from "@/lib/env";
import { emitMobileAudioSyncFailure } from "@/sync/audioSyncObservability";
import { createMobileAuthenticationRefreshError } from "@/sync/mobileAuthenticationError";

export type MobileAudioFinalizationInput = {
  accessToken: string;
  walkthroughId: string;
  recordingId: string;
  clientId: string;
  version: number;
  storagePath: string;
  contentType: string;
  fileSizeBytes: number;
  durationMs: number;
  startedAt: string;
  endedAt: string;
};

type AudioFinalizationResponse = {
  ok?: boolean;
  code?: string;
  reason?: string;
};

const TERMINAL_PAYLOAD_CODES = new Set([
  "forbidden",
  "invalid_object",
  "invalid_request",
  "quota_exceeded",
  "recording_conflict",
  "wrong_storage_path",
]);

const DEFAULT_FINALIZATION_TIMEOUT_MS = 15_000;

export async function finalizeMobileAudioUpload(
  input: MobileAudioFinalizationInput,
  options: {
    appUrl?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
) {
  const baseUrl = (options.appUrl ?? mobileAppUrl()).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_FINALIZATION_TIMEOUT_MS,
  );
  let response: Response;
  let result: AudioFinalizationResponse;
  try {
    response = await fetchImpl(
      `${baseUrl}/api/walkthroughs/${encodeURIComponent(input.walkthroughId)}/recordings/${encodeURIComponent(input.recordingId)}/finalize-upload`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${input.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          clientId: input.clientId,
          version: input.version,
          storagePath: input.storagePath,
          contentType: input.contentType,
          fileSizeBytes: input.fileSizeBytes,
          durationMs: input.durationMs,
          startedAt: input.startedAt,
          endedAt: input.endedAt,
        }),
        signal: controller.signal,
      },
    );
    result = await readFinalizationResponse(response);
  } catch {
    emitMobileAudioSyncFailure({
      stage: "finalization",
      cause: controller.signal.aborted ? "timeout" : "network",
    });
    throw createOutboxReplayError(
      "transient_error",
      "Audio upload finalization is temporarily unavailable.",
      false,
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.ok && result.ok === true) return;

  emitMobileAudioSyncFailure({
    stage: "finalization",
    cause: "server_rejected",
  });
  if (response.status === 401) {
    throw createMobileAuthenticationRefreshError();
  }
  const message = sanitizeOutboxErrorMessage(
    result.reason ?? "Audio upload could not be finalized.",
  );
  if (result.code === "invalid_request") {
    throw createOutboxReplayError("malformed_payload", message);
  }
  if (result.code === "authorization_required") {
    throw createOutboxReplayError("transient_error", message, false);
  }
  if (
    (result.code && TERMINAL_PAYLOAD_CODES.has(result.code)) ||
    response.status === 403 ||
    response.status === 409 ||
    response.status === 422
  ) {
    throw createOutboxReplayError("payload_mismatch", message);
  }

  throw createOutboxReplayError("transient_error", message, false);
}

async function readFinalizationResponse(
  response: Response,
): Promise<AudioFinalizationResponse> {
  try {
    const value = (await response.json()) as unknown;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as AudioFinalizationResponse;
    }
  } catch {
    // Non-JSON upstream failures remain retryable and use a generic message.
  }
  return {};
}

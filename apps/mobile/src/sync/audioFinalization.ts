import {
  createOutboxReplayError,
  sanitizeOutboxErrorMessage,
} from "@walkthrough/shared";
import { mobileAppUrl } from "@/lib/env";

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

export async function finalizeMobileAudioUpload(
  input: MobileAudioFinalizationInput,
  options: {
    appUrl?: string;
    fetchImpl?: typeof fetch;
  } = {},
) {
  const baseUrl = (options.appUrl ?? mobileAppUrl()).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(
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
    },
  );

  const result = await readFinalizationResponse(response);
  if (response.ok && result.ok === true) return;

  const message = sanitizeOutboxErrorMessage(
    result.reason ?? "Audio upload could not be finalized.",
  );
  if (result.code === "invalid_request") {
    throw createOutboxReplayError("malformed_payload", message);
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

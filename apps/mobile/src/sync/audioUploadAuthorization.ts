import {
  createOutboxReplayError,
  sanitizeOutboxErrorMessage,
} from "@walkthrough/shared";
import { mobileAppUrl } from "@/lib/env";
import { emitMobileAudioSyncFailure } from "@/sync/audioSyncObservability";
import { createMobileAuthenticationRefreshError } from "@/sync/mobileAuthenticationError";

export type MobileAudioUploadAuthorizationInput = {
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

export type MobileAudioUploadAuthorization = {
  storagePath: string;
  uploadRequired: boolean;
  uploadToken: string | null;
  reservationExpiresAt: string | null;
};

type AuthorizationResponse = Partial<MobileAudioUploadAuthorization> & {
  ok?: boolean;
  code?: string;
  reason?: string;
};

const TERMINAL_CODES = new Set([
  "forbidden",
  "invalid_request",
  "quota_exceeded",
  "recording_conflict",
  "wrong_storage_path",
]);
const DEFAULT_AUTHORIZATION_TIMEOUT_MS = 15_000;

export async function authorizeMobileAudioUpload(
  input: MobileAudioUploadAuthorizationInput,
  options: {
    appUrl?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<MobileAudioUploadAuthorization> {
  const baseUrl = (options.appUrl ?? mobileAppUrl()).replace(/\/+$/, "");
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_AUTHORIZATION_TIMEOUT_MS,
  );
  let response: Response;
  try {
    response = await (options.fetchImpl ?? fetch)(
      `${baseUrl}/api/walkthroughs/${encodeURIComponent(input.walkthroughId)}/recordings/${encodeURIComponent(input.recordingId)}/authorize-upload`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${input.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(requestBody(input)),
        signal: controller.signal,
      },
    );
  } catch {
    emitMobileAudioSyncFailure({
      stage: "authorization",
      cause: controller.signal.aborted ? "timeout" : "network",
    });
    throw createOutboxReplayError(
      "transient_error",
      "Audio upload authorization is temporarily unavailable.",
      false,
    );
  } finally {
    clearTimeout(timeout);
  }

  const result = await readResponse(response);
  if (
    response.ok &&
    result.ok === true &&
    typeof result.storagePath === "string" &&
    typeof result.uploadRequired === "boolean" &&
    (result.uploadRequired === false || typeof result.uploadToken === "string")
  ) {
    return {
      storagePath: result.storagePath,
      uploadRequired: result.uploadRequired,
      uploadToken:
        typeof result.uploadToken === "string" ? result.uploadToken : null,
      reservationExpiresAt:
        typeof result.reservationExpiresAt === "string"
          ? result.reservationExpiresAt
          : null,
    };
  }

  emitMobileAudioSyncFailure({
    stage: "authorization",
    cause: "server_rejected",
  });
  if (response.status === 401) {
    throw createMobileAuthenticationRefreshError();
  }
  const message = sanitizeOutboxErrorMessage(
    result.reason ?? "Audio upload authorization failed.",
  );
  if (result.code === "invalid_request") {
    throw createOutboxReplayError("malformed_payload", message);
  }
  if (
    (result.code && TERMINAL_CODES.has(result.code)) ||
    response.status === 403 ||
    response.status === 409 ||
    response.status === 422
  ) {
    throw createOutboxReplayError("payload_mismatch", message);
  }
  throw createOutboxReplayError("transient_error", message, false);
}

function requestBody(input: MobileAudioUploadAuthorizationInput) {
  return {
    clientId: input.clientId,
    version: input.version,
    storagePath: input.storagePath,
    contentType: input.contentType,
    fileSizeBytes: input.fileSizeBytes,
    durationMs: input.durationMs,
    startedAt: input.startedAt,
    endedAt: input.endedAt,
  };
}

async function readResponse(response: Response): Promise<AuthorizationResponse> {
  try {
    const value = (await response.json()) as unknown;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as AuthorizationResponse;
    }
  } catch {
    // Non-JSON provider failures stay retryable and never expose raw content.
  }
  return {};
}

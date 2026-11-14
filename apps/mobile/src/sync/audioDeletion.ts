import {
  createOutboxReplayError,
  sanitizeOutboxErrorMessage,
  type RecordingDeletionMode,
} from "@walkthrough/shared";
import { mobileAppUrl } from "@/lib/env";

type MobileAudioDeletionInput = {
  accessToken: string;
  walkthroughId: string;
  recordingId: string;
  /** Omitted by older queued deletes; the server treats that as audio_and_derived. */
  mode?: RecordingDeletionMode;
};

type MobileAudioDeletionResponse = {
  ok?: boolean;
  code?: string;
  reason?: string;
};

const DEFAULT_DELETION_TIMEOUT_MS = 15_000;

export async function deleteMobileAudioRecording(
  input: MobileAudioDeletionInput,
  options: {
    appUrl?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
) {
  const baseUrl = (options.appUrl ?? mobileAppUrl()).replace(/\/+$/, "");
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_DELETION_TIMEOUT_MS,
  );
  let response: Response;
  let result: MobileAudioDeletionResponse;
  try {
    response = await (options.fetchImpl ?? fetch)(
      `${baseUrl}/api/walkthroughs/${encodeURIComponent(input.walkthroughId)}/recordings/${encodeURIComponent(input.recordingId)}${input.mode ? `?mode=${encodeURIComponent(input.mode)}` : ""}`,
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${input.accessToken}` },
        signal: controller.signal,
      },
    );
    result = await readResponse(response);
  } catch {
    throw createOutboxReplayError(
      "transient_error",
      "Audio recording deletion is temporarily unavailable.",
      false,
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.ok && result.ok === true) return;

  const message = sanitizeOutboxErrorMessage(
    result.reason ?? "Audio recording could not be deleted.",
  );
  if (
    response.status === 400 ||
    response.status === 403 ||
    response.status === 404 ||
    response.status === 409 ||
    result.code === "forbidden" ||
    result.code === "invalid_request"
  ) {
    throw createOutboxReplayError("payload_mismatch", message);
  }
  throw createOutboxReplayError("transient_error", message, false);
}

async function readResponse(
  response: Response,
): Promise<MobileAudioDeletionResponse> {
  try {
    const value = (await response.json()) as unknown;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as MobileAudioDeletionResponse;
    }
  } catch {
    // Provider and database response bodies never leave the server boundary.
  }
  return {};
}

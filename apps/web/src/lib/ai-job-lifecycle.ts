import {
  AI_JOB_STATUSES,
  AI_JOB_SURFACES,
  type AiJobStatus,
  type AiJobSurface,
} from "@walkthrough/shared";

export { AI_JOB_STATUSES, AI_JOB_SURFACES };
export type { AiJobStatus, AiJobSurface };

export type AiJobPresentationState =
  | "not_requested"
  | "queued"
  | "running"
  | "retrying"
  | "complete"
  | "failed"
  | "canceled"
  | "superseded"
  | "stale";

export type AiOutputFreshness =
  | "missing"
  | "current"
  | "stale"
  | "superseded";

export type AiJobRetryMode = "manual" | "automatic";

export type AiComparableSourceValue = string | number | Date;

export interface AiJobLifecycleSnapshot {
  status: AiJobStatus;
  attempts?: number | null;
  maxAttempts?: number | null;
  errorCode?: string | null;
}

export interface AiGeneratedOutputSnapshot {
  generationJobId?: string | null;
  sourceHash?: AiComparableSourceValue | null;
  sourceRevision?: AiComparableSourceValue | null;
  sourceUpdatedAt?: AiComparableSourceValue | null;
  providerProfile?: string | null;
  staleAt?: AiComparableSourceValue | null;
  supersededAt?: AiComparableSourceValue | null;
}

export interface AiCurrentSourceSnapshot {
  sourceHash?: AiComparableSourceValue | null;
  sourceRevision?: AiComparableSourceValue | null;
  sourceUpdatedAt?: AiComparableSourceValue | null;
  providerProfile?: string | null;
}

export interface AiJobPresentationInput {
  job?: AiJobLifecycleSnapshot | null;
  outputFreshness?: AiOutputFreshness;
}

export interface AiJobPresentation extends AiJobPresentationInput {
  surface: AiJobSurface;
  state: AiJobPresentationState;
  label: string;
  isActive: boolean;
  isTerminal: boolean;
  showsOutput: boolean;
  canRetry: boolean;
  canCancel: boolean;
  disablesPrimaryAction: boolean;
}

export interface AiOutputFreshnessInput {
  output?: AiGeneratedOutputSnapshot | null;
  currentSource?: AiCurrentSourceSnapshot | null;
}

export interface AiSupersedeGeneratedOutputInput {
  existingOutput?: AiGeneratedOutputSnapshot | null;
  replacementJob?: {
    id?: string | null;
    status: AiJobStatus;
  } | null;
}

export type AiJobFailureCode =
  | "missing_auth"
  | "missing_ownership"
  | "invalid_input"
  | "unsupported_mime"
  | "unsupported_format"
  | "plan_denied"
  | "quota_exceeded"
  | "provider_not_configured"
  | "provider_timeout"
  | "provider_rate_limited"
  | "provider_5xx"
  | "network_failure"
  | "local_timeout"
  | "empty_output"
  | "storage_transient"
  | "storage_read_failed"
  | "storage_write_failed"
  | "invalid_provider_output"
  | "anchor_unresolved"
  | "blank_source"
  | "unknown";

export type AiProviderFailureKind = AiJobFailureCode | "rate_limited";

export interface AiProviderFailureInput {
  kind?: AiProviderFailureKind | string | null;
  statusCode?: number | null;
  providerName?: string | null;
  providerRequestId?: string | null;
}

export interface NormalizedProviderFailure {
  errorCode: AiJobFailureCode;
  errorMessage: string;
  retryable: boolean;
  automaticRetryable: boolean;
  providerName?: string;
  providerRequestId?: string;
}

export const AI_JOB_STATUS_TRANSITIONS: Record<
  AiJobStatus,
  readonly AiJobStatus[]
> = {
  queued: ["queued", "running", "failed", "canceled", "superseded"],
  running: [
    "running",
    "retrying",
    "succeeded",
    "failed",
    "canceled",
    "superseded",
  ],
  retrying: ["retrying", "running", "failed", "canceled", "superseded"],
  succeeded: ["succeeded", "superseded"],
  failed: ["failed", "superseded"],
  canceled: ["canceled", "superseded"],
  superseded: ["superseded"],
};

const ACTIVE_AI_JOB_STATUSES = new Set<AiJobStatus>([
  "queued",
  "running",
  "retrying",
]);

const TERMINAL_AI_JOB_STATUSES = new Set<AiJobStatus>([
  "succeeded",
  "failed",
  "canceled",
  "superseded",
]);

const HARD_NON_RETRYABLE_ERROR_CODES = new Set([
  "missing_auth",
  "missing_ownership",
  "invalid_input",
  "unsupported_mime",
  "unsupported_format",
  "plan_denied",
  "quota_exceeded",
  "invalid_provider_output",
  "anchor_unresolved",
  "blank_source",
]);

const AUTOMATIC_RETRYABLE_ERROR_CODES = new Set([
  "provider_timeout",
  "provider_rate_limited",
  "provider_5xx",
  "network_failure",
  "local_timeout",
  "storage_transient",
  "storage_read_failed",
  "storage_write_failed",
]);

const MANUAL_RETRYABLE_ERROR_CODES = new Set([
  ...AUTOMATIC_RETRYABLE_ERROR_CODES,
  "provider_not_configured",
  "empty_output",
]);

const DEFAULT_MAX_ATTEMPTS = 3;

const PRESENTATION_LABELS: Record<
  AiJobSurface,
  Record<AiJobPresentationState, string>
> = {
  transcription: {
    not_requested: "Transcript not requested",
    queued: "Transcript queued",
    running: "Transcribing",
    retrying: "Retrying transcription",
    complete: "Transcript ready",
    failed: "Transcription failed",
    canceled: "Transcription canceled",
    superseded: "Transcript superseded",
    stale: "Transcript may be out of date",
  },
  transcript_cleaning: {
    not_requested: "Transcript cleaning not requested",
    queued: "Transcript cleaning queued",
    running: "Cleaning transcript",
    retrying: "Retrying transcript cleaning",
    complete: "Cleaned transcript ready",
    failed: "Transcript cleaning failed",
    canceled: "Transcript cleaning canceled",
    superseded: "Transcript cleaning superseded",
    stale: "Cleaned transcript may be out of date",
  },
  meeting_notes: {
    not_requested: "No Summary yet",
    queued: "Summary waiting",
    running: "Writing the Summary",
    retrying: "Writing the Summary again",
    complete: "Summary ready",
    failed: "Summary failed",
    canceled: "Summary canceled",
    superseded: "Summary replaced",
    stale: "Summary may be out of date",
  },
  tts: {
    not_requested: "Speech not generated",
    queued: "Speech queued",
    running: "Generating speech",
    retrying: "Retrying speech",
    complete: "Speech ready",
    failed: "Speech generation failed",
    canceled: "Speech generation canceled",
    superseded: "Speech superseded",
    stale: "Speech may be out of date",
  },
};

const SAFE_ERROR_MESSAGES = {
  missing_auth: "Sign in again to continue.",
  missing_ownership: "You do not have access to this item.",
  invalid_input: "Check the input and try again.",
  unsupported_mime: "This file type is not supported.",
  unsupported_format: "This file type is not supported.",
  plan_denied: "Your plan does not include this feature.",
  quota_exceeded: "You’ve used up this month’s allowance.",
  provider_not_configured: "This isn’t turned on yet.",
  provider_timeout: "This took too long on our side. Try again in a moment.",
  provider_rate_limited: "Our AI service is busy. Try again in a moment.",
  provider_5xx: "Our AI service is down right now. Try again in a few minutes.",
  network_failure: "We couldn’t reach our AI service. Try again in a moment.",
  local_timeout: "Local processing timed out.",
  empty_output: "Nothing came back from our AI service. Try again.",
  storage_transient: "Storage is temporarily unavailable.",
  storage_read_failed: "Storage is temporarily unavailable.",
  storage_write_failed: "Storage is temporarily unavailable.",
  invalid_provider_output: "Our AI service sent back something we couldn’t use. Try again.",
  anchor_unresolved: "The requested source could not be found.",
  blank_source: "There is no text to process.",
  unknown: "Something went wrong on our side. Try again.",
} satisfies Record<AiJobFailureCode, string>;

export function isTerminalAiJobStatus(status: AiJobStatus): boolean {
  return TERMINAL_AI_JOB_STATUSES.has(status);
}

export function isActiveAiJobStatus(status: AiJobStatus): boolean {
  return ACTIVE_AI_JOB_STATUSES.has(status);
}

export function canTransitionAiJobStatus(
  from: AiJobStatus,
  to: AiJobStatus,
): boolean {
  return AI_JOB_STATUS_TRANSITIONS[from].includes(to);
}

export function canRetryAiJob(
  job: AiJobLifecycleSnapshot,
  options: { mode?: AiJobRetryMode } = {},
): boolean {
  const mode = options.mode ?? "manual";
  const errorCode = job.errorCode ?? null;

  if (job.status !== "failed" && job.status !== "retrying") {
    return false;
  }

  if (errorCode !== null && HARD_NON_RETRYABLE_ERROR_CODES.has(errorCode)) {
    return false;
  }

  if (mode === "automatic") {
    if (job.status !== "retrying") {
      return false;
    }

    if (
      errorCode !== null &&
      !AUTOMATIC_RETRYABLE_ERROR_CODES.has(errorCode)
    ) {
      return false;
    }

    return getAttemptCount(job) < getMaxAttempts(job);
  }

  if (errorCode === null) {
    return true;
  }

  return (
    MANUAL_RETRYABLE_ERROR_CODES.has(errorCode) ||
    !HARD_NON_RETRYABLE_ERROR_CODES.has(errorCode)
  );
}

export function getAiJobPresentationState(
  input: AiJobPresentationInput,
): AiJobPresentationState {
  const outputFreshness = input.outputFreshness ?? "missing";
  const status = input.job?.status ?? null;

  if (status === null) {
    return getPresentationStateFromOutputFreshness(outputFreshness);
  }

  if (status === "succeeded") {
    return getSucceededPresentationState(outputFreshness);
  }

  if (status === "superseded") {
    return "superseded";
  }

  if (status === "failed") {
    return "failed";
  }

  if (status === "canceled") {
    return "canceled";
  }

  return status;
}

export function getAiJobPresentation(input: {
  surface: AiJobSurface;
  job?: AiJobLifecycleSnapshot | null;
  outputFreshness?: AiOutputFreshness;
}): AiJobPresentation {
  const outputFreshness = input.outputFreshness ?? "missing";
  const state = getAiJobPresentationState({
    job: input.job,
    outputFreshness,
  });
  const status = input.job?.status ?? null;
  const isActive = status === null ? false : isActiveAiJobStatus(status);
  const isTerminal = status === null ? false : isTerminalAiJobStatus(status);
  const showsOutput =
    outputFreshness === "current" ||
    outputFreshness === "stale" ||
    outputFreshness === "superseded";

  return {
    surface: input.surface,
    job: input.job,
    outputFreshness,
    state,
    label: PRESENTATION_LABELS[input.surface][state],
    isActive,
    isTerminal,
    showsOutput,
    canRetry: input.job ? canRetryAiJob(input.job) : false,
    canCancel:
      status === "queued" || status === "running" || status === "retrying",
    disablesPrimaryAction: isActive,
  };
}

export function getAiOutputFreshness(
  input: AiOutputFreshnessInput,
): AiOutputFreshness {
  if (!input.output) {
    return "missing";
  }

  if (hasComparableValue(input.output.supersededAt)) {
    return "superseded";
  }

  if (hasComparableValue(input.output.staleAt)) {
    return "stale";
  }

  const currentSource = input.currentSource;
  if (!currentSource) {
    return "current";
  }

  if (
    sourceValueChanged(input.output.sourceHash, currentSource.sourceHash) ||
    sourceValueChanged(
      input.output.sourceRevision,
      currentSource.sourceRevision,
    ) ||
    sourceValueChanged(
      input.output.sourceUpdatedAt,
      currentSource.sourceUpdatedAt,
    ) ||
    sourceValueChanged(
      input.output.providerProfile,
      currentSource.providerProfile,
    )
  ) {
    return "stale";
  }

  return "current";
}

export function shouldSupersedeGeneratedOutput(
  input: AiSupersedeGeneratedOutputInput,
): boolean {
  const replacementJobId = input.replacementJob?.id ?? null;

  if (
    !input.existingOutput ||
    !replacementJobId ||
    input.replacementJob?.status !== "succeeded" ||
    hasComparableValue(input.existingOutput.supersededAt)
  ) {
    return false;
  }

  return input.existingOutput.generationJobId !== replacementJobId;
}

export function normalizeProviderFailure(
  input: AiProviderFailureInput,
): NormalizedProviderFailure {
  const errorCode = getFailureErrorCode(input);
  const normalized: NormalizedProviderFailure = {
    errorCode,
    errorMessage: SAFE_ERROR_MESSAGES[errorCode] ?? SAFE_ERROR_MESSAGES.unknown,
    retryable: canRetryAiJob({ status: "failed", errorCode }),
    automaticRetryable: canRetryAiJob(
      {
        status: "retrying",
        attempts: 0,
        maxAttempts: getDefaultMaxAttempts(errorCode),
        errorCode,
      },
      { mode: "automatic" },
    ),
  };

  if (input.providerName) {
    normalized.providerName = input.providerName;
  }

  if (input.providerRequestId) {
    normalized.providerRequestId = input.providerRequestId;
  }

  return normalized;
}

function getAttemptCount(job: Pick<AiJobLifecycleSnapshot, "attempts">): number {
  return Math.max(0, job.attempts ?? 0);
}

function getMaxAttempts(
  job: Pick<AiJobLifecycleSnapshot, "maxAttempts" | "errorCode">,
): number {
  return Math.max(1, job.maxAttempts ?? getDefaultMaxAttempts(job.errorCode));
}

function getDefaultMaxAttempts(errorCode: string | null | undefined): number {
  return errorCode === "local_timeout" ? 2 : DEFAULT_MAX_ATTEMPTS;
}

function getPresentationStateFromOutputFreshness(
  outputFreshness: AiOutputFreshness,
): AiJobPresentationState {
  if (outputFreshness === "current") {
    return "complete";
  }

  if (outputFreshness === "stale") {
    return "stale";
  }

  if (outputFreshness === "superseded") {
    return "superseded";
  }

  return "not_requested";
}

function getSucceededPresentationState(
  outputFreshness: AiOutputFreshness,
): AiJobPresentationState {
  if (outputFreshness === "stale") {
    return "stale";
  }

  if (outputFreshness === "superseded") {
    return "superseded";
  }

  return "complete";
}

function getFailureErrorCode(input: AiProviderFailureInput): AiJobFailureCode {
  const kind = input.kind?.toString().trim().toLowerCase() ?? "";

  if (kind === "rate_limited") {
    return "provider_rate_limited";
  }

  if (Object.prototype.hasOwnProperty.call(SAFE_ERROR_MESSAGES, kind)) {
    return kind as AiJobFailureCode;
  }

  if (input.statusCode === 408 || input.statusCode === 504) {
    return "provider_timeout";
  }

  if (input.statusCode === 429) {
    return "provider_rate_limited";
  }

  if (input.statusCode && input.statusCode >= 500) {
    return "provider_5xx";
  }

  if (input.statusCode === 401 || input.statusCode === 403) {
    return "provider_not_configured";
  }

  if (input.statusCode === 400 || input.statusCode === 422) {
    return "invalid_provider_output";
  }

  return "unknown";
}

function sourceValueChanged(
  outputValue: AiComparableSourceValue | null | undefined,
  currentValue: AiComparableSourceValue | null | undefined,
): boolean {
  if (!hasComparableValue(currentValue)) {
    return false;
  }

  if (!hasComparableValue(outputValue)) {
    return true;
  }

  return (
    toComparableSourceValue(outputValue) !== toComparableSourceValue(currentValue)
  );
}

function hasComparableValue(
  value: AiComparableSourceValue | string | null | undefined,
): value is AiComparableSourceValue | string {
  return value !== null && value !== undefined && value !== "";
}

function toComparableSourceValue(value: AiComparableSourceValue | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

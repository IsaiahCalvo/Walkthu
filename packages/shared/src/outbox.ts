// packages/shared/src/outbox.ts
// Typed offline outbox - discriminated union on entity and operation.
// Mobile stores versioned queued rows and uses the runtime helpers here to
// reject malformed or unsupported replay payloads before touching Supabase.
//
// The current shared surface covers 8 entities x 4 ops = 32 variants.
//   Entities: Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange
//   Ops:      insert | update | delete | upload
// Every variant carries a top-level `version: number` outside payload.
//
// Entity discriminator literals:
//   walkthrough | floor | floorAsset | nodes (plural - matches the existing
//   apps/mobile/src/storage/localDatabase.ts outbox table convention)
//   noteBlock | mediaAsset | audioRecording | audioRange

import type {
  EntityId,
  Walkthrough,
  Floor,
  FloorAsset,
  Node,
  NoteBlock,
  MediaAsset,
  AudioRecording,
  AudioRange,
} from "./types";

export const OUTBOX_ENTRY_VERSION = 1 as const;

export const OUTBOX_OPERATIONS = [
  "insert",
  "update",
  "delete",
  "upload",
] as const;

export type OutboxOperation = (typeof OUTBOX_OPERATIONS)[number];

export const OUTBOX_ENTITIES = [
  "walkthrough",
  "floor",
  "floorAsset",
  "nodes",
  "noteBlock",
  "mediaAsset",
  "audioRecording",
  "audioRange",
] as const;

export type OutboxEntity = (typeof OUTBOX_ENTITIES)[number];

export type DeletePayload = { id: EntityId };
export type UploadPayload = {
  id: EntityId;
  localPath: string;
  storagePath: string;
  bucketName?: string;
  contentType?: string;
  uploadCompletedAt?: string | null;
};

export const OUTBOX_RECOVERY_STATES = [
  "pending",
  "retrying",
  "dead_letter",
] as const;

export type OutboxRecoveryState = (typeof OUTBOX_RECOVERY_STATES)[number];

export type OutboxFailureCode =
  | "transient_error"
  | "conflict"
  | "malformed_payload"
  | "unsupported_entity"
  | "unsupported_action"
  | "unsupported_version"
  | "unsupported_upload"
  | "payload_mismatch"
  | "local_file_unavailable"
  | "max_attempts_exceeded";

export type OutboxFailureClassification = {
  code: OutboxFailureCode;
  message: string;
  terminal: boolean;
};

export type OutboxFailurePlan = OutboxFailureClassification & {
  attempts: number;
  state: Exclude<OutboxRecoveryState, "pending">;
  nextAttemptAt: string | null;
};

export type OutboxReplayError = Error & {
  outboxFailureCode?: OutboxFailureCode;
  terminalOutboxFailure?: boolean;
};

export const OUTBOX_RETRY_BASE_DELAY_MS = 30_000;
export const OUTBOX_RETRY_MAX_DELAY_MS = 15 * 60_000;
export const OUTBOX_MAX_RETRY_ATTEMPTS = 8;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isOutboxOperation(value: unknown): value is OutboxOperation {
  return (
    typeof value === "string" &&
    (OUTBOX_OPERATIONS as readonly string[]).includes(value)
  );
}

export function isOutboxEntity(value: unknown): value is OutboxEntity {
  return (
    typeof value === "string" &&
    (OUTBOX_ENTITIES as readonly string[]).includes(value)
  );
}

export function isSupportedOutboxVersion(
  value: unknown,
): value is typeof OUTBOX_ENTRY_VERSION {
  return value === OUTBOX_ENTRY_VERSION;
}

export function isOutboxRecoveryState(
  value: unknown,
): value is OutboxRecoveryState {
  return (
    typeof value === "string" &&
    (OUTBOX_RECOVERY_STATES as readonly string[]).includes(value)
  );
}

export function isDeletePayload(value: unknown): value is DeletePayload {
  return isRecord(value) && typeof value.id === "string" && value.id.length > 0;
}

export function isUploadPayload(value: unknown): value is UploadPayload {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.localPath === "string" &&
    value.localPath.length > 0 &&
    typeof value.storagePath === "string" &&
    value.storagePath.length > 0
  );
}

export type OutboxPayloadValidation =
  | { valid: true }
  | { valid: false; reason: string };

export function validateOutboxPayloadForOperation(
  operation: OutboxOperation,
  payload: unknown,
): OutboxPayloadValidation {
  switch (operation) {
    case "insert":
    case "update":
      return isDeletePayload(payload)
        ? { valid: true }
        : {
            valid: false,
            reason: `${operation} outbox payload must be an object with a string id`,
          };
    case "delete":
      return isDeletePayload(payload)
        ? { valid: true }
        : {
            valid: false,
            reason: "delete outbox payload must be an object with a string id",
          };
    case "upload":
      return isUploadPayload(payload)
        ? { valid: true }
        : {
            valid: false,
            reason:
              "upload outbox payload must include string id, localPath, and storagePath",
          };
  }
}

export function createOutboxReplayError(
  code: OutboxFailureCode,
  message: string,
  terminal = true,
): OutboxReplayError {
  const error = new Error(message) as OutboxReplayError;
  error.outboxFailureCode = code;
  error.terminalOutboxFailure = terminal;
  return error;
}

export function sanitizeOutboxErrorMessage(error: unknown, maxLength = 240): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Unknown sync error";
  const sanitized = raw
    .replace(/https?:\/\/\S+/g, "[url]")
    .replace(/\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g, "[token]")
    .replace(/\b(?:eyJ|sk_|pk_|sbp_)[A-Za-z0-9._-]{16,}\b/g, "[token]")
    .replace(/\s+/g, " ")
    .trim();

  if (sanitized.length <= maxLength) {
    return sanitized || "Unknown sync error";
  }

  return `${sanitized.slice(0, maxLength - 1)}…`;
}

export function classifyOutboxReplayError(
  error: unknown,
): OutboxFailureClassification {
  const replayError =
    error instanceof Error ? (error as OutboxReplayError) : null;
  const message = sanitizeOutboxErrorMessage(error);

  if (replayError?.outboxFailureCode) {
    return {
      code: replayError.outboxFailureCode,
      message,
      terminal: replayError.terminalOutboxFailure ?? true,
    };
  }

  if (/unsupported outbox version/i.test(message)) {
    return { code: "unsupported_version", message, terminal: true };
  }
  if (/unsupported outbox action/i.test(message)) {
    return { code: "unsupported_action", message, terminal: true };
  }
  if (/unsupported outbox entity/i.test(message)) {
    return { code: "unsupported_entity", message, terminal: true };
  }
  if (/upload outbox replay is only implemented/i.test(message)) {
    return { code: "unsupported_upload", message, terminal: true };
  }
  if (/does not match queued entity_id/i.test(message)) {
    return { code: "payload_mismatch", message, terminal: true };
  }
  if (
    /payload .*must|must include|payload is not valid json|missing .*payload|payload .*missing|media upload payload is missing/i.test(
      message,
    )
  ) {
    return { code: "malformed_payload", message, terminal: true };
  }
  if (/could not read local media file/i.test(message)) {
    return { code: "local_file_unavailable", message, terminal: true };
  }

  return { code: "transient_error", message, terminal: false };
}

export function planOutboxFailure(input: {
  error: unknown;
  previousAttempts: number;
  now?: Date;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxAttempts?: number;
}): OutboxFailurePlan {
  const classification = classifyOutboxReplayError(input.error);
  const attempts = Math.max(0, input.previousAttempts) + 1;
  const maxAttempts = input.maxAttempts ?? OUTBOX_MAX_RETRY_ATTEMPTS;
  const now = input.now ?? new Date();

  if (classification.terminal) {
    return {
      ...classification,
      attempts,
      state: "dead_letter",
      nextAttemptAt: null,
    };
  }

  if (attempts >= maxAttempts) {
    return {
      code: "max_attempts_exceeded",
      message: `Max retry attempts reached after transient error: ${classification.message}`,
      terminal: true,
      attempts,
      state: "dead_letter",
      nextAttemptAt: null,
    };
  }

  const delayMs = Math.min(
    (input.baseDelayMs ?? OUTBOX_RETRY_BASE_DELAY_MS) * 2 ** (attempts - 1),
    input.maxDelayMs ?? OUTBOX_RETRY_MAX_DELAY_MS,
  );

  return {
    ...classification,
    attempts,
    state: "retrying",
    nextAttemptAt: new Date(now.getTime() + delayMs).toISOString(),
  };
}

export type OutboxMutationReplayDecision =
  | "apply"
  | "accept_duplicate"
  | "conflict";

export function decideOutboxMutationReplay(input: {
  operation: "update" | "delete";
  baseUpdatedAt: string | null;
  remoteUpdatedAt: string;
  remoteDeletedAt: string | null;
  mutationAlreadyApplied: boolean;
}): OutboxMutationReplayDecision {
  if (input.remoteDeletedAt) {
    return input.operation === "delete" ? "accept_duplicate" : "conflict";
  }
  if (!input.baseUpdatedAt) return "conflict";
  if (input.remoteUpdatedAt === input.baseUpdatedAt) return "apply";
  return input.mutationAlreadyApplied ? "accept_duplicate" : "conflict";
}

export namespace WalkthroughOutbox {
  export type Insert = { entity: "walkthrough"; op: "insert"; payload: Walkthrough; version: number };
  export type Update = { entity: "walkthrough"; op: "update"; payload: Walkthrough; version: number };
  export type Delete = { entity: "walkthrough"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "walkthrough"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace FloorOutbox {
  export type Insert = { entity: "floor"; op: "insert"; payload: Floor; version: number };
  export type Update = { entity: "floor"; op: "update"; payload: Floor; version: number };
  export type Delete = { entity: "floor"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "floor"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace FloorAssetOutbox {
  export type Insert = { entity: "floorAsset"; op: "insert"; payload: FloorAsset; version: number };
  export type Update = { entity: "floorAsset"; op: "update"; payload: FloorAsset; version: number };
  export type Delete = { entity: "floorAsset"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "floorAsset"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace NodeOutbox {
  export type Insert = { entity: "nodes"; op: "insert"; payload: Node; version: number };
  export type Update = { entity: "nodes"; op: "update"; payload: Node; version: number };
  export type Delete = { entity: "nodes"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "nodes"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace NoteBlockOutbox {
  export type Insert = { entity: "noteBlock"; op: "insert"; payload: NoteBlock; version: number };
  export type Update = { entity: "noteBlock"; op: "update"; payload: NoteBlock; version: number };
  export type Delete = { entity: "noteBlock"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "noteBlock"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace MediaAssetOutbox {
  export type Insert = { entity: "mediaAsset"; op: "insert"; payload: MediaAsset; version: number };
  export type Update = { entity: "mediaAsset"; op: "update"; payload: MediaAsset; version: number };
  export type Delete = { entity: "mediaAsset"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "mediaAsset"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace AudioRecordingOutbox {
  export type Insert = { entity: "audioRecording"; op: "insert"; payload: AudioRecording; version: number };
  export type Update = { entity: "audioRecording"; op: "update"; payload: AudioRecording; version: number };
  export type Delete = { entity: "audioRecording"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "audioRecording"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace AudioRangeOutbox {
  export type Insert = { entity: "audioRange"; op: "insert"; payload: AudioRange; version: number };
  export type Update = { entity: "audioRange"; op: "update"; payload: AudioRange; version: number };
  export type Delete = { entity: "audioRange"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "audioRange"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export type OutboxEntry =
  | WalkthroughOutbox.Any
  | FloorOutbox.Any
  | FloorAssetOutbox.Any
  | NodeOutbox.Any
  | NoteBlockOutbox.Any
  | MediaAssetOutbox.Any
  | AudioRecordingOutbox.Any
  | AudioRangeOutbox.Any;

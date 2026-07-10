import type {
  DeletePayload,
  OutboxEntity,
  OutboxEntry,
  OutboxOperation as SharedOutboxOperation,
  UploadPayload,
} from "@walkthrough/shared";
import {
  OUTBOX_ENTRY_VERSION,
  createOutboxReplayError,
  isOutboxOperation,
  isSupportedOutboxVersion,
  validateOutboxPayloadForOperation,
} from "@walkthrough/shared";

type SharedOutboxEntity = OutboxEntry["entity"];

export type MobileOutboxEntity = Extract<
  SharedOutboxEntity,
  "nodes" | "noteBlock" | "mediaAsset" | "audioRecording"
>;
export type MobileQueuedOutboxEntry = Extract<
  OutboxEntry,
  { entity: MobileOutboxEntity }
>;
export type MobileQueuedOutboxAction<
  Entity extends MobileOutboxEntity = MobileOutboxEntity,
> = Extract<MobileQueuedOutboxEntry, { entity: Entity }>["op"];
export type LocalOutboxAction = SharedOutboxOperation;

export type LegacyOutboxEntity = "notes" | "media_assets";

export const MOBILE_OUTBOX_VERSION = OUTBOX_ENTRY_VERSION;

const sharedOutboxReplayTables = {
  walkthrough: "walkthroughs",
  floor: "floors",
  floorAsset: "floor_assets",
  nodes: "nodes",
  noteBlock: "notes",
  mediaAsset: "media_assets",
  audioRecording: "audio_recordings",
  audioRange: "audio_ranges",
} as const satisfies Record<OutboxEntity, string>;

const legacyOutboxReplayTables = {
  notes: "notes",
  media_assets: "media_assets",
} as const satisfies Record<LegacyOutboxEntity, string>;

export type OutboxReplayTable =
  | (typeof sharedOutboxReplayTables)[OutboxEntity]
  | (typeof legacyOutboxReplayTables)[LegacyOutboxEntity];

type OutboxReplayInput = {
  entity: string;
  entityId: string;
  operation: string;
  payload: unknown;
  version?: number | null;
};

export type OutboxMutationReplayPlan = {
  action: "insert" | "update";
  entity: string;
  entityId: string;
  table: OutboxReplayTable;
  payload: Record<string, unknown>;
  version: typeof OUTBOX_ENTRY_VERSION;
};

export type OutboxDeleteReplayPlan = {
  action: "delete";
  entity: string;
  entityId: string;
  table: OutboxReplayTable;
  payload: DeletePayload;
  version: typeof OUTBOX_ENTRY_VERSION;
};

export type OutboxUploadReplayPlan = {
  action: "upload";
  entity: string;
  entityId: string;
  table: OutboxReplayTable;
  payload: UploadPayload;
  version: typeof OUTBOX_ENTRY_VERSION;
  unsupportedReason?: string;
};

export type OutboxReplayPlan =
  | OutboxMutationReplayPlan
  | OutboxDeleteReplayPlan
  | OutboxUploadReplayPlan;

function hasOwnKey<T extends object>(
  record: T,
  key: PropertyKey,
): key is keyof T {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function outboxReplayTableForEntity(entity: string): OutboxReplayTable {
  if (hasOwnKey(sharedOutboxReplayTables, entity)) {
    return sharedOutboxReplayTables[entity];
  }

  // Keep old queued rows replayable after mobile switches to shared entity names.
  if (hasOwnKey(legacyOutboxReplayTables, entity)) {
    return legacyOutboxReplayTables[entity];
  }

  throw createOutboxReplayError(
    "unsupported_entity",
    `Unsupported outbox entity: ${entity}`,
  );
}

export function normalizeOutboxVersion(
  version: unknown,
): typeof OUTBOX_ENTRY_VERSION {
  if (version === null || version === undefined) {
    return OUTBOX_ENTRY_VERSION;
  }

  if (isSupportedOutboxVersion(version)) {
    return version;
  }

  throw createOutboxReplayError(
    "unsupported_version",
    `Unsupported outbox version: ${String(version)}`,
  );
}

export function parseOutboxAction(action: string): LocalOutboxAction {
  if (isOutboxOperation(action)) {
    return action;
  }

  throw createOutboxReplayError(
    "unsupported_action",
    `Unsupported outbox action: ${action}`,
  );
}

function requireRecordPayload(
  action: LocalOutboxAction,
  payload: unknown,
): Record<string, unknown> {
  const validation = validateOutboxPayloadForOperation(action, payload);
  if (!validation.valid) {
    throw createOutboxReplayError("malformed_payload", validation.reason);
  }

  return payload as Record<string, unknown>;
}

function ensureMatchingPayloadId(
  entityId: string,
  payload: { id: string },
): void {
  if (payload.id !== entityId) {
    throw createOutboxReplayError(
      "payload_mismatch",
      `Outbox payload id ${payload.id} does not match queued entity_id ${entityId}`,
    );
  }
}

export function buildOutboxReplayPlan(
  input: OutboxReplayInput,
): OutboxReplayPlan {
  const version = normalizeOutboxVersion(input.version);
  const action = parseOutboxAction(input.operation);
  const table = outboxReplayTableForEntity(input.entity);
  const payload = requireRecordPayload(action, input.payload);
  const typedPayload = payload as { id: string };
  ensureMatchingPayloadId(input.entityId, typedPayload);

  switch (action) {
    case "insert":
    case "update":
      return {
        action,
        entity: input.entity,
        entityId: input.entityId,
        table,
        payload,
        version,
      };
    case "delete":
      return {
        action,
        entity: input.entity,
        entityId: input.entityId,
        table,
        payload: typedPayload,
        version,
      };
    case "upload":
      return {
        action,
        entity: input.entity,
        entityId: input.entityId,
        table,
        payload: payload as UploadPayload,
        version,
        unsupportedReason:
          input.entity === "mediaAsset" || input.entity === "audioRecording"
            ? undefined
            : "Upload outbox replay is only implemented for mediaAsset and audioRecording payloads on mobile.",
      };
  }
}

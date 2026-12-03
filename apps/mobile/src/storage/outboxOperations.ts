import { checkWalkthroughName } from "@/storage/walkthroughName";
import type {
  DeletePayload,
  OutboxEntity,
  OutboxEntry,
  OutboxOperation as SharedOutboxOperation,
  UploadPayload,
} from "@walkthrough/shared";
import {
  NODE_LOCATION_MAX,
  OUTBOX_ENTRY_VERSION,
  createOutboxReplayError,
  isOutboxOperation,
  isSupportedOutboxVersion,
  validateOutboxPayloadForOperation,
} from "@walkthrough/shared";

type SharedOutboxEntity = OutboxEntry["entity"];

export type MobileOutboxEntity = Extract<
  SharedOutboxEntity,
  "walkthrough" | "nodes" | "noteBlock" | "mediaAsset" | "audioRecording" | "audioRange"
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

export const MOBILE_REVISION_ENTITY_REGISTRY = {
  nodes: { table: "nodes", outboxAliases: ["nodes"] },
  noteBlock: { table: "notes", outboxAliases: ["noteBlock", "notes"] },
} as const;

export type MobileRevisionEntity = keyof typeof MOBILE_REVISION_ENTITY_REGISTRY;

export function mobileRevisionEntityFor(
  entity: string,
): MobileRevisionEntity | null {
  for (const [canonical, config] of Object.entries(
    MOBILE_REVISION_ENTITY_REGISTRY,
  ) as Array<
    [MobileRevisionEntity, (typeof MOBILE_REVISION_ENTITY_REGISTRY)[MobileRevisionEntity]]
  >) {
    if ((config.outboxAliases as readonly string[]).includes(entity)) {
      return canonical;
    }
  }
  return null;
}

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

export type OutboxMutationIdentity = {
  walkthroughId: string;
  baseUpdatedAt: string | null;
};

export type OutboxInsertReplayPlan = {
  action: "insert";
  entity: string;
  entityId: string;
  table: OutboxReplayTable;
  payload: Record<string, unknown>;
  version: typeof OUTBOX_ENTRY_VERSION;
};

export type OutboxUpdateReplayPlan = {
  action: "update";
  entity: string;
  entityId: string;
  table: OutboxReplayTable;
  identity: OutboxMutationIdentity;
  patch: Record<string, unknown>;
  /** Walkthrough rename only: the web name this rename replaces. */
  baseName?: string;
  version: typeof OUTBOX_ENTRY_VERSION;
};

export type OutboxDeleteReplayPlan = {
  action: "delete";
  entity: string;
  entityId: string;
  table: OutboxReplayTable;
  payload: DeletePayload & Record<string, unknown>;
  identity?: OutboxMutationIdentity;
  deletedAt?: string;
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
  | OutboxInsertReplayPlan
  | OutboxUpdateReplayPlan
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
      return {
        action,
        entity: input.entity,
        entityId: input.entityId,
        table,
        payload: insertPayloadForEntity(input.entity, payload),
        version,
      };
    case "update": {
      const identity = scopedMutationIdentity(input.entity, payload);
      const patch = mutablePatchForEntity(input.entity, payload);
      return {
        action,
        entity: input.entity,
        entityId: input.entityId,
        table,
        identity,
        patch,
        ...(input.entity === "walkthrough" && typeof payload.base_name === "string"
          ? { baseName: payload.base_name }
          : {}),
        version,
      };
    }
    case "delete":
      return scopedDeletePlan({
        action,
        entity: input.entity,
        entityId: input.entityId,
        table,
        payload: typedPayload,
        version,
      });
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

const NODE_ENTITIES = new Set(
  MOBILE_REVISION_ENTITY_REGISTRY.nodes.outboxAliases as readonly string[],
);
const NOTE_ENTITIES = new Set(
  MOBILE_REVISION_ENTITY_REGISTRY.noteBlock.outboxAliases as readonly string[],
);

const NODE_INSERT_FIELDS = [
  "id",
  "owner_id",
  "walkthrough_id",
  "floor_id",
  "client_id",
  "title",
  "page_index",
  "x_pct",
  "y_pct",
  "node_type_id",
  // Retained only so already-queued v1 inserts remain replayable.
  "x",
  "y",
] as const;

const NOTE_INSERT_FIELDS = [
  "id",
  "owner_id",
  "walkthrough_id",
  "floor_id",
  "node_id",
  "client_id",
  "input_kind",
  "text",
  "drawing_path",
] as const;

const AUDIO_RANGE_INSERT_FIELDS = [
  "id",
  "owner_id",
  "walkthrough_id",
  "recording_id",
  "node_id",
  "media_asset_id",
  "start_ms",
  "end_ms",
  "duration_ms",
] as const;

const NODE_MUTABLE_FIELDS = [
  "title",
  "page_index",
  "x_pct",
  "y_pct",
  "node_type_id",
  "location",
] as const;

// A walkthrough is renamed on the phone; nothing else about it is edited here.
const WALKTHROUGH_MUTABLE_FIELDS = ["name"] as const;

const NOTE_MUTABLE_FIELDS = [
  "text",
  "input_kind",
  "drawing_path",
] as const;

function insertPayloadForEntity(
  entity: string,
  payload: Record<string, unknown>,
) {
  if (NODE_ENTITIES.has(entity)) {
    const picked = pickPresent(payload, NODE_INSERT_FIELDS);
    validateRevisionInsertIdentity(picked);
    validateCanonicalNodeInsert(picked);
    return picked;
  }
  if (NOTE_ENTITIES.has(entity)) {
    const picked = pickPresent(payload, NOTE_INSERT_FIELDS);
    validateRevisionInsertIdentity(picked);
    validateCanonicalNoteInsert(picked);
    return picked;
  }
  if (entity === "audioRange") {
    const picked = pickPresent(payload, AUDIO_RANGE_INSERT_FIELDS);
    validateRevisionInsertIdentity(picked);
    validateCanonicalAudioRangeInsert(picked);
    return picked;
  }

  // Inserts for legacy queue entities remain compatible, but never forward
  // remote-generated or tenant-assignment columns from persisted JSON.
  const {
    created_at: _createdAt,
    updated_at: _updatedAt,
    deleted_at: _deletedAt,
    organization_id: _organizationId,
    ...safe
  } = payload;
  return safe;
}

function validateRevisionInsertIdentity(payload: Record<string, unknown>) {
  requiredIdentityString(payload, "owner_id");
  requiredIdentityString(payload, "walkthrough_id");
}

function validateCanonicalNodeInsert(payload: Record<string, unknown>) {
  const canonical =
    hasOwnKey(payload, "page_index") ||
    hasOwnKey(payload, "x_pct") ||
    hasOwnKey(payload, "y_pct");
  if (!canonical) return;
  const valid =
    typeof payload.owner_id === "string" &&
    typeof payload.walkthrough_id === "string" &&
    typeof payload.floor_id === "string" &&
    typeof payload.client_id === "string" &&
    typeof payload.title === "string" &&
    Number.isInteger(payload.page_index) &&
    Number(payload.page_index) >= 0 &&
    typeof payload.x_pct === "number" &&
    Number.isFinite(payload.x_pct) &&
    payload.x_pct >= 0 &&
    payload.x_pct <= 1 &&
    typeof payload.y_pct === "number" &&
    Number.isFinite(payload.y_pct) &&
    payload.y_pct >= 0 &&
    payload.y_pct <= 1 &&
    (!hasOwnKey(payload, "node_type_id") ||
      payload.node_type_id === null ||
      typeof payload.node_type_id === "string");
  if (!valid) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Outbox payload has an invalid canonical node insert.",
    );
  }
}

function validateCanonicalNoteInsert(payload: Record<string, unknown>) {
  const canonical =
    hasOwnKey(payload, "owner_id") ||
    hasOwnKey(payload, "walkthrough_id") ||
    hasOwnKey(payload, "client_id") ||
    hasOwnKey(payload, "input_kind");
  if (!canonical) return;
  const valid =
    typeof payload.owner_id === "string" &&
    typeof payload.walkthrough_id === "string" &&
    typeof payload.client_id === "string" &&
    (payload.input_kind === "typed" || payload.input_kind === "freehand") &&
    (payload.text === null || typeof payload.text === "string") &&
    (!hasOwnKey(payload, "floor_id") ||
      payload.floor_id === null ||
      typeof payload.floor_id === "string") &&
    (!hasOwnKey(payload, "node_id") ||
      payload.node_id === null ||
      typeof payload.node_id === "string") &&
    (!hasOwnKey(payload, "drawing_path") ||
      payload.drawing_path === null ||
      typeof payload.drawing_path === "string");
  if (!valid) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Outbox payload has an invalid canonical note insert.",
    );
  }
}

function validateCanonicalAudioRangeInsert(payload: Record<string, unknown>) {
  const valid =
    typeof payload.id === "string" &&
    payload.id.trim().length > 0 &&
    typeof payload.owner_id === "string" &&
    typeof payload.walkthrough_id === "string" &&
    typeof payload.recording_id === "string" &&
    payload.recording_id.trim().length > 0 &&
    payload.recording_id !== "master" &&
    typeof payload.start_ms === "number" &&
    Number.isInteger(payload.start_ms) &&
    payload.start_ms >= 0 &&
    (payload.end_ms === null ||
      (typeof payload.end_ms === "number" &&
        Number.isInteger(payload.end_ms) &&
        payload.end_ms >= payload.start_ms)) &&
    (!hasOwnKey(payload, "duration_ms") ||
      payload.duration_ms === null ||
      (typeof payload.duration_ms === "number" &&
        Number.isInteger(payload.duration_ms) &&
        payload.duration_ms >= 0)) &&
    (!hasOwnKey(payload, "node_id") ||
      payload.node_id === null ||
      typeof payload.node_id === "string") &&
    (!hasOwnKey(payload, "media_asset_id") ||
      payload.media_asset_id === null ||
      typeof payload.media_asset_id === "string");
  if (!valid) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Outbox payload has an invalid canonical audio range insert.",
    );
  }
}

function scopedMutationIdentity(
  entity: string,
  payload: Record<string, unknown>,
): OutboxMutationIdentity {
  const isWalkthrough = entity === "walkthrough";
  if (!isWalkthrough && !NODE_ENTITIES.has(entity) && !NOTE_ENTITIES.has(entity)) {
    throw createOutboxReplayError(
      "unsupported_action",
      `Update outbox replay is not supported for ${entity}.`,
    );
  }
  // A walkthrough row is its own scope: its id is the walkthrough id.
  const walkthroughId = requiredIdentityString(
    payload,
    isWalkthrough ? "id" : "walkthrough_id",
  );
  if (!hasOwnKey(payload, "base_updated_at")) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Update outbox payload is missing base_updated_at.",
    );
  }
  const baseUpdatedAt = payload.base_updated_at;
  if (baseUpdatedAt !== null && typeof baseUpdatedAt !== "string") {
    throw createOutboxReplayError(
      "malformed_payload",
      "Update outbox payload has an invalid base_updated_at.",
    );
  }
  return { walkthroughId, baseUpdatedAt };
}

function mutablePatchForEntity(
  entity: string,
  payload: Record<string, unknown>,
) {
  const fields =
    entity === "walkthrough"
      ? WALKTHROUGH_MUTABLE_FIELDS
      : NODE_ENTITIES.has(entity)
        ? NODE_MUTABLE_FIELDS
        : NOTE_ENTITIES.has(entity)
          ? NOTE_MUTABLE_FIELDS
          : [];
  const patch = pickPresent(payload, fields);
  validateMutablePatch(entity, patch);
  if (Object.keys(patch).length === 0) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Update outbox payload has no mutable fields.",
    );
  }
  return patch;
}

function validateMutablePatch(
  entity: string,
  patch: Record<string, unknown>,
) {
  if (entity === "walkthrough") {
    if (
      typeof patch.name !== "string" ||
      checkWalkthroughName(patch.name) !== patch.name
    ) {
      invalidPatch("name");
    }
    return;
  }
  if (NODE_ENTITIES.has(entity)) {
    if ("title" in patch && typeof patch.title !== "string") invalidPatch("title");
    if (
      "page_index" in patch &&
      (!Number.isInteger(patch.page_index) || Number(patch.page_index) < 0)
    ) {
      invalidPatch("page_index");
    }
    for (const field of ["x_pct", "y_pct"] as const) {
      if (
        field in patch &&
        (typeof patch[field] !== "number" ||
          !Number.isFinite(patch[field]) ||
          patch[field] < 0 ||
          patch[field] > 1)
      ) {
        invalidPatch(field);
      }
    }
    if (
      "node_type_id" in patch &&
      patch.node_type_id !== null &&
      typeof patch.node_type_id !== "string"
    ) {
      invalidPatch("node_type_id");
    }
    if (
      "location" in patch &&
      patch.location !== null &&
      (typeof patch.location !== "string" ||
        patch.location.length > NODE_LOCATION_MAX)
    ) {
      invalidPatch("location");
    }
    return;
  }

  if ("text" in patch && patch.text !== null && typeof patch.text !== "string") {
    invalidPatch("text");
  }
  if (
    "input_kind" in patch &&
    patch.input_kind !== "typed" &&
    patch.input_kind !== "freehand"
  ) {
    invalidPatch("input_kind");
  }
  for (const field of ["drawing_path"] as const) {
    if (
      field in patch &&
      patch[field] !== null &&
      typeof patch[field] !== "string"
    ) {
      invalidPatch(field);
    }
  }
}

function scopedDeletePlan(plan: OutboxDeleteReplayPlan): OutboxDeleteReplayPlan {
  if (!NODE_ENTITIES.has(plan.entity) && !NOTE_ENTITIES.has(plan.entity)) {
    return plan;
  }
  const identity = scopedMutationIdentity(plan.entity, plan.payload);
  const deletedAt = plan.payload.deleted_at;
  if (typeof deletedAt !== "string" || Number.isNaN(Date.parse(deletedAt))) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Delete outbox payload has an invalid deleted_at.",
    );
  }
  return { ...plan, identity, deletedAt };
}

function requiredIdentityString(
  payload: Record<string, unknown>,
  field: "owner_id" | "walkthrough_id" | "id",
) {
  const value = payload[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw createOutboxReplayError(
      "malformed_payload",
      `Outbox payload is missing ${field}.`,
    );
  }
  return value;
}

function pickPresent(
  payload: Record<string, unknown>,
  fields: readonly string[],
) {
  const picked: Record<string, unknown> = {};
  for (const field of fields) {
    if (hasOwnKey(payload, field)) picked[field] = payload[field];
  }
  return picked;
}

function invalidPatch(field: string): never {
  throw createOutboxReplayError(
    "malformed_payload",
    `Update outbox payload has an invalid ${field}.`,
  );
}

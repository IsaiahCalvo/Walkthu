import * as SQLite from "expo-sqlite";
import type {
  OutboxFailureCode,
  OutboxFailurePlan,
  OutboxRecoveryState,
} from "@walkthrough/shared";
import { createLocalId } from "@/lib/ids";
import type {
  LocalOutboxAction,
  MobileOutboxEntity,
  MobileQueuedOutboxAction,
} from "@/storage/outboxOperations";
import { MOBILE_OUTBOX_VERSION } from "@/storage/outboxOperations";

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export type LocalWalkthrough = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  owner_id: string;
  updated_at: string;
};

export type LocalNode = {
  id: string;
  walkthrough_id: string;
  floor_id: string | null;
  title: string;
  x: number;
  y: number;
  recording_ms: number;
  synced: number;
};

export type LocalNote = {
  id: string;
  walkthrough_id: string;
  node_id: string | null;
  text: string;
  synced: number;
};

export type LocalAudioRecording = {
  id: string;
  owner_id: string;
  walkthrough_id: string;
  local_path: string;
  storage_path: string;
  duration_ms: number;
  file_size_bytes: number;
  content_type: string;
  started_at: string;
  ended_at: string;
  upload_state: OutboxRecoveryState | "attached";
  upload_attempts: number;
  last_error_code: OutboxFailureCode | null;
  last_error_message: string | null;
  attached_at: string | null;
};

export type LocalOutboxOperation = {
  id: string;
  entity: string;
  entity_id: string;
  operation: LocalOutboxAction;
  version: number;
  payload: string;
  attempts: number;
  state: OutboxRecoveryState;
  next_attempt_at: string | null;
  last_error: string | null;
  last_error_code: OutboxFailureCode | null;
  last_error_message: string | null;
};

type LocalTableInfoRow = {
  name: string;
};

type TransactionCapableDatabase = SQLite.SQLiteDatabase & {
  withTransactionAsync?: (task: () => Promise<void>) => Promise<void>;
};

export async function database() {
  dbPromise ??= SQLite.openDatabaseAsync("walkthrough.db");
  return dbPromise;
}

export async function initializeLocalDatabase() {
  const db = await database();
  await db.execAsync(`
    pragma journal_mode = WAL;

    create table if not exists walkthroughs (
      id text primary key,
      name text not null,
      address text,
      status text not null,
      owner_id text not null,
      updated_at text not null
    );

    create table if not exists nodes (
      id text primary key,
      walkthrough_id text not null,
      floor_id text,
      title text not null,
      x real not null,
      y real not null,
      recording_ms integer not null,
      synced integer not null default 0
    );

    create table if not exists notes (
      id text primary key,
      walkthrough_id text not null,
      node_id text,
      text text not null,
      synced integer not null default 0
    );

    create table if not exists media_assets (
      id text primary key,
      walkthrough_id text not null,
      node_id text,
      kind text not null,
      local_path text not null,
      captured_at_ms integer not null,
      synced integer not null default 0
    );

    create table if not exists audio_recordings (
      id text primary key,
      owner_id text not null,
      walkthrough_id text not null,
      local_path text not null,
      storage_path text not null,
      duration_ms integer not null check (duration_ms >= 0),
      file_size_bytes integer not null check (file_size_bytes > 0),
      content_type text not null,
      started_at text not null,
      ended_at text not null,
      upload_state text not null default 'pending'
        check (upload_state in ('pending', 'retrying', 'dead_letter', 'attached')),
      upload_attempts integer not null default 0 check (upload_attempts >= 0),
      last_error_code text,
      last_error_message text,
      attached_at text
    );

    create table if not exists outbox (
      id text primary key,
      entity text not null,
      entity_id text not null,
      operation text not null,
      version integer not null default 1,
      payload text not null,
      attempts integer not null default 0,
      state text not null default 'pending',
      next_attempt_at text,
      last_error text,
      last_error_code text,
      last_error_message text
    );
  `);
  await ensureOutboxVersionColumn(db);
  await ensureOutboxRecoveryColumns(db);
  await db.execAsync(`
    create index if not exists walkthroughs_updated_at_idx
      on walkthroughs (updated_at desc);
    create index if not exists walkthroughs_status_updated_at_idx
      on walkthroughs (status, updated_at desc);
    create index if not exists nodes_walkthrough_id_idx
      on nodes (walkthrough_id);
    create index if not exists notes_walkthrough_id_idx
      on notes (walkthrough_id);
    create index if not exists media_assets_walkthrough_node_idx
      on media_assets (walkthrough_id, node_id);
    create index if not exists audio_recordings_walkthrough_idx
      on audio_recordings (walkthrough_id, started_at desc);
    create index if not exists audio_recordings_upload_state_idx
      on audio_recordings (upload_state, started_at);
    create index if not exists outbox_replay_state_idx
      on outbox (state, next_attempt_at);
  `);
}

async function ensureOutboxVersionColumn(db: SQLite.SQLiteDatabase) {
  const columns = await db.getAllAsync<LocalTableInfoRow>(
    "pragma table_info(outbox)",
  );
  if (!columns.some((column) => column.name === "version")) {
    await db.execAsync(
      "alter table outbox add column version integer not null default 1",
    );
  }
}

async function ensureOutboxRecoveryColumns(db: SQLite.SQLiteDatabase) {
  const columns = await db.getAllAsync<LocalTableInfoRow>(
    "pragma table_info(outbox)",
  );
  const columnNames = new Set(columns.map((column) => column.name));

  if (!columnNames.has("state")) {
    await db.execAsync(
      "alter table outbox add column state text not null default 'pending'",
    );
  }
  if (!columnNames.has("next_attempt_at")) {
    await db.execAsync("alter table outbox add column next_attempt_at text");
  }
  if (!columnNames.has("last_error_code")) {
    await db.execAsync("alter table outbox add column last_error_code text");
  }
  if (!columnNames.has("last_error_message")) {
    await db.execAsync("alter table outbox add column last_error_message text");
  }

  await db.runAsync(
    "update outbox set state = 'pending' where state is null or state = ''",
  );
}

export async function upsertCachedWalkthroughs(
  walkthroughs: LocalWalkthrough[],
) {
  if (walkthroughs.length === 0) return;
  const db = await database();
  await runInLocalTransaction(db, async () => {
    for (const walkthrough of walkthroughs) {
      await db.runAsync(
        `insert into walkthroughs (id, name, address, status, owner_id, updated_at)
         values (?, ?, ?, ?, ?, ?)
         on conflict(id) do update set
          name = excluded.name,
          address = excluded.address,
          status = excluded.status,
          owner_id = excluded.owner_id,
          updated_at = excluded.updated_at`,
        [
          walkthrough.id,
          walkthrough.name,
          walkthrough.address,
          walkthrough.status,
          walkthrough.owner_id,
          walkthrough.updated_at,
        ],
      );
    }
  });
}

export async function listCachedWalkthroughs() {
  const db = await database();
  return db.getAllAsync<LocalWalkthrough>(
    "select * from walkthroughs order by updated_at desc",
  );
}

export async function listNodes(walkthroughId: string) {
  const db = await database();
  return db.getAllAsync<LocalNode>(
    "select * from nodes where walkthrough_id = ? order by rowid desc",
    [walkthroughId],
  );
}

export async function listNotes(walkthroughId: string) {
  const db = await database();
  return db.getAllAsync<LocalNote>(
    "select * from notes where walkthrough_id = ? order by rowid desc",
    [walkthroughId],
  );
}

export async function createNode(input: {
  walkthroughId: string;
  ownerId: string;
  floorId?: string | null;
  title: string;
  x: number;
  y: number;
  recordingMs: number;
}) {
  const db = await database();
  const id = createLocalId("node");
  const payload = {
    id,
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    floor_id: input.floorId ?? null,
    client_id: id,
    title: input.title,
    x: input.x,
    y: input.y,
  };

  await db.runAsync(
    `insert into nodes (id, walkthrough_id, floor_id, title, x, y, recording_ms, synced)
     values (?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      input.walkthroughId,
      input.floorId ?? null,
      input.title,
      input.x,
      input.y,
      input.recordingMs,
    ],
  );
  await enqueueOperation("nodes", id, "insert", payload);
  return id;
}

export async function createNote(input: {
  walkthroughId: string;
  ownerId: string;
  nodeId?: string | null;
  text: string;
}) {
  const db = await database();
  const id = createLocalId("note");
  const payload = {
    id,
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    node_id: input.nodeId ?? null,
    client_id: id,
    input_kind: "typed",
    text: input.text,
  };

  await db.runAsync(
    `insert into notes (id, walkthrough_id, node_id, text, synced)
     values (?, ?, ?, ?, 0)`,
    [id, input.walkthroughId, input.nodeId ?? null, input.text],
  );
  await enqueueOperation("noteBlock", id, "insert", payload);
  return id;
}

export async function createMediaAsset(input: {
  walkthroughId: string;
  ownerId: string;
  nodeId?: string | null;
  kind: "photo" | "video";
  localPath: string;
  capturedAtMs: number;
}) {
  const db = await database();
  const id = createLocalId(input.kind);
  const contentType = mediaContentTypeForLocalPath(input.kind, input.localPath);
  const storagePath = deterministicMediaStoragePath({
    ownerId: input.ownerId,
    walkthroughId: input.walkthroughId,
    mediaAssetId: id,
    kind: input.kind,
    localPath: input.localPath,
  });
  const payload = {
    id,
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    node_id: input.nodeId ?? null,
    client_id: id,
    kind: input.kind,
    localPath: input.localPath,
    local_path: input.localPath,
    storagePath,
    storage_path: storagePath,
    bucketName: "walkthrough-assets",
    contentType,
    captured_at_ms: input.capturedAtMs,
    uploadCompletedAt: null,
  };

  await db.runAsync(
    `insert into media_assets (id, walkthrough_id, node_id, kind, local_path, captured_at_ms, synced)
     values (?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      input.walkthroughId,
      input.nodeId ?? null,
      input.kind,
      input.localPath,
      input.capturedAtMs,
    ],
  );
  await enqueueOperation("mediaAsset", id, "upload", payload);
  return id;
}

export async function createAudioRecording(input: {
  id: string;
  ownerId: string;
  walkthroughId: string;
  localPath: string;
  storagePath: string;
  durationMs: number;
  fileSizeBytes: number;
  contentType: string;
  startedAt: string;
  endedAt: string;
}) {
  const db = await database();
  const payload = {
    id: input.id,
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    client_id: input.id,
    version: 1,
    localPath: input.localPath,
    storagePath: input.storagePath,
    bucketName: "walkthrough-assets",
    contentType: input.contentType,
    duration_ms: input.durationMs,
    fileSizeBytes: input.fileSizeBytes,
    file_size_bytes: input.fileSizeBytes,
    started_at: input.startedAt,
    ended_at: input.endedAt,
    uploadCompletedAt: null,
  };

  await runInLocalTransaction(db, async () => {
    await db.runAsync(
      `insert into audio_recordings (
        id,
        owner_id,
        walkthrough_id,
        local_path,
        storage_path,
        duration_ms,
        file_size_bytes,
        content_type,
        started_at,
        ended_at
      )
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      on conflict(id) do nothing`,
      [
        input.id,
        input.ownerId,
        input.walkthroughId,
        input.localPath,
        input.storagePath,
        input.durationMs,
        input.fileSizeBytes,
        input.contentType,
        input.startedAt,
        input.endedAt,
      ],
    );
    await db.runAsync(
      `insert or ignore into outbox (
        id,
        entity,
        entity_id,
        operation,
        version,
        payload,
        attempts,
        state,
        next_attempt_at,
        last_error,
        last_error_code,
        last_error_message
      )
      values (?, ?, ?, ?, ?, ?, 0, 'pending', null, null, null, null)`,
      [
        `audio-upload:${input.id}`,
        "audioRecording",
        input.id,
        "upload",
        MOBILE_OUTBOX_VERSION,
        JSON.stringify(payload),
      ],
    );
  });

  return input.id;
}

export async function enqueueOperation<Entity extends MobileOutboxEntity>(
  entity: Entity,
  entityId: string,
  operation: MobileQueuedOutboxAction<Entity>,
  payload: unknown,
) {
  const db = await database();
  const id = createLocalId("op");
  await db.runAsync(
    `insert into outbox (
      id,
      entity,
      entity_id,
      operation,
      version,
      payload,
      attempts,
      state,
      next_attempt_at,
      last_error,
      last_error_code,
      last_error_message
    )
    values (?, ?, ?, ?, ?, ?, 0, 'pending', null, null, null, null)`,
    [
      id,
      entity,
      entityId,
      operation,
      MOBILE_OUTBOX_VERSION,
      JSON.stringify(payload),
    ],
  );
}

export async function listOutboxOperations(options: { limit?: number } = {}) {
  const db = await database();
  return db.getAllAsync<LocalOutboxOperation>(
    `select * from outbox
     where state in ('pending', 'retrying')
     order by rowid asc
     limit ?`,
    [options.limit ?? 25],
  );
}

export async function listTerminalOutboxOperations(
  options: { limit?: number } = {},
) {
  const db = await database();
  return db.getAllAsync<LocalOutboxOperation>(
    `select * from outbox
     where state = 'dead_letter'
     order by rowid asc
     limit ?`,
    [options.limit ?? 25],
  );
}

export async function markOutboxSynced(
  id: string,
  target?: {
    entity: string;
    entityId: string;
    attachedAt?: string;
  },
) {
  const db = await database();
  if (target?.entity !== "audioRecording") {
    await db.runAsync("delete from outbox where id = ?", [id]);
    return;
  }

  await runInLocalTransaction(db, async () => {
    await db.runAsync(
      `update audio_recordings
       set upload_state = 'attached',
           attached_at = ?,
           last_error_code = null,
           last_error_message = null
       where id = ?`,
      [target.attachedAt ?? new Date().toISOString(), target.entityId],
    );
    await db.runAsync("delete from outbox where id = ?", [id]);
  });
}

export async function updateOutboxPayload(id: string, payload: unknown) {
  const db = await database();
  await db.runAsync("update outbox set payload = ? where id = ?", [
    JSON.stringify(payload),
    id,
  ]);
}

export async function markOutboxFailed(
  id: string,
  failure: OutboxFailurePlan,
  target?: { entity: string; entityId: string },
) {
  const db = await database();
  const persistOutboxFailure = () =>
    db.runAsync(
      `update outbox
       set attempts = ?,
           state = ?,
           next_attempt_at = ?,
           last_error = ?,
           last_error_code = ?,
           last_error_message = ?
       where id = ?`,
      [
        failure.attempts,
        failure.state,
        failure.nextAttemptAt,
        failure.message,
        failure.code,
        failure.message,
        id,
      ],
    );

  if (target?.entity !== "audioRecording") {
    await persistOutboxFailure();
    return;
  }

  await runInLocalTransaction(db, async () => {
    await persistOutboxFailure();
    await db.runAsync(
      `update audio_recordings
       set upload_state = ?,
           upload_attempts = ?,
           last_error_code = ?,
           last_error_message = ?
       where id = ?`,
      [
        failure.state,
        failure.attempts,
        failure.code,
        failure.message,
        target.entityId,
      ],
    );
  });
}

export async function resetOutboxOperationForRetry(
  id: string,
  options: { resetAttempts?: boolean } = {},
) {
  const db = await database();
  const resetAttempts = options.resetAttempts ?? true;
  await db.runAsync(
    `update outbox
     set state = 'pending',
         next_attempt_at = null,
         attempts = case when ? then 0 else attempts end,
         last_error = null,
         last_error_code = null,
         last_error_message = null
     where id = ?`,
    [resetAttempts ? 1 : 0, id],
  );
}

function deterministicMediaStoragePath(input: {
  ownerId: string;
  walkthroughId: string;
  mediaAssetId: string;
  kind: "photo" | "video";
  localPath: string;
}) {
  const extension = mediaExtensionForLocalPath(input.kind, input.localPath);
  return `${input.ownerId}/walkthroughs/${input.walkthroughId}/media/${input.mediaAssetId}.${extension}`;
}

function mediaContentTypeForLocalPath(kind: "photo" | "video", localPath: string) {
  const extension = mediaExtensionForLocalPath(kind, localPath);
  switch (extension) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "mov":
      return "video/quicktime";
    case "webm":
      return "video/webm";
    case "mp4":
      return "video/mp4";
    default:
      return kind === "photo" ? "image/jpeg" : "video/mp4";
  }
}

function mediaExtensionForLocalPath(kind: "photo" | "video", localPath: string) {
  const sanitized = localPath.split("?")[0]?.split("#")[0] ?? "";
  const match = /\.([a-zA-Z0-9]+)$/.exec(sanitized);
  if (!match) return kind === "photo" ? "jpg" : "mp4";
  const extension = match[1]?.toLowerCase() ?? "";
  if (kind === "photo" && ["jpg", "jpeg", "png", "webp"].includes(extension)) {
    return extension;
  }
  if (kind === "video" && ["mp4", "mov", "webm"].includes(extension)) {
    return extension;
  }
  return kind === "photo" ? "jpg" : "mp4";
}

async function runInLocalTransaction(
  db: SQLite.SQLiteDatabase,
  task: () => Promise<void>,
) {
  const transaction = (db as TransactionCapableDatabase).withTransactionAsync;
  if (typeof transaction === "function") {
    await transaction.call(db, task);
    return;
  }
  await task();
}

import { MAX_NOTE_LENGTH } from "@/lib/noteText";
import type { PlanMark } from "@/features/capture/marks";
import { sameStroke, updatedPlanMark } from "@/features/capture/markSelection";
import { UNFINISHED_TAKE_MARK } from "@/features/capture/unfinishedTakes";
import * as SQLite from "expo-sqlite";
import type {
  OutboxFailureCode,
  OutboxFailurePlan,
  OutboxRecoveryState,
} from "@walkthrough/shared";
import { NODE_LOCATION_MAX } from "@walkthrough/shared";
import { createLocalId, createUuid } from "@/lib/ids";
import { OutboxReplayInFlightError, withOutboxTakeBack } from "@/sync/outboxReplayLock";
import { checkWalkthroughName, walkthroughNameProblem } from "@/storage/walkthroughName";
import type {
  LocalOutboxAction,
  MobileRevisionEntity,
  MobileOutboxEntity,
  MobileQueuedOutboxAction,
} from "@/storage/outboxOperations";
import {
  MOBILE_OUTBOX_VERSION,
  MOBILE_REVISION_ENTITY_REGISTRY,
} from "@/storage/outboxOperations";

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let initializationPromise: Promise<void> | null = null;

export type LocalWalkthrough = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  owner_id: string;
  updated_at: string;
  default_floor_id: string | null;
  archived_at?: string | null;
};

export type LocalNode = {
  id: string;
  walkthrough_id: string;
  floor_id: string | null;
  title: string;
  x: number;
  y: number;
  page_index: number;
  recording_ms: number;
  synced: number;
  base_updated_at: string | null;
  deleted_at: string | null;
  node_type_id: string | null;
  /** Room or area the node is in (KAL-587). */
  location: string | null;
  /**
   * Building, Wing and Floor, set per page on the web and copied onto the node
   * by the server (KAL-587). The phone only shows them; it never writes them.
   */
  building?: string | null;
  wing?: string | null;
  floor_label?: string | null;
};

/** A Category the signed-in user can put on a node, cached for offline use. */
export type LocalNodeType = {
  id: string;
  walkthrough_id: string | null;
  template_id: string | null;
  name: string;
  color: string | null;
  sort_order: number;
  /**
   * The rest of the Node look (KAL-945), as the web stores it, so the plan
   * and the Category chips can draw the same pin as the web. Older cached
   * rows have none of these until the next refresh.
   */
  fill_color?: string | null;
  text_color?: string | null;
  glyph?: string | null;
  icon_storage_path?: string | null;
  icon_mode?: "inset" | "fullbleed" | null;
  icon_offset_x?: number | null;
  icon_offset_y?: number | null;
  icon_scale?: number | null;
};

/** The look columns kept beside a cached Category, in the order they are stored. */
export const NODE_TYPE_LOOK_COLUMNS = [
  "fill_color",
  "text_color",
  "glyph",
  "icon_storage_path",
  "icon_mode",
  "icon_offset_x",
  "icon_offset_y",
  "icon_scale",
] as const;

/** One node row as the server returns it, for merging into the phone copy. */
export type RemoteNodeRow = {
  id: string;
  walkthrough_id: string;
  floor_id: string | null;
  title: string;
  x_pct: number;
  y_pct: number;
  page_index: number;
  node_type_id: string | null;
  location?: string | null;
  building?: string | null;
  wing?: string | null;
  floor_label?: string | null;
  updated_at: string;
  deleted_at: string | null;
};

export type LocalNote = {
  id: string;
  walkthrough_id: string;
  node_id: string | null;
  text: string;
  synced: number;
  base_updated_at: string | null;
  deleted_at: string | null;
};

/** One typed note as the server returns it, for merging into the phone copy. */
export type RemoteNoteRow = {
  id: string;
  walkthrough_id: string;
  node_id: string | null;
  text: string | null;
  updated_at: string;
  deleted_at: string | null;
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

export type LocalAudioCaptureIntent = {
  id: string;
  owner_id: string;
  walkthrough_id: string;
  source_path: string;
  local_path: string;
  storage_path: string;
  duration_ms: number;
  started_at: string;
  ended_at: string;
  recovery_attempts: number;
  last_error_message: string | null;
  created_at: string;
};

export type LocalAudioRange = {
  id: string;
  owner_id: string;
  walkthrough_id: string;
  recording_id: string;
  node_id: string | null;
  media_asset_id: string | null;
  start_ms: number;
  end_ms: number;
  duration_ms: number;
  queued: number;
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

export type AudioRecordingOutboxTarget = {
  entity: Extract<MobileOutboxEntity, "audioRecording">;
  entityId: string;
  attachedAt?: string;
};

export type EntityRevisionOutboxTarget = {
  entity: MobileRevisionEntity;
  entityId: string;
  updatedAt: string;
  previousBaseUpdatedAt: string | null;
  deletedAt: string | null;
};

export type OutboxSyncTarget =
  | AudioRecordingOutboxTarget
  | EntityRevisionOutboxTarget;

type LocalTableInfoRow = {
  name: string;
};

type LegacyLocalIdRow = {
  id: string;
};

type LegacyNodeInsertRepairRow = {
  outbox_id: string;
  entity_id: string;
  owner_id: string;
  walkthrough_id: string;
  floor_id: string | null;
  title: string;
  page_index: number;
  x: number;
  y: number;
};

type TransactionCapableDatabase = SQLite.SQLiteDatabase & {
  withTransactionAsync?: (task: () => Promise<void>) => Promise<void>;
  withExclusiveTransactionAsync?: (
    task: (transaction: SQLite.SQLiteDatabase) => Promise<void>,
  ) => Promise<void>;
};

export async function database() {
  dbPromise ??= SQLite.openDatabaseAsync("walkthrough.db");
  return dbPromise;
}

export function initializeLocalDatabase() {
  if (initializationPromise) return initializationPromise;

  initializationPromise = initializeLocalDatabaseOnce().catch((error) => {
    initializationPromise = null;
    throw error;
  });
  return initializationPromise;
}

async function initializeLocalDatabaseOnce() {
  const db = await database();
  await db.execAsync(`
    pragma journal_mode = WAL;

    create table if not exists walkthroughs (
      id text primary key,
      name text not null,
      address text,
      status text not null,
      owner_id text not null,
      updated_at text not null,
      default_floor_id text,
      archived_at text
    );

    create table if not exists plan_marks (
      user_id text not null,
      id text not null,
      walkthrough_id text not null,
      body text not null,
      primary key (user_id, id)
    );
    create table if not exists walkthrough_cache_access (
      user_id text not null,
      walkthrough_id text not null,
      primary key (user_id, walkthrough_id)
    );

    create table if not exists nodes (
      id text primary key,
      walkthrough_id text not null,
      floor_id text,
      title text not null,
      x real not null,
      y real not null,
      page_index integer not null default 0,
      recording_ms integer not null,
      synced integer not null default 0,
      base_updated_at text,
      deleted_at text,
      node_type_id text,
      location text,
      building text,
      wing text,
      floor_label text
    );

    create table if not exists node_type_cache (
      user_id text not null,
      id text not null,
      walkthrough_id text,
      template_id text,
      name text not null,
      color text,
      sort_order integer not null default 0,
      primary key (user_id, id)
    );

    create table if not exists notes (
      id text primary key,
      walkthrough_id text not null,
      node_id text,
      text text not null,
      synced integer not null default 0,
      base_updated_at text,
      deleted_at text
    );

    create table if not exists media_assets (
      id text primary key,
      walkthrough_id text not null,
      node_id text,
      kind text not null,
      local_path text not null,
      captured_at_ms integer not null,
      synced integer not null default 0,
      deleted_at text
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

    create table if not exists audio_capture_intents (
      id text primary key,
      owner_id text not null,
      walkthrough_id text not null,
      source_path text not null,
      local_path text not null,
      storage_path text not null,
      duration_ms integer not null check (duration_ms >= 0),
      started_at text not null,
      ended_at text not null,
      recovery_attempts integer not null default 0 check (recovery_attempts >= 0),
      last_error_message text,
      created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    create table if not exists audio_ranges (
      id text primary key,
      owner_id text not null,
      walkthrough_id text not null,
      recording_id text not null,
      node_id text,
      media_asset_id text,
      start_ms integer not null check (start_ms >= 0),
      end_ms integer not null check (end_ms >= start_ms),
      duration_ms integer not null check (duration_ms >= 0),
      queued integer not null default 0
    );

    create table if not exists outbox (
      id text primary key,
      owner_id text not null,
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
  await ensureWalkthroughColumns(db);
  await ensureOfflineMutationColumns(db);
  await ensureOutboxOwnerColumn(db);
  await ensureOutboxVersionColumn(db);
  await ensureOutboxRecoveryColumns(db);
  await migrateLegacyOfflineIds(db);
  await repairLegacyNodeInsertPayloads(db);
  await deadLetterUnownedOutboxRows(db);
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
    create index if not exists audio_capture_intents_created_idx
      on audio_capture_intents (created_at);
    create index if not exists audio_ranges_recording_idx
      on audio_ranges (recording_id, owner_id);
    create index if not exists outbox_replay_owner_state_idx
      on outbox (owner_id, state, next_attempt_at);
  `);
}

async function ensureOfflineMutationColumns(db: SQLite.SQLiteDatabase) {
  await ensureColumns(db, "nodes", [
    ["page_index", "integer not null default 0"],
    ["base_updated_at", "text"],
    ["deleted_at", "text"],
    ["node_type_id", "text"],
    ["location", "text"],
    ["building", "text"],
    ["wing", "text"],
    ["floor_label", "text"],
  ]);
  await ensureColumns(db, "notes", [
    ["base_updated_at", "text"],
    ["deleted_at", "text"],
  ]);
  await ensureColumns(db, "media_assets", [["deleted_at", "text"]]);
  await ensureColumns(db, "node_type_cache", NODE_TYPE_LOOK_COLUMNS.map((name) => [
    name,
    name.startsWith("icon_offset") || name === "icon_scale" ? "real" : "text",
  ] as const));
}

async function ensureColumns(
  db: SQLite.SQLiteDatabase,
  table: "nodes" | "notes" | "media_assets" | "node_type_cache",
  columns: ReadonlyArray<readonly [name: string, sqlType: string]>,
) {
  const existing = await db.getAllAsync<LocalTableInfoRow>(
    `pragma table_info(${table})`,
  );
  const names = new Set(existing.map((column) => column.name));
  for (const [name, sqlType] of columns) {
    if (!names.has(name)) {
      await db.execAsync(`alter table ${table} add column ${name} ${sqlType}`);
    }
  }
}

async function ensureWalkthroughColumns(db: SQLite.SQLiteDatabase) {
  const columns = await db.getAllAsync<LocalTableInfoRow>(
    "pragma table_info(walkthroughs)",
  );
  if (!columns.some((column) => column.name === "default_floor_id")) {
    await db.execAsync("alter table walkthroughs add column default_floor_id text");
  }
  if (!columns.some((column) => column.name === "archived_at")) {
    await db.execAsync("alter table walkthroughs add column archived_at text");
  }
}

async function ensureOutboxOwnerColumn(db: SQLite.SQLiteDatabase) {
  const columns = await db.getAllAsync<LocalTableInfoRow>(
    "pragma table_info(outbox)",
  );
  if (!columns.some((column) => column.name === "owner_id")) {
    await db.execAsync("alter table outbox add column owner_id text");
  }
  await db.runAsync(
    `update outbox
     set owner_id = json_extract(payload, '$.owner_id')
     where owner_id is null and json_valid(payload)`,
  );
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

async function deadLetterUnownedOutboxRows(db: SQLite.SQLiteDatabase) {
  const message = "Legacy outbox row has no recoverable account identity.";
  await db.runAsync(
    `update outbox
     set state = 'dead_letter',
         next_attempt_at = null,
         last_error = ?,
         last_error_code = ?,
         last_error_message = ?
     where owner_id is null or owner_id = ''`,
    [message, "malformed_payload", message],
  );
}

async function migrateLegacyOfflineIds(db: SQLite.SQLiteDatabase) {
  const nodeRows = (
    await db.getAllAsync<LegacyLocalIdRow>(
      "select id from nodes where synced = 0 and id like 'node_%'",
    )
  ).filter(
    (row) => typeof row.id === "string" && row.id.startsWith("node_"),
  );
  const noteRows = (
    await db.getAllAsync<LegacyLocalIdRow>(
      "select id from notes where synced = 0 and id like 'note_%'",
    )
  ).filter(
    (row) => typeof row.id === "string" && row.id.startsWith("note_"),
  );
  const mediaRows = (
    await db.getAllAsync<LegacyLocalIdRow>(
      `select id from media_assets
       where synced = 0 and (id like 'photo_%' or id like 'video_%')`,
    )
  ).filter(
    (row) =>
      typeof row.id === "string" &&
      (row.id.startsWith("photo_") || row.id.startsWith("video_")),
  );
  if (nodeRows.length + noteRows.length + mediaRows.length === 0) return;

  await runInLocalTransaction(db, async (transaction) => {
    for (const row of nodeRows) {
      const nextId = createUuid();
      await transaction.runAsync("update nodes set id = ? where id = ?", [
        nextId,
        row.id,
      ]);
      await transaction.runAsync(
        "update notes set node_id = ? where node_id = ?",
        [nextId, row.id],
      );
      await transaction.runAsync(
        "update media_assets set node_id = ? where node_id = ?",
        [nextId, row.id],
      );
      await resetRemappedOutboxEntityId(transaction, {
        aliases: MOBILE_REVISION_ENTITY_REGISTRY.nodes.outboxAliases,
        previousId: row.id,
        nextId,
      });
      await transaction.runAsync(
        `update outbox
         set payload = json_set(payload, '$.node_id', ?)
         where json_valid(payload)
           and json_extract(payload, '$.node_id') = ?`,
        [nextId, row.id],
      );
    }

    for (const row of noteRows) {
      const nextId = createUuid();
      await transaction.runAsync("update notes set id = ? where id = ?", [
        nextId,
        row.id,
      ]);
      await resetRemappedOutboxEntityId(transaction, {
        aliases: MOBILE_REVISION_ENTITY_REGISTRY.noteBlock.outboxAliases,
        previousId: row.id,
        nextId,
      });
    }

    for (const row of mediaRows) {
      const nextId = createUuid();
      await transaction.runAsync("update media_assets set id = ? where id = ?", [
        nextId,
        row.id,
      ]);
      await resetRemappedOutboxEntityId(transaction, {
        aliases: ["mediaAsset"],
        previousId: row.id,
        nextId,
      });
    }
  });
}

async function resetRemappedOutboxEntityId(
  db: SQLite.SQLiteDatabase,
  input: { aliases: readonly string[]; previousId: string; nextId: string },
) {
  const placeholders = input.aliases.map(() => "?").join(", ");
  await db.runAsync(
    `update outbox
     set entity_id = ?,
         payload = case
           when json_valid(payload)
             then json_set(payload, '$.id', ?, '$.client_id', ?)
           else payload
         end,
         version = ?,
         attempts = 0,
         state = 'pending',
         next_attempt_at = null,
         last_error = null,
         last_error_code = null,
         last_error_message = null
     where entity_id = ? and entity in (${placeholders})`,
    [
      input.nextId,
      input.nextId,
      input.nextId,
      MOBILE_OUTBOX_VERSION,
      input.previousId,
      ...input.aliases,
    ],
  );
}

async function repairLegacyNodeInsertPayloads(db: SQLite.SQLiteDatabase) {
  const candidates = await db.getAllAsync<LegacyNodeInsertRepairRow>(
    `select
       legacy.id as outbox_id,
       legacy.entity_id,
       legacy.owner_id,
       node.walkthrough_id,
       coalesce(node.floor_id, walkthrough.default_floor_id) as floor_id,
       node.title,
       node.page_index,
       node.x,
       node.y
     from outbox legacy
     join nodes node on node.id = legacy.entity_id
     join walkthroughs walkthrough on walkthrough.id = node.walkthrough_id
     where legacy.entity = 'nodes'
       and legacy.operation = 'insert'
       and legacy.state in ('pending', 'retrying', 'dead_letter')
       and json_valid(legacy.payload)
       and json_type(legacy.payload, '$.page_index') is null`,
  );
  const repairable = candidates.filter(
    (row) =>
      typeof row.outbox_id === "string" &&
      typeof row.entity_id === "string" &&
      typeof row.owner_id === "string" &&
      typeof row.walkthrough_id === "string" &&
      typeof row.floor_id === "string" &&
      row.floor_id.length > 0 &&
      typeof row.title === "string" &&
      Number.isInteger(row.page_index) &&
      typeof row.x === "number" &&
      typeof row.y === "number",
  );
  if (repairable.length === 0) return;

  await runInLocalTransaction(db, async (transaction) => {
    for (const row of repairable) {
      const payload = {
        id: row.entity_id,
        owner_id: row.owner_id,
        walkthrough_id: row.walkthrough_id,
        floor_id: row.floor_id,
        client_id: row.entity_id,
        title: row.title,
        page_index: row.page_index,
        x_pct: normalizeLegacyCoordinate(row.x),
        y_pct: normalizeLegacyCoordinate(row.y),
      };
      await transaction.runAsync(
        `update nodes
         set floor_id = ?, page_index = ?
         where id = ?`,
        [row.floor_id, row.page_index, row.entity_id],
      );
      await transaction.runAsync(
        `update outbox set payload = ?, attempts = 0, state = 'pending',
           next_attempt_at = null, last_error = null,
           last_error_code = null, last_error_message = null
         where id = ?`,
        [JSON.stringify(payload), row.outbox_id],
      );
    }
  });
}

function normalizeLegacyCoordinate(value: number) {
  const normalized = value > 1 ? value / 100 : value;
  return Math.min(1, Math.max(0, normalized));
}

async function deadLetterLegacyNodesWithoutFloor(
  db: SQLite.SQLiteDatabase,
  walkthroughs: LocalWalkthrough[],
) {
  const walkthroughIds = walkthroughs
    .filter((walkthrough) => walkthrough.default_floor_id === null)
    .map((walkthrough) => walkthrough.id);
  if (walkthroughIds.length === 0) return;
  const message =
    "Offline node cannot sync because its walkthrough has no active plan.";

  await runInLocalTransaction(db, async (transaction) => {
    for (const walkthroughId of walkthroughIds) {
      await transaction.runAsync(
        `update outbox
         set state = 'dead_letter',
             next_attempt_at = null,
             last_error = ?,
             last_error_code = ?,
             last_error_message = ?
         where entity = 'nodes'
           and operation = 'insert'
           and state in ('pending', 'retrying')
           and json_valid(payload)
           and json_type(payload, '$.page_index') is null
           and json_type(payload, '$.x') in ('integer', 'real')
           and json_type(payload, '$.y') in ('integer', 'real')
           and exists (
             select 1 from nodes node
             where node.id = outbox.entity_id
               and node.walkthrough_id = ?
           )`,
        [message, "payload_mismatch", message, walkthroughId],
      );
    }
  });
}

export async function upsertCachedWalkthroughs(
  walkthroughs: LocalWalkthrough[],
) {
  if (walkthroughs.length === 0) return;
  const db = await database();
  await runInLocalTransaction(db, async (transaction) => {
    for (const walkthrough of walkthroughs) {
      await transaction.runAsync(
        `insert into walkthroughs (id, name, address, status, owner_id, updated_at, default_floor_id, archived_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)
         on conflict(id) do update set
          -- A rename made on this device that has not synced yet keeps
          -- showing until it lands (or fails and needs attention).
          name = case when exists (
            select 1 from outbox pending
            where pending.entity = 'walkthrough'
              and pending.entity_id = walkthroughs.id
              and pending.operation = 'update'
              and pending.state in ('pending', 'retrying')
          ) then walkthroughs.name else excluded.name end,
          address = excluded.address,
          status = excluded.status,
          owner_id = excluded.owner_id,
          updated_at = excluded.updated_at,
          default_floor_id = excluded.default_floor_id,
          archived_at = excluded.archived_at`,
        [
          walkthrough.id,
          walkthrough.name,
          walkthrough.address,
          walkthrough.status,
          walkthrough.owner_id,
          walkthrough.updated_at,
          walkthrough.default_floor_id,
          walkthrough.archived_at ?? null,
        ],
      );
    }
  });
  await repairLegacyNodeInsertPayloads(db);
  await deadLetterLegacyNodesWithoutFloor(db, walkthroughs);
}

export async function replaceCachedWalkthroughAccess(
  userId: string,
  walkthroughIds: string[],
) {
  const db = await database();
  const uniqueIds = [...new Set(walkthroughIds)];
  await runInLocalTransaction(db, async (transaction) => {
    await transaction.runAsync(
      `delete from walkthrough_cache_access where user_id = ?
       and not exists (
         select 1 from outbox
         where owner_id = walkthrough_cache_access.user_id
           and entity = 'walkthrough' and operation = 'insert'
           and entity_id = walkthrough_cache_access.walkthrough_id
       )`,
      [userId],
    );
    for (const walkthroughId of uniqueIds) {
      await transaction.runAsync(
        `insert into walkthrough_cache_access (user_id, walkthrough_id)
         values (?, ?)
         on conflict(user_id, walkthrough_id) do nothing`,
        [userId, walkthroughId],
      );
    }
    const message =
      "Legacy node cannot sync because its walkthrough is no longer accessible.";
    await transaction.runAsync(
      `update outbox
       set state = 'dead_letter',
           next_attempt_at = null,
           last_error = ?,
           last_error_code = ?,
           last_error_message = ?
       where owner_id = ?
         and entity = 'nodes'
         and operation = 'insert'
         and state in ('pending', 'retrying')
         and json_valid(payload)
         and json_type(payload, '$.page_index') is null
         and json_type(payload, '$.x') in ('integer', 'real')
         and json_type(payload, '$.y') in ('integer', 'real')
         and exists (
           select 1 from nodes node
           where node.id = outbox.entity_id
             and not exists (
               select 1 from walkthrough_cache_access access
               where access.user_id = ?
                 and access.walkthrough_id = node.walkthrough_id
             )
         )`,
      [message, "payload_mismatch", message, userId, userId],
    );
  });
}

export async function createWalkthrough(input: { ownerId: string; name: string }) {
  const name = checkWalkthroughName(input.name);
  if (name === null) throw new Error(walkthroughNameProblem(input.name) ?? "Enter a name.");
  const walkthrough: LocalWalkthrough = {
    id: createUuid(),
    owner_id: input.ownerId,
    name,
    address: null,
    status: "draft",
    updated_at: new Date().toISOString(),
    default_floor_id: null,
  };
  const db = await database();
  await runInLocalTransaction(db, async (transaction) => {
    await transaction.runAsync(
      "insert into walkthroughs (id, owner_id, name, status, updated_at) values (?, ?, ?, ?, ?)",
      [walkthrough.id, walkthrough.owner_id, name, walkthrough.status, walkthrough.updated_at],
    );
    await transaction.runAsync(
      "insert into walkthrough_cache_access (user_id, walkthrough_id) values (?, ?)",
      [input.ownerId, walkthrough.id],
    );
    await enqueueOperationWithDatabase(transaction, "walkthrough", walkthrough.id, "insert", {
      id: walkthrough.id,
      owner_id: input.ownerId,
      name,
      client_id: walkthrough.id,
      status: walkthrough.status,
    }, input.ownerId);
  });
  return walkthrough;
}

/**
 * Rename a walkthrough on this phone. The new name shows at once and syncs
 * later. Combine names until replay starts. Once sent, the old row must
 * survive until acknowledgement, even if the phone restarts mid-request.
 */
export async function renameWalkthrough(input: {
  previousName?: string;
  id: string;
  ownerId: string;
  name: string;
}) {
  const name = checkWalkthroughName(input.name);
  if (name === null) throw new Error(walkthroughNameProblem(input.name) ?? "Name can't be saved.");
  const db = await database();
  await runInLocalTransaction(db, async (transaction) => {
    const local = await transaction.getFirstAsync<{ name: string; updated_at: string }>(
      `select name, updated_at from walkthroughs where id = ? and archived_at is null
       and exists (select 1 from walkthrough_cache_access a
                   where a.walkthrough_id = walkthroughs.id and a.user_id = ?)`,
      [input.id, input.ownerId],
    );
    if (!local) throw new Error("This document is no longer available.");
    if (input.previousName !== undefined && input.previousName !== local.name) {
      throw new Error("This document was renamed. Reopen it to check the latest name.");
    }
    await transaction.runAsync("update walkthroughs set name = ? where id = ?", [
      name,
      input.id,
    ]);
    const queued = await transaction.getFirstAsync<{ id: string; payload: string }>(
      `select id, payload from outbox
       where owner_id = ?
         and entity = 'walkthrough'
         and entity_id = ?
         and operation = 'update'
         and state = 'pending' and attempts = 0
         and json_valid(payload) and json_extract(payload, '$.replay_started') is null
       order by rowid desc
       limit 1`,
      [input.ownerId, input.id],
    );
    if (queued) {
      await transaction.runAsync(
        "update outbox set payload = json_set(payload, '$.name', ?) where id = ?",
        [name, queued.id],
      );
      return;
    }
    await enqueueOperationWithDatabase(
      transaction,
      "walkthrough",
      input.id,
      "update",
      // base_name is the web's name this rename replaces; the web may change
      // other things (page order, marks) without making this rename stale.
      { id: input.id, name, base_name: local.name, base_updated_at: local.updated_at },
      input.ownerId,
    );
  });
}

// Freeze and read the same value in a single SQLite statement. A save
// between listing the queue and sending it must be part of this request
// or get its own ID. Only the name field is sent to the web.
export async function beginWalkthroughRename(ownerId: string, id: string) {
  const db = await database();
  const row = await db.getFirstAsync<{ payload: string }>(
    `update outbox
     set payload = case when json_valid(payload)
       then json_set(payload, '$.replay_started', 1) else payload end
     where id = ? and owner_id = ? and entity = 'walkthrough' and operation = 'update'
       and state in ('pending', 'retrying')
     returning payload`,
    [id, ownerId],
  );
  return row?.payload ?? null;
}

export async function cacheFirstFloor(walkthroughId: string, userId: string, floorId: string) {
  const db = await database();
  await db.runAsync(
    `update walkthroughs set default_floor_id = ?
     where id = ? and default_floor_id is null and exists (
       select 1 from walkthrough_cache_access where walkthrough_id = ? and user_id = ?
     )`,
    [floorId, walkthroughId, walkthroughId, userId],
  );
}

/** Mirror only the acknowledged archive flag, leaving pending edits and access intact. */
export async function cacheArchiveState(userId: string, id: string, archivedAt: string | null) {
  const db = await database();
  await db.runAsync("update walkthroughs set archived_at = ? where id = ? and owner_id = ?", [archivedAt, id, userId]);
}

export async function listCachedWalkthroughs(userId: string) {
  const db = await database();
  return db.getAllAsync<LocalWalkthrough>(
    `select w.* from walkthroughs w
     inner join walkthrough_cache_access cache_access
       on cache_access.walkthrough_id = w.id
     where cache_access.user_id = ?
     order by w.updated_at desc`,
    [userId],
  );
}

export async function listPlanMarks(userId: string, walkthroughId: string) {
  const db = await database();
  const rows = await db.getAllAsync<{ body: string }>(
    "select body from plan_marks where user_id = ? and walkthrough_id = ?",
    [userId, walkthroughId],
  );
  return rows.map(({ body }) => JSON.parse(body) as PlanMark);
}

const annotationUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function storePlanMarks(userId: string, marks: PlanMark[], edit?: "create" | "delete" | "restore" | "update",
  previous?: PlanMark) {
  const db = await database();
  await runInLocalTransaction(db, async (transaction) => {
    for (const proposed of marks) {
      let mark = proposed;
      if (edit === "update") {
        // Check access and the version actually on disk in the same
        // transaction as the replacement and its offline operation.
        const saved = await transaction.getFirstAsync<{ body: string }>(
          `select p.body from plan_marks p
             join walkthroughs w on w.id = p.walkthrough_id and w.owner_id = p.user_id
             join walkthrough_cache_access a on a.walkthrough_id = w.id and a.user_id = p.user_id
             where p.user_id = ? and p.id = ? and w.id = ? and w.archived_at is null`,
          [userId, mark.id, mark.walkthrough_id],
        );
        if (!saved || !userId) throw new Error("This walkthrough is no longer available to edit.");
        const stored = JSON.parse(saved.body) as PlanMark;
        if (!annotationUuid.test(mark.id) || !annotationUuid.test(mark.walkthrough_id) ||
            stored.id !== mark.id || stored.walkthrough_id !== mark.walkthrough_id ||
            !stored.floor_id || stored.floor_id !== mark.floor_id || stored.page_index !== mark.page_index ||
            stored.kind !== mark.kind || stored.deleted_at !== null || mark.deleted_at !== null ||
            stored.version + 1 !== mark.version ||
            (previous && (previous.id !== stored.id || previous.version !== stored.version ||
              !sameStroke(previous.stroke, stored.stroke)))) {
          throw new Error("This mark changed. Select it again.");
        }
        // Retain all record metadata from storage, never from the edit form.
        mark = updatedPlanMark(stored, proposed.stroke);
      }
      if (!edit) {
        const pending = await transaction.getFirstAsync(
          "select id from outbox where owner_id = ? and entity = 'annotation' and entity_id = ?",
          [userId, mark.id],
        );
        if (pending) continue;
      }
      await transaction.runAsync(
        `insert into plan_marks (user_id, id, walkthrough_id, body) values (?, ?, ?, ?)
         on conflict(user_id, id) do update set body = excluded.body`,
        [userId, mark.id, mark.walkthrough_id, JSON.stringify(mark)],
      );
      if (edit) {
        const operation = edit === "create"
          ? { type: edit, annotationId: mark.id, floorId: mark.floor_id, pageIndex: mark.page_index, kind: mark.kind ?? "pen", stroke: mark.stroke }
          : { type: edit, annotationId: mark.id, expectedRevision: mark.version - 1,
              ...(edit === "update" && { stroke: mark.stroke }) };
        const mutationId = createUuid();
        if (edit === "update") {
          const mutation = { walkthroughId: mark.walkthrough_id, mutationId, operations: [operation] };
          if (new TextEncoder().encode(JSON.stringify(mutation)).byteLength > MAX_OPERATION_BYTES) {
            throw new Error("This mark is too large to sync. Edit it on the web.");
          }
        }
        await enqueueOperationWithDatabase(transaction, "annotation", mark.id, "insert", {
          id: mark.id, mutationId, walkthrough_id: mark.walkthrough_id, operation,
        }, userId);
      }
    }
  });
}

/** One change to saved marks, as the web's annotation mutation sends it (KAL-953 step 2). */
export type LocalAnnotationOperation =
  | { type: "create"; annotationId: string; floorId: string | null; pageIndex: number; kind: "pen" | "highlighter"; stroke: unknown }
  | { type: "update"; annotationId: string; expectedRevision: number; stroke: unknown }
  | { type: "delete"; annotationId: string; expectedRevision: number }
  | { type: "restore"; annotationId: string; expectedRevision: number };

export type LocalAnnotationRow = {
  id: string;
  revision: number;
  updatedAt: string;
  deletedAt: string | null;
  stroke?: unknown;
};

export type LocalAnnotationMutationResult =
  | { ok: true; mutationId: string; annotations: LocalAnnotationRow[]; marks: PlanMark[] }
  | { ok: false; reason: string };

const MAX_MUTATION_OPERATIONS = 500;
const MAX_OPERATION_BYTES = 1024 * 1024;

function readOperation(value: unknown): LocalAnnotationOperation | null {
  const op = value as Record<string, unknown> | null;
  if (!op || typeof op !== "object" || typeof op.annotationId !== "string" || !annotationUuid.test(op.annotationId)) {
    return null;
  }
  const revision = op.expectedRevision;
  const validRevision = typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 1;
  const stroke = op.stroke;
  const validStroke = Boolean(stroke) && typeof stroke === "object" && !Array.isArray(stroke)
    && Array.isArray((stroke as { points?: unknown }).points);
  switch (op.type) {
    case "create":
      if (!validStroke || (op.kind !== "pen" && op.kind !== "highlighter")) return null;
      if (!Number.isSafeInteger(op.pageIndex) || (op.pageIndex as number) < 0) return null;
      if (op.floorId !== null && (typeof op.floorId !== "string" || !annotationUuid.test(op.floorId))) return null;
      return { type: "create", annotationId: op.annotationId, floorId: op.floorId as string | null,
        pageIndex: op.pageIndex as number, kind: op.kind, stroke };
    case "update":
      return validRevision && validStroke ? { type: "update", annotationId: op.annotationId, expectedRevision: revision, stroke } : null;
    case "delete":
    case "restore":
      return validRevision ? { type: op.type, annotationId: op.annotationId, expectedRevision: revision } : null;
    default:
      return null;
  }
}

/**
 * Saves the phone plan page's mark changes (KAL-953 step 2): every operation
 * of one mutation in one local transaction, each checked against the mark
 * as stored (its revision, not deleted for an edit, not locked, as native's
 * own mark editing refuses a locked mark), a new mark only on one of the
 * walkthrough's floors (`floorIds`, the floors the capture screen has), and
 * each its own outbox operation, as storePlanMarks queues them. Nothing is
 * saved when any operation is refused.
 */
export async function applyAnnotationMutation(userId: string, input: {
  walkthroughId: string; mutationId: string; operations: readonly unknown[];
}, scope: { floorIds: readonly string[] }): Promise<LocalAnnotationMutationResult> {
  if (!userId || !annotationUuid.test(input.walkthroughId)) return { ok: false, reason: "Missing walkthrough." };
  if (!Array.isArray(input.operations) || input.operations.length === 0 || input.operations.length > MAX_MUTATION_OPERATIONS) {
    return { ok: false, reason: "Invalid annotation mutation." };
  }
  const operations = input.operations.map(readOperation);
  if (operations.some((op) => op === null)) return { ok: false, reason: "Invalid annotation mutation." };
  if (new Set(operations.map((op) => op!.annotationId)).size !== operations.length) {
    return { ok: false, reason: "Invalid annotation mutation." };
  }
  const db = await database();
  const rows: LocalAnnotationRow[] = [];
  const marks: PlanMark[] = [];
  try {
    await runInLocalTransaction(db, async (transaction) => {
      const access = await transaction.getFirstAsync(
        `select w.id from walkthroughs w
           join walkthrough_cache_access a on a.walkthrough_id = w.id and a.user_id = ?
           where w.id = ? and w.owner_id = ? and w.archived_at is null`,
        [userId, input.walkthroughId, userId],
      );
      if (!access) throw new Error("This walkthrough is no longer available to edit.");
      const now = new Date().toISOString();
      for (const op of operations as LocalAnnotationOperation[]) {
        const saved = await transaction.getFirstAsync<{ body: string }>(
          "select body from plan_marks where user_id = ? and id = ?",
          [userId, op.annotationId],
        );
        const stored = saved ? JSON.parse(saved.body) as PlanMark : null;
        if (stored && stored.walkthrough_id !== input.walkthroughId) throw new Error("This mark changed. Select it again.");
        let mark: PlanMark;
        let operation: Record<string, unknown>;
        if (op.type === "create") {
          if (stored) throw new Error("This mark is already saved.");
          if (!op.floorId || !scope.floorIds.includes(op.floorId)) throw new Error("Plan not found.");
          mark = { id: op.annotationId, walkthrough_id: input.walkthroughId, floor_id: op.floorId,
            page_index: op.pageIndex, kind: op.kind, version: 1, deleted_at: null,
            stroke: op.stroke as PlanMark["stroke"], updated_at: now };
          operation = { type: "create", annotationId: mark.id, floorId: mark.floor_id, pageIndex: mark.page_index,
            kind: op.kind, stroke: op.stroke };
        } else {
          if (!stored || stored.version !== op.expectedRevision) throw new Error("This mark changed. Select it again.");
          if (stored.stroke?.locked) throw new Error("This mark is locked.");
          if (op.type === "restore" ? stored.deleted_at === null : stored.deleted_at !== null) {
            throw new Error("This mark changed. Select it again.");
          }
          mark = {
            ...stored,
            version: stored.version + 1,
            updated_at: now,
            deleted_at: op.type === "delete" ? now : op.type === "restore" ? null : stored.deleted_at,
            ...(op.type === "update" && { stroke: op.stroke as PlanMark["stroke"] }),
          };
          operation = { type: op.type, annotationId: mark.id, expectedRevision: op.expectedRevision,
            ...(op.type === "update" && { stroke: op.stroke }) };
        }
        const mutationId = createUuid();
        const queued = { walkthroughId: input.walkthroughId, mutationId, operations: [operation] };
        if (new TextEncoder().encode(JSON.stringify(queued)).byteLength > MAX_OPERATION_BYTES) {
          throw new Error("This mark is too large to sync. Edit it on the web.");
        }
        await transaction.runAsync(
          `insert into plan_marks (user_id, id, walkthrough_id, body) values (?, ?, ?, ?)
           on conflict(user_id, id) do update set body = excluded.body`,
          [userId, mark.id, mark.walkthrough_id, JSON.stringify(mark)],
        );
        await enqueueOperationWithDatabase(transaction, "annotation", mark.id, "insert", {
          id: mark.id, mutationId, walkthrough_id: mark.walkthrough_id, operation,
        }, userId);
        marks.push(mark);
        rows.push({ id: mark.id, revision: mark.version, updatedAt: now, deletedAt: mark.deleted_at,
          ...(mark.deleted_at === null && { stroke: mark.stroke }) });
      }
    });
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "This change could not be saved." };
  }
  return { ok: true, mutationId: input.mutationId, annotations: rows, marks };
}

export async function listNodes(walkthroughId: string, userId: string) {
  const db = await database();
  return db.getAllAsync<LocalNode>(
    `select n.* from nodes n
     where n.walkthrough_id = ?
       and n.deleted_at is null
       and exists (
         select 1 from walkthrough_cache_access cache_access
         where cache_access.walkthrough_id = n.walkthrough_id
           and cache_access.user_id = ?
       )
     order by n.rowid desc`,
    [walkthroughId, userId],
  );
}

export async function listNotes(walkthroughId: string, userId: string) {
  const db = await database();
  return db.getAllAsync<LocalNote>(
    `select note.* from notes note
     where note.walkthrough_id = ?
       and note.deleted_at is null
       and exists (
         select 1 from walkthrough_cache_access cache_access
         where cache_access.walkthrough_id = note.walkthrough_id
           and cache_access.user_id = ?
       )
     order by note.rowid desc`,
    [walkthroughId, userId],
  );
}

/** A photo or video taken on this phone, kept for offline use until it uploads. */
export type LocalMediaAsset = {
  id: string;
  walkthrough_id: string;
  node_id: string | null;
  kind: "photo" | "video";
  local_path: string;
  captured_at_ms: number;
  synced: number;
  deleted_at: string | null;
};

/** A walkthrough's photos and videos on this phone (taken here or brought down from the web), newest first. */
export async function listMediaAssets(walkthroughId: string, userId: string) {
  const db = await database();
  return db.getAllAsync<LocalMediaAsset>(
    `select media.* from media_assets media
     where media.walkthrough_id = ?
       and media.deleted_at is null
       and exists (
         select 1 from walkthrough_cache_access cache_access
         where cache_access.walkthrough_id = media.walkthrough_id
           and cache_access.user_id = ?
       )
     order by media.captured_at_ms desc, media.rowid desc`,
    [walkthroughId, userId],
  );
}

export async function getLocalAudioRecording(id: string) {
  const db = await database();
  return db.getFirstAsync<LocalAudioRecording>(
    "select * from audio_recordings where id = ?",
    [id],
  );
}

export async function createNode(input: {
  walkthroughId: string;
  ownerId: string;
  floorId: string;
  title: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  recordingMs: number;
  nodeTypeId?: string | null;
}) {
  const db = await database();
  const id = createUuid();
  const nodeTypeId = input.nodeTypeId ?? null;
  const xPct = roundNodeCoordinate(input.xPct);
  const yPct = roundNodeCoordinate(input.yPct);
  const payload = {
    id,
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    floor_id: input.floorId,
    client_id: id,
    title: input.title,
    page_index: input.pageIndex,
    x_pct: xPct,
    y_pct: yPct,
    node_type_id: nodeTypeId,
  };

  await runInLocalTransaction(db, async (transaction) => {
    await transaction.runAsync(
      `insert into nodes (id, walkthrough_id, floor_id, title, x, y, page_index, recording_ms, synced, node_type_id)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.walkthroughId,
        input.floorId,
        input.title,
        xPct * 100,
        yPct * 100,
        input.pageIndex,
        input.recordingMs,
        0,
        nodeTypeId,
      ],
    );
    await enqueueOperationWithDatabase(
      transaction,
      "nodes",
      id,
      "insert",
      payload,
      input.ownerId,
    );
  });
  return id;
}

export async function listNodeTypes(walkthroughId: string, userId: string) {
  const db = await database();
  return db.getAllAsync<LocalNodeType>(
    `select id, walkthrough_id, template_id, name, color, sort_order,
            ${NODE_TYPE_LOOK_COLUMNS.join(", ")}
     from node_type_cache
     where user_id = ?
       and (walkthrough_id is null or walkthrough_id = ?)
     order by sort_order, name`,
    [userId, walkthroughId],
  );
}

/**
 * Replaces the cached Categories one user can use in one walkthrough: their
 * shared ones (no walkthrough) and the ones made for this walkthrough.
 */
export async function replaceCachedNodeTypes(
  userId: string,
  walkthroughId: string,
  nodeTypes: readonly LocalNodeType[],
) {
  const db = await database();
  await runInLocalTransaction(db, async (transaction) => {
    await transaction.runAsync(
      `delete from node_type_cache
       where user_id = ?
         and (walkthrough_id is null or walkthrough_id = ?)`,
      [userId, walkthroughId],
    );
    for (const nodeType of nodeTypes) {
      await transaction.runAsync(
        `insert or replace into node_type_cache
           (user_id, id, walkthrough_id, template_id, name, color, sort_order, ${NODE_TYPE_LOOK_COLUMNS.join(", ")})
         values (?, ?, ?, ?, ?, ?, ?, ${NODE_TYPE_LOOK_COLUMNS.map(() => "?").join(", ")})`,
        [
          userId,
          nodeType.id,
          nodeType.walkthrough_id,
          nodeType.template_id,
          nodeType.name,
          nodeType.color,
          nodeType.sort_order,
          ...NODE_TYPE_LOOK_COLUMNS.map((column) => nodeType[column] ?? null),
        ],
      );
    }
  });
}

/**
 * Merges the server's nodes for one walkthrough into the phone copy. A node
 * with a local change that hasn't synced yet keeps the local change; the
 * outbox replays it later against its own base revision.
 */
export async function applyRemoteNodes(
  walkthroughId: string,
  rows: readonly RemoteNodeRow[],
) {
  const db = await database();
  const nodeEntities = MOBILE_REVISION_ENTITY_REGISTRY.nodes.outboxAliases;
  const entityPlaceholders = nodeEntities.map(() => "?").join(", ");
  const localIsClean = `nodes.synced = 1
    and not exists (
      select 1 from outbox pending
      where pending.entity_id = nodes.id
        and pending.entity in (${entityPlaceholders})
        and pending.state in ('pending', 'retrying', 'dead_letter')
    )
    and (nodes.base_updated_at is null or nodes.base_updated_at <= ?)`;
  await runInLocalTransaction(db, async (transaction) => {
    for (const row of rows) {
      if (row.walkthrough_id !== walkthroughId) continue;
      if (row.deleted_at !== null) {
        await transaction.runAsync(
          `update nodes
           set deleted_at = ?, base_updated_at = ?
           where id = ?
             and walkthrough_id = ?
             and deleted_at is null
             and ${localIsClean}`,
          [
            row.deleted_at,
            row.updated_at,
            row.id,
            walkthroughId,
            ...nodeEntities,
            row.updated_at,
          ],
        );
        continue;
      }
      await transaction.runAsync(
        `insert into nodes
           (id, walkthrough_id, floor_id, title, x, y, page_index, recording_ms,
            synced, base_updated_at, deleted_at, node_type_id, location)
         values (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, null, ?, ?)
         on conflict (id) do update set
           floor_id = excluded.floor_id,
           title = excluded.title,
           x = excluded.x,
           y = excluded.y,
           page_index = excluded.page_index,
           node_type_id = excluded.node_type_id,
           location = excluded.location,
           base_updated_at = excluded.base_updated_at
         where nodes.walkthrough_id = excluded.walkthrough_id
           and nodes.deleted_at is null
           and ${localIsClean}`,
        [
          row.id,
          walkthroughId,
          row.floor_id,
          row.title,
          row.x_pct * 100,
          row.y_pct * 100,
          row.page_index,
          row.updated_at,
          row.node_type_id,
          row.location ?? null,
          ...nodeEntities,
          row.updated_at,
        ],
      );
      // The server owns these copies, so they come down even while a local
      // edit to the same node waits to sync, but never from an older web copy.
      await transaction.runAsync(
        `update nodes set building = ?, wing = ?, floor_label = ?
         where id = ? and walkthrough_id = ?
           and (base_updated_at is null or base_updated_at <= ?)`,
        [row.building ?? null, row.wing ?? null, row.floor_label ?? null, row.id, walkthroughId, row.updated_at],
      );
    }
  });
}

/**
 * Merges the server's typed notes for one walkthrough into the phone copy,
 * by the same rules as nodes: a note with a local change that hasn't synced
 * keeps the local change, an older web copy never wins, and a note deleted on
 * the web goes. Notes with no text (drawings) stay on the web.
 */
export async function applyRemoteNotes(
  walkthroughId: string,
  rows: readonly RemoteNoteRow[],
) {
  const db = await database();
  const noteEntities = MOBILE_REVISION_ENTITY_REGISTRY.noteBlock.outboxAliases;
  const entityPlaceholders = noteEntities.map(() => "?").join(", ");
  const localIsClean = `notes.synced = 1
    and not exists (
      select 1 from outbox pending
      where pending.entity_id = notes.id
        and pending.entity in (${entityPlaceholders})
        and pending.state in ('pending', 'retrying', 'dead_letter')
    )
    and (notes.base_updated_at is null or notes.base_updated_at <= ?)`;
  await runInLocalTransaction(db, async (transaction) => {
    for (const row of rows) {
      if (row.walkthrough_id !== walkthroughId) continue;
      if (row.deleted_at !== null) {
        await transaction.runAsync(
          `update notes
           set deleted_at = ?, base_updated_at = ?
           where id = ?
             and walkthrough_id = ?
             and deleted_at is null
             and ${localIsClean}`,
          [row.deleted_at, row.updated_at, row.id, walkthroughId, ...noteEntities, row.updated_at],
        );
        continue;
      }
      if (row.text === null || row.text.trim() === "") continue;
      await transaction.runAsync(
        `insert into notes (id, walkthrough_id, node_id, text, synced, base_updated_at, deleted_at)
         values (?, ?, ?, ?, 1, ?, null)
         on conflict (id) do update set
           node_id = excluded.node_id,
           text = excluded.text,
           base_updated_at = excluded.base_updated_at
         where notes.walkthrough_id = excluded.walkthrough_id
           and notes.deleted_at is null
           and ${localIsClean}`,
        [row.id, walkthroughId, row.node_id, row.text, row.updated_at, ...noteEntities, row.updated_at],
      );
    }
  });
}

export type RemoteMediaRow = {
  id: string;
  walkthrough_id: string;
  node_id: string | null;
  kind: string;
  storage_path: string;
  captured_at_ms: number;
  deleted_at: string | null;
};

/** Ids of the photos and videos this phone already holds for a walkthrough. */
export async function localMediaIds(walkthroughId: string): Promise<Set<string>> {
  const db = await database();
  const rows = await db.getAllAsync<{ id: string }>(
    "select id from media_assets where walkthrough_id = ?",
    [walkthroughId],
  );
  return new Set(rows.map((row) => row.id));
}

/**
 * Applies the web's photo list. A photo saved on this phone (savedPaths) is
 * added; one deleted on the web goes. A photo taken on this phone keeps its
 * own file, and one still waiting to upload is never touched.
 */
export async function applyRemoteMedia(
  walkthroughId: string,
  rows: readonly RemoteMediaRow[],
  savedPaths: ReadonlyMap<string, string>,
) {
  const db = await database();
  await runInLocalTransaction(db, async (transaction) => {
    for (const row of rows) {
      if (row.walkthrough_id !== walkthroughId) continue;
      if (row.deleted_at !== null) {
        await transaction.runAsync(
          `update media_assets set deleted_at = ?
           where id = ? and walkthrough_id = ? and synced = 1 and deleted_at is null`,
          [row.deleted_at, row.id, walkthroughId],
        );
        continue;
      }
      const localPath = savedPaths.get(row.id);
      if (!localPath || (row.kind !== "photo" && row.kind !== "video")) continue;
      await transaction.runAsync(
        `insert into media_assets (id, walkthrough_id, node_id, kind, local_path, captured_at_ms, synced, deleted_at)
         values (?, ?, ?, ?, ?, ?, 1, null)
         on conflict (id) do update set node_id = excluded.node_id
         where media_assets.walkthrough_id = excluded.walkthrough_id
           and media_assets.synced = 1
           and media_assets.deleted_at is null`,
        [row.id, walkthroughId, row.node_id, row.kind, localPath, row.captured_at_ms],
      );
    }
  });
}

export async function createNote(input: {
  walkthroughId: string;
  ownerId: string;
  nodeId?: string | null;
  text: string;
}) {
  if (input.text.length > MAX_NOTE_LENGTH) throw new Error("Note is too large.");
  const db = await database();
  const id = createUuid();
  const payload = {
    id,
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    node_id: input.nodeId ?? null,
    client_id: id,
    input_kind: "typed",
    text: input.text,
  };

  await runInLocalTransaction(db, async (transaction) => {
    await transaction.runAsync(
      `insert into notes (id, walkthrough_id, node_id, text, synced)
       values (?, ?, ?, ?, 0)`,
      [id, input.walkthroughId, input.nodeId ?? null, input.text],
    );
    await enqueueOperationWithDatabase(
      transaction,
      "noteBlock",
      id,
      "insert",
      payload,
      input.ownerId,
    );
  });
  return id;
}

/** Trims a Location; blank means none. Same limit as the server column. */
export function normalizeLocalLocation(value: string | null) {
  const location = value?.trim() ?? "";
  if (location.length > NODE_LOCATION_MAX) {
    throw new Error(`Location must be ${NODE_LOCATION_MAX} characters or fewer.`);
  }
  return location || null;
}

export async function updateNode(input: {
  id: string;
  walkthroughId: string;
  ownerId: string;
  title?: string;
  pageIndex?: number;
  xPct?: number;
  yPct?: number;
  nodeTypeId?: string | null;
  location?: string | null;
}) {
  const db = await database();
  const assignments: string[] = [];
  const values: Array<string | number | null> = [];
  const payload: Record<string, unknown> = {
    id: input.id,
    walkthrough_id: input.walkthroughId,
  };
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title.length > 200) throw new Error("Tag is too long.");
    const normalized = title || "Untitled node";
    assignments.push("title = ?");
    values.push(normalized);
    payload.title = normalized;
  }
  if (input.pageIndex !== undefined) {
    if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0) {
      throw new Error("Node page index is invalid.");
    }
    assignments.push("page_index = ?");
    values.push(input.pageIndex);
    payload.page_index = input.pageIndex;
  }
  if (input.xPct !== undefined) {
    assertUnitCoordinate(input.xPct, "x");
    const xPct = roundNodeCoordinate(input.xPct);
    assignments.push("x = ?");
    values.push(xPct * 100);
    payload.x_pct = xPct;
  }
  if (input.yPct !== undefined) {
    assertUnitCoordinate(input.yPct, "y");
    const yPct = roundNodeCoordinate(input.yPct);
    assignments.push("y = ?");
    values.push(yPct * 100);
    payload.y_pct = yPct;
  }
  if (input.nodeTypeId !== undefined) {
    const nodeTypeId = input.nodeTypeId || null;
    assignments.push("node_type_id = ?");
    values.push(nodeTypeId);
    payload.node_type_id = nodeTypeId;
  }
  if (input.location !== undefined) {
    const location = normalizeLocalLocation(input.location);
    assignments.push("location = ?");
    values.push(location);
    payload.location = location;
  }
  if (assignments.length === 0) throw new Error("No node fields were changed.");

  await runInLocalTransaction(db, async (transaction) => {
    const local = await findActiveLocalNode(transaction, input);
    if (!local) throw new Error("Node is not available for offline editing.");
    payload.base_updated_at = local.base_updated_at;
    await transaction.runAsync(
      `update nodes
       set ${assignments.join(", ")}, synced = 0
       where id = ? and deleted_at is null`,
      [...values, input.id],
    );
    await enqueueOperationWithDatabase(
      transaction,
      "nodes",
      input.id,
      "update",
      payload,
      input.ownerId,
    );
  });
}

export async function updateNote(input: {
  id: string;
  walkthroughId: string;
  ownerId: string;
  text: string;
}) {
  if (input.text.length > MAX_NOTE_LENGTH) throw new Error("Note is too large.");
  const db = await database();

  await runInLocalTransaction(db, async (transaction) => {
    const local = await findActiveLocalNote(transaction, input);
    if (!local) throw new Error("Note is not available for offline editing.");
    const payload = {
      id: input.id,
      walkthrough_id: input.walkthroughId,
      base_updated_at: local.base_updated_at,
      text: input.text,
      input_kind: "typed",
    };
    await transaction.runAsync(
      `update notes set text = ?, synced = 0
       where id = ? and deleted_at is null`,
      [input.text, input.id],
    );
    await enqueueOperationWithDatabase(
      transaction,
      "noteBlock",
      input.id,
      "update",
      payload,
      input.ownerId,
    );
  });
}

export async function deleteNode(input: {
  id: string;
  walkthroughId: string;
  ownerId: string;
  deletedAt?: string;
}) {
  const db = await database();
  const deletedAt = input.deletedAt ?? new Date().toISOString();

  await runInLocalTransaction(db, async (transaction) => {
    const local = await findActiveLocalNode(transaction, input);
    if (!local) throw new Error("Node is not available for offline deletion.");
    const payload = {
      id: input.id,
      walkthrough_id: input.walkthroughId,
      base_updated_at: local.base_updated_at,
      deleted_at: deletedAt,
    };
    await transaction.runAsync(
      `update nodes set deleted_at = ?, synced = 0
       where id = ? and deleted_at is null`,
      [deletedAt, input.id],
    );
    await transaction.runAsync(
      `update notes set deleted_at = ?, synced = 0
       where node_id = ? and walkthrough_id = ? and deleted_at is null`,
      [deletedAt, input.id, input.walkthroughId],
    );
    await transaction.runAsync(
      `update media_assets set deleted_at = ?, synced = 0
       where node_id = ? and walkthrough_id = ? and deleted_at is null`,
      [deletedAt, input.id, input.walkthroughId],
    );
    await enqueueOperationWithDatabase(
      transaction,
      "nodes",
      input.id,
      "delete",
      payload,
      input.ownerId,
    );
  });
}

/**
 * Undo for a Node the plan's eraser just deleted (the engine plan's
 * node.restore): while its delete is still waiting to leave the phone, the
 * queued delete is taken back and the Node, with the notes and media its
 * delete hid, shows again. Once the delete may have reached the server the
 * phone can't bring it back (the server has no restore for an offline
 * replay), and this says so. "May have" covers a delete that a replay has
 * tried before (state retrying, or attempts above 0: the server may have
 * taken it and the answer been lost) and any replay in flight now (it may be
 * sending this very delete), so Undo never shows a Node the server deleted.
 */
export async function restoreDeletedNode(input: { id: string; walkthroughId: string; ownerId: string }) {
  try {
    await withOutboxTakeBack(input.ownerId, () => restoreQueuedNodeDelete(input));
  } catch (error) {
    if (error instanceof OutboxReplayInFlightError) throw new Error(NODE_DELETE_ALREADY_SYNCED);
    throw error;
  }
}

const NODE_DELETE_ALREADY_SYNCED = "This Node's delete has already synced, so Undo can't bring it back on the phone.";

async function restoreQueuedNodeDelete(input: { id: string; walkthroughId: string; ownerId: string }) {
  const db = await database();
  const nodeEntities = MOBILE_REVISION_ENTITY_REGISTRY.nodes.outboxAliases;
  const entityPlaceholders = nodeEntities.map(() => "?").join(", ");
  await runInLocalTransaction(db, async (transaction) => {
    const local = await transaction.getFirstAsync<LocalNode>(
      `select n.* from nodes n
       where n.id = ? and n.walkthrough_id = ? and n.deleted_at is not null
         and exists (
           select 1 from walkthrough_cache_access access
           where access.walkthrough_id = n.walkthrough_id and access.user_id = ?
         )`,
      [input.id, input.walkthroughId, input.ownerId],
    );
    if (!local?.deleted_at) throw new Error("Node not found.");
    const queued = await transaction.getFirstAsync<{ id: string }>(
      `select id from outbox
       where owner_id = ? and entity in (${entityPlaceholders}) and entity_id = ?
         and operation = 'delete' and state = 'pending' and attempts = 0
       order by rowid desc limit 1`,
      [input.ownerId, ...nodeEntities, input.id],
    );
    if (!queued) throw new Error(NODE_DELETE_ALREADY_SYNCED);
    const deletedAt = local.deleted_at;
    await transaction.runAsync("delete from outbox where id = ?", [queued.id]);
    // Clean again where nothing else of the row waits to leave the phone.
    const stillQueued = (table: string) => `case when exists (
        select 1 from outbox o where o.entity_id = ${table}.id and o.state in ('pending', 'retrying', 'dead_letter')
      ) then 0 else 1 end`;
    await transaction.runAsync(
      `update nodes set deleted_at = null, synced = ${stillQueued("nodes")}
       where id = ? and deleted_at = ?`,
      [input.id, deletedAt],
    );
    await transaction.runAsync(
      `update notes set deleted_at = null, synced = ${stillQueued("notes")}
       where node_id = ? and walkthrough_id = ? and deleted_at = ?`,
      [input.id, input.walkthroughId, deletedAt],
    );
    await transaction.runAsync(
      `update media_assets set deleted_at = null, synced = ${stillQueued("media_assets")}
       where node_id = ? and walkthrough_id = ? and deleted_at = ?`,
      [input.id, input.walkthroughId, deletedAt],
    );
  });
}

export async function deleteNote(input: {
  id: string;
  walkthroughId: string;
  ownerId: string;
  deletedAt?: string;
}) {
  const db = await database();
  const deletedAt = input.deletedAt ?? new Date().toISOString();

  await runInLocalTransaction(db, async (transaction) => {
    const local = await findActiveLocalNote(transaction, input);
    if (!local) throw new Error("Note is not available for offline deletion.");
    const payload = {
      id: input.id,
      walkthrough_id: input.walkthroughId,
      base_updated_at: local.base_updated_at,
      deleted_at: deletedAt,
    };
    await transaction.runAsync(
      `update notes set deleted_at = ?, synced = 0
       where id = ? and deleted_at is null`,
      [deletedAt, input.id],
    );
    await enqueueOperationWithDatabase(
      transaction,
      "noteBlock",
      input.id,
      "delete",
      payload,
      input.ownerId,
    );
  });
}

async function findActiveLocalNode(
  db: SQLite.SQLiteDatabase,
  input: { id: string; walkthroughId: string; ownerId: string },
) {
  return db.getFirstAsync<LocalNode>(
    `select n.* from nodes n
     where n.id = ? and n.walkthrough_id = ? and n.deleted_at is null
       and exists (
         select 1 from walkthrough_cache_access access
         where access.walkthrough_id = n.walkthrough_id and access.user_id = ?
       )`,
    [input.id, input.walkthroughId, input.ownerId],
  );
}

async function findActiveLocalNote(
  db: SQLite.SQLiteDatabase,
  input: { id: string; walkthroughId: string; ownerId: string },
) {
  return db.getFirstAsync<LocalNote>(
    `select note.* from notes note
     where note.id = ? and note.walkthrough_id = ? and note.deleted_at is null
       and exists (
         select 1 from walkthrough_cache_access access
         where access.walkthrough_id = note.walkthrough_id and access.user_id = ?
       )`,
    [input.id, input.walkthroughId, input.ownerId],
  );
}

/**
 * nodes.x_pct and nodes.y_pct are numeric(8,5): the server keeps 5 decimals.
 * Store and queue the same value so the replay check that reads the row back
 * sees what it sent.
 */
export function roundNodeCoordinate(value: number) {
  return Math.round(value * 100_000) / 100_000;
}

function assertUnitCoordinate(value: number, axis: "x" | "y") {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`Node ${axis} coordinate is invalid.`);
  }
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
  const id = createUuid();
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

  await runInLocalTransaction(db, async (transaction) => {
    await transaction.runAsync(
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
    await enqueueOperationWithDatabase(
      transaction,
      "mediaAsset",
      id,
      "upload",
      payload,
      input.ownerId,
    );
  });
  return id;
}

function clampAudioRangeToDuration(
  startMs: number,
  endMs: number,
  recordingDurationMs?: number | null,
): { startMs: number; endMs: number; durationMs: number } | null {
  const rawStart = Math.round(startMs);
  const rawEnd = Math.round(endMs);
  if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) {
    return null;
  }
  const clampedStart = Math.max(0, rawStart);
  if (
    typeof recordingDurationMs === "number" &&
    Number.isFinite(recordingDurationMs)
  ) {
    const limitMs = Math.max(0, Math.round(recordingDurationMs));
    if (limitMs <= 0 || clampedStart >= limitMs) {
      return null;
    }
    const clampedEnd = Math.min(rawEnd, limitMs);
    if (clampedEnd <= clampedStart) {
      return null;
    }
    return {
      startMs: clampedStart,
      endMs: clampedEnd,
      durationMs: clampedEnd - clampedStart,
    };
  }
  if (rawEnd <= clampedStart) {
    return null;
  }
  return {
    startMs: clampedStart,
    endMs: rawEnd,
    durationMs: rawEnd - clampedStart,
  };
}

export async function createAudioRange(input: {
  id?: string;
  ownerId: string;
  walkthroughId: string;
  recordingId: string;
  nodeId?: string | null;
  mediaAssetId?: string | null;
  startMs: number;
  endMs: number;
  durationMs?: number;
}): Promise<string | null> {
  if (!input.recordingId || input.recordingId === "master") {
    throw new Error("Audio range requires a real recording id.");
  }
  const db = await database();
  const id = input.id ?? createUuid();
  let createdId: string | null = null;

  await runInLocalTransaction(db, async (transaction) => {
    const existingRecording = await transaction.getFirstAsync<{
      id: string;
      duration_ms?: number | null;
    }>(
      "select id, duration_ms from audio_recordings where id = ? and owner_id = ?",
      [input.recordingId, input.ownerId],
    );
    const readyToQueue = Boolean(existingRecording?.id === input.recordingId);
    const clamped = clampAudioRangeToDuration(
      input.startMs,
      input.endMs,
      readyToQueue ? existingRecording?.duration_ms : null,
    );
    if (!clamped) {
      return;
    }
    const { startMs, endMs, durationMs } = clamped;
    createdId = id;
    await transaction.runAsync(
      `insert into audio_ranges (
        id,
        owner_id,
        walkthrough_id,
        recording_id,
        node_id,
        media_asset_id,
        start_ms,
        end_ms,
        duration_ms,
        queued
      )
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.ownerId,
        input.walkthroughId,
        input.recordingId,
        input.nodeId ?? null,
        input.mediaAssetId ?? null,
        startMs,
        endMs,
        durationMs,
        readyToQueue ? 1 : 0,
      ],
    );
    if (readyToQueue) {
      const payload = {
        id,
        owner_id: input.ownerId,
        walkthrough_id: input.walkthroughId,
        recording_id: input.recordingId,
        node_id: input.nodeId ?? null,
        media_asset_id: input.mediaAssetId ?? null,
        start_ms: startMs,
        end_ms: endMs,
        duration_ms: durationMs,
      };
      await transaction.runAsync(
        `insert or ignore into outbox (
          id,
          owner_id,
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
        values (?, ?, ?, ?, ?, ?, ?, 0, 'pending', null, null, null, null)`,
        [
          `audio-range:${id}`,
          input.ownerId,
          "audioRange",
          id,
          "insert",
          MOBILE_OUTBOX_VERSION,
          JSON.stringify(payload),
        ],
      );
    }
  });
  return createdId;
}

export async function listAudioRangesForRecording(
  recordingId: string,
  ownerId: string,
) {
  const db = await database();
  return db.getAllAsync<LocalAudioRange>(
    `select * from audio_ranges
     where recording_id = ? and owner_id = ?
     order by start_ms asc`,
    [recordingId, ownerId],
  );
}

export async function beginAudioCaptureIntent(input: {
  id: string;
  ownerId: string;
  walkthroughId: string;
  sourcePath: string;
  localPath: string;
  storagePath: string;
  durationMs: number;
  startedAt: string;
  endedAt: string;
}) {
  const db = await database();
  await db.runAsync(
    `insert into audio_capture_intents (
      id,
      owner_id,
      walkthrough_id,
      source_path,
      local_path,
      storage_path,
      duration_ms,
      started_at,
      ended_at
    )
    select ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
    where not exists (
      select 1 from audio_recordings where id = ?1
    )
    on conflict(id) do update set
      source_path = excluded.source_path,
      duration_ms = excluded.duration_ms,
      ended_at = excluded.ended_at`,
    [
      input.id,
      input.ownerId,
      input.walkthroughId,
      input.sourcePath,
      input.localPath,
      input.storagePath,
      input.durationMs,
      input.startedAt,
      input.endedAt,
    ],
  );
}

export async function updateAudioCaptureIntentDuration(input: {
  id: string;
  durationMs: number;
  endedAt?: string;
}) {
  const db = await database();
  const durationMs = Math.max(0, Math.round(input.durationMs));
  if (input.endedAt) {
    await db.runAsync(
      `update audio_capture_intents
       set duration_ms = ?, ended_at = ?
       where id = ?`,
      [durationMs, input.endedAt, input.id],
    );
    return;
  }
  await db.runAsync(
    `update audio_capture_intents
     set duration_ms = ?
     where id = ?`,
    [durationMs, input.id],
  );
}

export async function listAudioCaptureIntents(ownerId: string) {
  const db = await database();
  return db.getAllAsync<LocalAudioCaptureIntent>(
    `select * from audio_capture_intents
     where owner_id = ?
     order by created_at asc`,
    [ownerId],
  );
}

export async function recordAudioCaptureIntentFailure(
  id: string,
  message: string,
) {
  const db = await database();
  await db.runAsync(
    `update audio_capture_intents
     set recovery_attempts = recovery_attempts + 1,
         last_error_message = ?
     where id = ?`,
    [message, id],
  );
}

/**
 * Marks a capture intent whose file can't play (the app was killed before
 * the recorder wrote the file's index), so recovery never queues it for
 * upload (Walkthu #939). The record, its node times and the file all stay,
 * so the sound can still be rebuilt from the file later.
 */
export async function markAudioCaptureIntentUnfinished(id: string) {
  const db = await database();
  await db.runAsync(
    `update audio_capture_intents
     set last_error_message = ?
     where id = ?`,
    [UNFINISHED_TAKE_MARK, id],
  );
}

export async function finalizeAudioCaptureIntent(input: {
  id: string;
  fileSizeBytes: number;
  contentType: string;
}) {
  const db = await database();
  const intent = await db.getFirstAsync<LocalAudioCaptureIntent>(
    "select * from audio_capture_intents where id = ?",
    [input.id],
  );
  if (!intent) {
    throw new Error("Audio capture intent was not found.");
  }

  const payload = {
    id: intent.id,
    owner_id: intent.owner_id,
    walkthrough_id: intent.walkthrough_id,
    client_id: intent.id,
    version: 1,
    localPath: intent.local_path,
    storagePath: intent.storage_path,
    bucketName: "walkthrough-assets",
    contentType: input.contentType,
    duration_ms: intent.duration_ms,
    fileSizeBytes: input.fileSizeBytes,
    file_size_bytes: input.fileSizeBytes,
    started_at: intent.started_at,
    ended_at: intent.ended_at,
    uploadCompletedAt: null,
    uploadSession: null,
  };

  await runInLocalTransaction(db, async (transaction) => {
    await transaction.runAsync(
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
        intent.id,
        intent.owner_id,
        intent.walkthrough_id,
        intent.local_path,
        intent.storage_path,
        intent.duration_ms,
        input.fileSizeBytes,
        input.contentType,
        intent.started_at,
        intent.ended_at,
      ],
    );
    await transaction.runAsync(
      `insert or ignore into outbox (
        id,
        owner_id,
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
      values (?, ?, ?, ?, ?, ?, ?, 0, 'pending', null, null, null, null)`,
      [
        `audio-upload:${intent.id}`,
        intent.owner_id,
        "audioRecording",
        intent.id,
        "upload",
        MOBILE_OUTBOX_VERSION,
        JSON.stringify(payload),
      ],
    );
    await transaction.runAsync("delete from audio_capture_intents where id = ?", [
      intent.id,
    ]);
    const rawPendingRanges = await transaction.getAllAsync<LocalAudioRange>(
      `select * from audio_ranges
       where recording_id = ? and owner_id = ? and queued = 0
       order by start_ms asc`,
      [intent.id, intent.owner_id],
    );
    const pendingRanges = (rawPendingRanges ?? []).filter(
      (row) =>
        typeof row.id === "string" &&
        typeof row.recording_id === "string" &&
        row.recording_id === intent.id &&
        typeof row.walkthrough_id === "string" &&
        typeof row.start_ms === "number" &&
        typeof row.end_ms === "number",
    );
    for (const range of pendingRanges) {
      const clamped = clampAudioRangeToDuration(
        range.start_ms,
        range.end_ms,
        intent.duration_ms,
      );
      if (!clamped) {
        await transaction.runAsync("delete from audio_ranges where id = ?", [
          range.id,
        ]);
        continue;
      }
      const { startMs, endMs, durationMs } = clamped;
      const rangePayload = {
        id: range.id,
        owner_id: range.owner_id,
        walkthrough_id: range.walkthrough_id,
        recording_id: range.recording_id,
        node_id: range.node_id ?? null,
        media_asset_id: range.media_asset_id ?? null,
        start_ms: startMs,
        end_ms: endMs,
        duration_ms: durationMs,
      };
      await transaction.runAsync(
        `insert or ignore into outbox (
          id,
          owner_id,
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
        values (?, ?, ?, ?, ?, ?, ?, 0, 'pending', null, null, null, null)`,
        [
          `audio-range:${range.id}`,
          range.owner_id,
          "audioRange",
          range.id,
          "insert",
          MOBILE_OUTBOX_VERSION,
          JSON.stringify(rangePayload),
        ],
      );
      await transaction.runAsync(
        `update audio_ranges
         set start_ms = ?, end_ms = ?, duration_ms = ?, queued = 1
         where id = ?`,
        [startMs, endMs, durationMs, range.id],
      );
    }
  });

  return intent.id;
}

export async function enqueueOperation<Entity extends MobileOutboxEntity>(
  entity: Entity,
  entityId: string,
  operation: MobileQueuedOutboxAction<Entity>,
  payload: unknown,
  ownerId: string,
) {
  const db = await database();
  await enqueueOperationWithDatabase(
    db,
    entity,
    entityId,
    operation,
    payload,
    ownerId,
  );
}

async function enqueueOperationWithDatabase<
  Entity extends MobileOutboxEntity | "annotation",
>(
  db: SQLite.SQLiteDatabase,
  entity: Entity,
  entityId: string,
  operation: LocalOutboxAction,
  payload: unknown,
  ownerId: string,
) {
  const id = createLocalId("op");
  await db.runAsync(
    `insert into outbox (
      id,
      owner_id,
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
    values (?, ?, ?, ?, ?, ?, ?, 0, 'pending', null, null, null, null)`,
    [
      id,
      ownerId,
      entity,
      entityId,
      operation,
      MOBILE_OUTBOX_VERSION,
      JSON.stringify(payload),
    ],
  );
}

const LEGACY_NODE_INSERT_SQL = `
  candidate.entity = 'nodes'
  and candidate.operation = 'insert'
  and json_valid(candidate.payload)
  and json_type(candidate.payload, '$.page_index') is null
  and json_type(candidate.payload, '$.x') in ('integer', 'real')
  and json_type(candidate.payload, '$.y') in ('integer', 'real')
`;

const OUTBOX_CAUSALITY_SQL = `not exists (
  select 1 from outbox blocker
  where blocker.owner_id = candidate.owner_id
    and blocker.rowid < candidate.rowid
    and (
      (
        blocker.state = 'dead_letter'
        and (
          (
            blocker.entity_id = candidate.entity_id
            and (
              blocker.entity = candidate.entity
              or (
                blocker.entity in ('noteBlock', 'notes')
                and candidate.entity in ('noteBlock', 'notes')
              )
            )
          )
          or (
            blocker.entity = 'walkthrough'
            and blocker.operation = 'insert'
            and json_valid(candidate.payload)
            and json_extract(candidate.payload, '$.walkthrough_id') = blocker.entity_id
          )
          or (
            blocker.entity = 'nodes'
            and blocker.operation = 'insert'
            and json_valid(candidate.payload)
            and json_extract(candidate.payload, '$.node_id') = blocker.entity_id
          )
          or (
            blocker.entity = 'audioRecording'
            and blocker.operation = 'upload'
            and json_valid(candidate.payload)
            and json_extract(candidate.payload, '$.recording_id') = blocker.entity_id
          )
        )
      )
      or (
        blocker.state in ('pending', 'retrying')
        and blocker.entity = 'nodes'
        and blocker.operation = 'insert'
        and json_valid(blocker.payload)
        and json_type(blocker.payload, '$.page_index') is null
        and json_type(blocker.payload, '$.x') in ('integer', 'real')
        and json_type(blocker.payload, '$.y') in ('integer', 'real')
      )
    )
)`;

/** A local-only document has no usable web link yet. Include failed
 * operations because their changes also cannot appear in an online export. */
export async function documentShareState(ownerId: string, walkthroughId: string) {
  const db = await database();
  const row = await db.getFirstAsync<{ local_only: number; unsent: number }>(
    `select coalesce(max(case when entity = 'walkthrough' and operation = 'insert' then 1 else 0 end), 0) as local_only,
            count(*) as unsent
       from outbox where owner_id = ? and state in ('pending', 'retrying', 'dead_letter')
       and ((entity = 'walkthrough' and entity_id = ?) or
         case when json_valid(payload) then
           coalesce(json_extract(payload, '$.walkthrough_id'), json_extract(payload, '$.walkthroughId')) = ?
         else 0 end)`,
    [ownerId, walkthroughId, walkthroughId],
  );
  return { localOnly: Boolean(row?.local_only), unsent: row?.unsent ?? 0 };
}

// Document actions may lead to permanent deletion on the web. Check the
// latest local state in one read. Recordings may still be in recovery, before
// an outbox row even exists. Never expose another account's pending details.
export async function readyForDocumentActions(userId: string, walkthroughId: string) {
  const db = await database();
  const result = await db.getFirstAsync<{ id: string }>(
    `select w.id from walkthroughs w
       join walkthrough_cache_access access on access.walkthrough_id = w.id
       where access.user_id = ? and w.id = ? and w.archived_at is null
         and not exists (select 1 from outbox o where
           (o.entity = 'walkthrough' and o.entity_id = w.id) or
           case when json_valid(o.payload) then
             coalesce(json_extract(o.payload, '$.walkthrough_id'), json_extract(o.payload, '$.walkthroughId')) = w.id
           else o.owner_id = access.user_id end)
         and not exists (select 1 from audio_capture_intents where walkthrough_id = w.id)
         and not exists (select 1 from audio_recordings where walkthrough_id = w.id and upload_state <> 'attached')
         and not exists (select 1 from audio_ranges where walkthrough_id = w.id and queued = 0)`,
    [userId, walkthroughId],
  );
  return result?.id === walkthroughId;
}

export async function countPendingUploads(ownerId: string) {
  const db = await database();
  const row = await db.getFirstAsync<{ count: number }>(
    "select count(*) as count from outbox where owner_id = ? and operation = 'upload' and state in ('pending', 'retrying')",
    [ownerId],
  );
  return row?.count ?? 0;
}

export async function listOutboxOperations(options: {
  ownerId: string;
  limit?: number;
}) {
  const db = await database();
  return db.getAllAsync<LocalOutboxOperation>(
    `select candidate.* from outbox candidate
     where candidate.owner_id = ?
       and candidate.state in ('pending', 'retrying')
       and not (${LEGACY_NODE_INSERT_SQL})
       and ${OUTBOX_CAUSALITY_SQL}
     order by candidate.rowid asc
     limit ?`,
    [options.ownerId, options.limit ?? 25],
  );
}

export async function getNextOutboxReplay(ownerId: string) {
  const db = await database();
  const row = await db.getFirstAsync<{ next_attempt_at: string | null }>(
    `select candidate.next_attempt_at from outbox candidate
     where candidate.owner_id = ?
       and candidate.state in ('pending', 'retrying')
       and not (${LEGACY_NODE_INSERT_SQL})
       and ${OUTBOX_CAUSALITY_SQL}
     order by candidate.rowid asc
     limit 1`,
    [ownerId],
  );
  return row ? { nextAttemptAt: row.next_attempt_at } : null;
}

export async function listTerminalOutboxOperations(
  options: { ownerId: string; limit?: number },
) {
  const db = await database();
  return db.getAllAsync<LocalOutboxOperation>(
    `select * from outbox
     where owner_id = ?
       and state = 'dead_letter'
     order by rowid asc
     limit ?`,
    [options.ownerId, options.limit ?? 25],
  );
}

export async function listUnassignedTerminalOutboxOperations(
  options: { limit?: number } = {},
) {
  const db = await database();
  return db.getAllAsync<LocalOutboxOperation>(
    `select * from outbox
     where state = 'dead_letter'
       and (owner_id is null or owner_id = '')
     order by rowid asc
     limit ?`,
    [options.limit ?? 25],
  );
}

export async function markOutboxSynced(
  id: string,
  target?: OutboxSyncTarget,
) {
  const db = await database();
  if (!target) {
    await db.runAsync("delete from outbox where id = ?", [id]);
    return;
  }

  if (target.entity !== "audioRecording") {
    const localTable = target.entity === "nodes" ? "nodes" : "notes";
    const queuedEntities =
      MOBILE_REVISION_ENTITY_REGISTRY[target.entity].outboxAliases;
    const entityPlaceholders = queuedEntities.map(() => "?").join(", ");
    const unresolvedMutation = `exists (
      select 1 from outbox pending
      where pending.id <> ?
        and pending.entity_id = ?
        and pending.entity in (${entityPlaceholders})
        and pending.state in ('pending', 'retrying', 'dead_letter')
    )`;
    await runInLocalTransaction(db, async (transaction) => {
      const syncedOperation = await transaction.getFirstAsync<{
        rowid: number;
        owner_id: string;
      }>(
        `select rowid, owner_id from outbox
         where id = ?`,
        [id],
      );
      if (
        !syncedOperation ||
        typeof syncedOperation.owner_id !== "string" ||
        syncedOperation.owner_id.trim().length === 0 ||
        !Number.isInteger(syncedOperation.rowid)
      ) {
        return;
      }
      await transaction.runAsync(
        `update outbox
         set payload = json_set(payload, '$.base_updated_at', ?)
         where owner_id = ?
           and rowid > ?
           and entity_id = ?
           and entity in (${entityPlaceholders})
           and state in ('pending', 'retrying')
           and json_valid(payload)
           and json_extract(payload, '$.base_updated_at') is ?`,
        [
          target.updatedAt,
          syncedOperation.owner_id,
          syncedOperation.rowid,
          target.entityId,
          ...queuedEntities,
          target.previousBaseUpdatedAt,
        ],
      );
      await transaction.runAsync(
        `update ${localTable}
         set base_updated_at = ?,
             synced = case when ${unresolvedMutation} then 0 else 1 end,
             deleted_at = case when ${unresolvedMutation} then deleted_at else ? end
         where id = ?`,
        [
          target.updatedAt,
          id,
          target.entityId,
          ...queuedEntities,
          id,
          target.entityId,
          ...queuedEntities,
          target.deletedAt,
          target.entityId,
        ],
      );
      await transaction.runAsync("delete from outbox where id = ?", [id]);
    });
    return;
  }

  await runInLocalTransaction(db, async (transaction) => {
    await transaction.runAsync(
      `update audio_recordings
       set upload_state = 'attached',
           attached_at = ?,
           last_error_code = null,
           last_error_message = null
       where id = ?`,
      [target.attachedAt ?? new Date().toISOString(), target.entityId],
    );
    await transaction.runAsync("delete from outbox where id = ?", [id]);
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
  target?: AudioRecordingOutboxTarget,
) {
  const db = await database();
  const persistOutboxFailure = (databaseHandle = db) =>
    databaseHandle.runAsync(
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

  if (!target) {
    await persistOutboxFailure();
    return;
  }

  await runInLocalTransaction(db, async (transaction) => {
    await persistOutboxFailure(transaction);
    await transaction.runAsync(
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
  task: (transaction: SQLite.SQLiteDatabase) => Promise<void>,
) {
  const transactionDatabase = db as TransactionCapableDatabase;
  const exclusiveTransaction =
    transactionDatabase.withExclusiveTransactionAsync;
  if (typeof exclusiveTransaction === "function") {
    await exclusiveTransaction.call(db, task);
    return;
  }
  const transaction = transactionDatabase.withTransactionAsync;
  if (typeof transaction === "function") {
    await transaction.call(db, () => task(db));
    return;
  }
  await task(db);
}

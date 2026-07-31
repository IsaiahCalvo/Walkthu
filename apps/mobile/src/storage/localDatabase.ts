import * as SQLite from "expo-sqlite";
import { createLocalId } from "@/lib/ids";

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

export type OutboxOperation = {
  id: string;
  entity: string;
  entity_id: string;
  operation: "insert" | "update" | "delete" | "upload";
  payload: string;
  attempts: number;
  last_error: string | null;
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

    create table if not exists outbox (
      id text primary key,
      entity text not null,
      entity_id text not null,
      operation text not null,
      payload text not null,
      attempts integer not null default 0,
      last_error text
    );
  `);
}

export async function upsertCachedWalkthroughs(
  walkthroughs: LocalWalkthrough[],
) {
  const db = await database();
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

export async function updateNodePosition(input: {
  id: string;
  ownerId: string;
  walkthroughId: string;
  floorId?: string | null;
  title: string;
  x: number;
  y: number;
}) {
  const db = await database();
  const payload = {
    id: input.id,
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    floor_id: input.floorId ?? null,
    client_id: input.id,
    title: input.title,
    x: input.x,
    y: input.y,
  };

  await db.runAsync(
    "update nodes set x = ?, y = ?, synced = 0 where id = ?",
    [input.x, input.y, input.id],
  );
  await enqueueOperation("nodes", input.id, "update", payload);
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
  await enqueueOperation("notes", id, "insert", payload);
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
  const payload = {
    id,
    owner_id: input.ownerId,
    walkthrough_id: input.walkthroughId,
    node_id: input.nodeId ?? null,
    client_id: id,
    kind: input.kind,
    local_path: input.localPath,
    storage_path: "",
    captured_at_ms: input.capturedAtMs,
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
  await enqueueOperation("media_assets", id, "insert", payload);
  return id;
}

export async function enqueueOperation(
  entity: string,
  entityId: string,
  operation: OutboxOperation["operation"],
  payload: unknown,
) {
  const db = await database();
  const id = createLocalId("op");
  await db.runAsync(
    `insert into outbox (id, entity, entity_id, operation, payload, attempts, last_error)
     values (?, ?, ?, ?, ?, 0, null)`,
    [id, entity, entityId, operation, JSON.stringify(payload)],
  );
}

export async function listOutboxOperations() {
  const db = await database();
  return db.getAllAsync<OutboxOperation>(
    "select * from outbox order by rowid asc limit 25",
  );
}

export async function markOutboxSynced(id: string) {
  const db = await database();
  await db.runAsync("delete from outbox where id = ?", [id]);
}

export async function markOutboxFailed(id: string, error: string) {
  const db = await database();
  await db.runAsync(
    "update outbox set attempts = attempts + 1, last_error = ? where id = ?",
    [error, id],
  );
}

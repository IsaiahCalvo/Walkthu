import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

// @types/node in this workspace predates node:sqlite, so type the slice used.
type SqliteStatement = {
  all: (...params: Array<string | number | null>) => unknown[];
  get: (...params: Array<string | number | null>) => unknown;
  run: (...params: Array<string | number | null>) => unknown;
};
type DatabaseSync = {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
};
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (path: string) => DatabaseSync;
};

// Runs the phone's real SQL against a real SQLite engine: Undo for a Node
// the engine plan's eraser deleted (KAL-953 tools round).
const sqlite = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("expo-sqlite", () => ({
  openDatabaseAsync: async () => sqlite.current,
}));

type Params = Array<string | number | null>;

function expoAdapter(db: DatabaseSync) {
  return {
    execAsync: async (sql: string) => {
      db.exec(sql);
    },
    getAllAsync: async (sql: string, params: Params = []) =>
      db.prepare(sql).all(...params),
    getFirstAsync: async (sql: string, params: Params = []) =>
      db.prepare(sql).get(...params) ?? null,
    runAsync: async (sql: string, params: Params = []) =>
      db.prepare(sql).run(...params),
  };
}

let raw: DatabaseSync;

function openRaw() {
  raw = new DatabaseSync(":memory:");
  const adapter = {
    ...expoAdapter(raw),
    withExclusiveTransactionAsync: async (
      task: (transaction: unknown) => Promise<void>,
    ) => {
      raw.exec("begin");
      try {
        await task(adapter);
        raw.exec("commit");
      } catch (error) {
        raw.exec("rollback");
        throw error;
      }
    },
  };
  sqlite.current = adapter;
}

const OWNER = "11111111-1111-4111-8111-111111111111";
const WALKTHROUGH = "22222222-2222-4222-8222-222222222222";
const FLOOR = "33333333-3333-4333-8333-333333333333";
const CAMERA = "44444444-4444-4444-8444-444444444444";

async function load() {
  vi.resetModules();
  const local = await import("./localDatabase");
  await local.initializeLocalDatabase();
  await local.upsertCachedWalkthroughs([
    {
      id: WALKTHROUGH,
      name: "Site",
      address: null,
      status: "active",
      owner_id: OWNER,
      updated_at: "2026-11-15T00:00:00.000Z",
      default_floor_id: FLOOR,
    },
  ]);
  await local.replaceCachedWalkthroughAccess(OWNER, [WALKTHROUGH]);
  return local;
}

beforeEach(() => {
  openRaw();
});

async function placed(local: Awaited<ReturnType<typeof load>>) {
  return local.createNode({
    walkthroughId: WALKTHROUGH,
    ownerId: OWNER,
    floorId: FLOOR,
    title: "Node 1",
    pageIndex: 0,
    xPct: 0.5,
    yPct: 0.5,
    recordingMs: 0,
    nodeTypeId: CAMERA,
  });
}

const operations = () =>
  raw.prepare("select entity, entity_id, operation from outbox order by rowid").all() as Array<{
    entity: string;
    entity_id: string;
    operation: string;
  }>;

describe("Undo for a Node the eraser deleted (real SQLite)", () => {
  it("takes back the queued delete and shows the Node and its notes again", async () => {
    const local = await load();
    const id = await placed(local);
    const noteId = await local.createNote({ walkthroughId: WALKTHROUGH, ownerId: OWNER, nodeId: id, text: "Lens dirty" });
    const before = operations().length;
    await local.deleteNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    expect(await local.listNodes(WALKTHROUGH, OWNER)).toHaveLength(0);
    expect(operations()).toHaveLength(before + 1);

    await local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });

    const [node] = await local.listNodes(WALKTHROUGH, OWNER);
    expect(node).toMatchObject({ id, deleted_at: null, node_type_id: CAMERA });
    // Its insert still waits to leave the phone, so it stays unsynced.
    expect(node!.synced).toBe(0);
    expect(operations()).toHaveLength(before);
    expect(operations().some((op) => op.entity_id === id && op.operation === "delete")).toBe(false);
    const note = raw.prepare("select deleted_at from notes where id = ?").get(noteId) as { deleted_at: string | null };
    expect(note.deleted_at).toBeNull();
  });

  it("marks a Node clean again when nothing of it waits to leave the phone", async () => {
    const local = await load();
    const id = await placed(local);
    // The insert has synced.
    raw.prepare("delete from outbox where entity_id = ?").run(id);
    raw.prepare("update nodes set synced = 1 where id = ?").run(id);
    await local.deleteNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    await local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    const [node] = await local.listNodes(WALKTHROUGH, OWNER);
    expect(node).toMatchObject({ id, deleted_at: null, synced: 1 });
    expect(operations()).toHaveLength(0);
  });

  it("says so, and changes nothing, once the delete has synced", async () => {
    const local = await load();
    const id = await placed(local);
    await local.deleteNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    raw.prepare("delete from outbox where entity_id = ? and operation = 'delete'").run(id);
    await expect(local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER })).rejects.toThrow(
      /already synced/,
    );
    expect(await local.listNodes(WALKTHROUGH, OWNER)).toHaveLength(0);
  });

  it("refuses a delete a replay has already tried, since the server may have taken it", async () => {
    const local = await load();
    const id = await placed(local);
    await local.deleteNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    raw.prepare("update outbox set state = 'retrying', attempts = 1 where entity_id = ? and operation = 'delete'").run(id);
    await expect(local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER })).rejects.toThrow(/already synced/);
    raw.prepare("update outbox set state = 'pending', attempts = 2 where entity_id = ? and operation = 'delete'").run(id);
    await expect(local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER })).rejects.toThrow(/already synced/);
    expect(await local.listNodes(WALKTHROUGH, OWNER)).toHaveLength(0);
    expect(operations().some((op) => op.entity_id === id && op.operation === "delete")).toBe(true);
  });

  it("refuses while a replay is in flight, which may be sending this very delete", async () => {
    const local = await load();
    const lock = await import("@/sync/outboxReplayLock");
    const id = await placed(local);
    await local.deleteNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    let finish!: () => void;
    const replay = lock.runOutboxReplay(OWNER, () => new Promise<void>((resolve) => { finish = resolve; }));
    await expect(local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER })).rejects.toThrow(/already synced/);
    expect(await local.listNodes(WALKTHROUGH, OWNER)).toHaveLength(0);
    expect(operations().some((op) => op.entity_id === id && op.operation === "delete")).toBe(true);
    finish();
    await replay;
    // Another account's replay doesn't hold this one back.
    const other = lock.runOutboxReplay("99999999-9999-4999-8999-999999999999", () => new Promise<void>(() => undefined));
    void other;
    await local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    expect(await local.listNodes(WALKTHROUGH, OWNER)).toHaveLength(1);
  });

  it("makes a replay asked for during the Undo wait, so it never reads the taken-back delete", async () => {
    const local = await load();
    const lock = await import("@/sync/outboxReplayLock");
    const id = await placed(local);
    await local.deleteNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    const undo = local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    const seen = await lock.runOutboxReplay(OWNER, async () => operations().filter((op) => op.entity_id === id && op.operation === "delete"));
    await undo;
    expect(seen).toEqual([]);
    expect(await local.listNodes(WALKTHROUGH, OWNER)).toHaveLength(1);
  });

  it("refuses a Node that isn't deleted or isn't this account's", async () => {
    const local = await load();
    const id = await placed(local);
    await expect(local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER })).rejects.toThrow("Node not found.");
    await local.deleteNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER });
    await expect(
      local.restoreDeletedNode({ id, walkthroughId: WALKTHROUGH, ownerId: "99999999-9999-4999-8999-999999999999" }),
    ).rejects.toThrow("Node not found.");
  });
});

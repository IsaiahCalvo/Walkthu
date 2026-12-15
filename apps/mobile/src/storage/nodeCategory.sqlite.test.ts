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

// Runs the phone's real SQL against a real SQLite engine, so the Category
// column, the upgrade path and the remote merge rules are checked end to end.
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
const DOOR = "55555555-5555-4555-8555-555555555555";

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

function remoteNode(overrides: Record<string, unknown> = {}) {
  return {
    id: "66666666-6666-4666-8666-666666666666",
    walkthrough_id: WALKTHROUGH,
    floor_id: FLOOR,
    title: "C-1-01",
    x_pct: 0.25,
    y_pct: 0.75,
    page_index: 0,
    node_type_id: CAMERA,
    updated_at: "2026-11-15T10:00:00.000+00:00",
    deleted_at: null,
    ...overrides,
  };
}

function queuedPayloads() {
  return (
    raw.prepare("select payload from outbox order by rowid").all() as Array<{
      payload: string;
    }>
  ).map((row) => JSON.parse(row.payload));
}

beforeEach(() => {
  openRaw();
});

describe("phone node Category (real SQLite)", () => {
  it("upgrades an old phone database in place without losing nodes", async () => {
    raw.exec(`
      create table nodes (
        id text primary key, walkthrough_id text not null, floor_id text,
        title text not null, x real not null, y real not null,
        recording_ms integer not null, synced integer not null default 0
      );
      insert into nodes values ('old-node', '${WALKTHROUGH}', '${FLOOR}', 'Old', 10, 20, 0, 1);
    `);
    const local = await load();

    const nodes = await local.listNodes(WALKTHROUGH, OWNER);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ id: "old-node", title: "Old", node_type_id: null });
  });

  it("creates a node offline with its Category and queues it for the server", async () => {
    const local = await load();
    const id = await local.createNode({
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

    const [node] = await local.listNodes(WALKTHROUGH, OWNER);
    expect(node).toMatchObject({ id, node_type_id: CAMERA, synced: 0 });
    const [queued] = queuedPayloads();
    expect(queued).toMatchObject({
      id,
      node_type_id: CAMERA,
    });
  });

  it("queues a Category change, and clearing it sends null", async () => {
    const local = await load();
    const id = await local.createNode({
      walkthroughId: WALKTHROUGH,
      ownerId: OWNER,
      floorId: FLOOR,
      title: "Node 1",
      pageIndex: 0,
      xPct: 0.5,
      yPct: 0.5,
      recordingMs: 0,
    });
    await local.updateNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER, nodeTypeId: DOOR });
    await local.updateNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER, nodeTypeId: null });

    const [node] = await local.listNodes(WALKTHROUGH, OWNER);
    expect(node.node_type_id).toBeNull();
    const payloads = queuedPayloads();
    expect(payloads.map((payload) => payload.node_type_id)).toEqual([null, DOOR, null]);
  });

  it("brings a web node and its Category down to the phone", async () => {
    const local = await load();
    await local.applyRemoteNodes(WALKTHROUGH, [remoteNode()]);

    const [node] = await local.listNodes(WALKTHROUGH, OWNER);
    expect(node).toMatchObject({
      title: "C-1-01",
      node_type_id: CAMERA,
      x: 25,
      y: 75,
      synced: 1,
      base_updated_at: "2026-11-15T10:00:00.000+00:00",
    });
  });

  it("applies a later web Category change to a synced phone node", async () => {
    const local = await load();
    await local.applyRemoteNodes(WALKTHROUGH, [remoteNode()]);
    await local.applyRemoteNodes(WALKTHROUGH, [
      remoteNode({ node_type_id: DOOR, updated_at: "2026-11-15T11:00:00.000+00:00" }),
    ]);

    const [node] = await local.listNodes(WALKTHROUGH, OWNER);
    expect(node.node_type_id).toBe(DOOR);
  });

  it("keeps an unsynced phone change instead of the web copy", async () => {
    const local = await load();
    await local.applyRemoteNodes(WALKTHROUGH, [remoteNode()]);
    const id = remoteNode().id;
    await local.updateNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER, nodeTypeId: DOOR });

    await local.applyRemoteNodes(WALKTHROUGH, [
      remoteNode({ node_type_id: null, updated_at: "2026-11-15T11:00:00.000+00:00" }),
    ]);

    const [node] = await local.listNodes(WALKTHROUGH, OWNER);
    expect(node.node_type_id).toBe(DOOR);
    expect(node.synced).toBe(0);
  });

  it("ignores an older web copy and removes a node deleted on the web", async () => {
    const local = await load();
    await local.applyRemoteNodes(WALKTHROUGH, [
      remoteNode({ updated_at: "2026-11-15T12:00:00.000+00:00" }),
    ]);
    await local.applyRemoteNodes(WALKTHROUGH, [remoteNode({ node_type_id: DOOR })]);
    expect((await local.listNodes(WALKTHROUGH, OWNER))[0].node_type_id).toBe(CAMERA);

    await local.applyRemoteNodes(WALKTHROUGH, [
      remoteNode({
        updated_at: "2026-11-15T13:00:00.000+00:00",
        deleted_at: "2026-11-15T13:00:00.000+00:00",
      }),
    ]);
    expect(await local.listNodes(WALKTHROUGH, OWNER)).toHaveLength(0);
  });

  it("brings Building, Wing and Floor down, even past an unsynced phone edit, never from an older copy", async () => {
    const local = await load();
    const id = remoteNode().id;
    await local.applyRemoteNodes(WALKTHROUGH, [
      remoteNode({ building: "A", wing: "East", floor_label: "2", updated_at: "2026-11-15T10:30:00.000+00:00" }),
    ]);
    expect((await local.listNodes(WALKTHROUGH, OWNER))[0]).toMatchObject({ building: "A", wing: "East", floor_label: "2" });
    await local.applyRemoteNodes(WALKTHROUGH, [remoteNode({ building: "Old" })]);
    expect((await local.listNodes(WALKTHROUGH, OWNER))[0].building).toBe("A");

    await local.updateNode({ id, walkthroughId: WALKTHROUGH, ownerId: OWNER, nodeTypeId: DOOR });
    await local.applyRemoteNodes(WALKTHROUGH, [
      remoteNode({ building: "B", wing: null, floor_label: "3", updated_at: "2026-11-15T11:00:00.000+00:00" }),
    ]);
    const [edited] = await local.listNodes(WALKTHROUGH, OWNER);
    expect(edited).toMatchObject({ node_type_id: DOOR, building: "B", wing: null, floor_label: "3" });

  });

  it("brings typed web notes down by the node rules, and leaves drawings on the web", async () => {
    const local = await load();
    const note = (overrides: Record<string, unknown> = {}) => ({
      id: "77777777-7777-4777-8777-777777777777",
      walkthrough_id: WALKTHROUGH,
      node_id: remoteNode().id,
      text: "Check the lens",
      updated_at: "2026-11-15T10:00:00.000+00:00",
      deleted_at: null,
      ...overrides,
    });
    await local.applyRemoteNotes(WALKTHROUGH, [
      note(),
      note({ id: "88888888-8888-4888-8888-888888888888", text: null }),
    ]);
    let notes = await local.listNotes(WALKTHROUGH, OWNER);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ text: "Check the lens", synced: 1 });

    // A later web edit lands; an older copy does not.
    await local.applyRemoteNotes(WALKTHROUGH, [note({ text: "Lens cleaned", updated_at: "2026-11-15T11:00:00.000+00:00" })]);
    await local.applyRemoteNotes(WALKTHROUGH, [note({ text: "Stale" })]);
    expect((await local.listNotes(WALKTHROUGH, OWNER))[0].text).toBe("Lens cleaned");

    // An unsynced phone edit keeps winning.
    await local.updateNote({ id: note().id, walkthroughId: WALKTHROUGH, ownerId: OWNER, text: "Phone edit" });
    await local.applyRemoteNotes(WALKTHROUGH, [note({ text: "Web edit", updated_at: "2026-11-15T12:00:00.000+00:00" })]);
    expect((await local.listNotes(WALKTHROUGH, OWNER))[0].text).toBe("Phone edit");
  });

  it("removes a note deleted on the web", async () => {
    const local = await load();
    const row = {
      id: "77777777-7777-4777-8777-777777777777",
      walkthrough_id: WALKTHROUGH,
      node_id: null,
      text: "Gate code",
      updated_at: "2026-11-15T10:00:00.000+00:00",
      deleted_at: null,
    };
    await local.applyRemoteNotes(WALKTHROUGH, [row]);
    await local.applyRemoteNotes(WALKTHROUGH, [
      { ...row, updated_at: "2026-11-15T11:00:00.000+00:00", deleted_at: "2026-11-15T11:00:00.000+00:00" },
    ]);
    expect(await local.listNotes(WALKTHROUGH, OWNER)).toHaveLength(0);
  });

  it("brings web photos down, keeps the phone's own file, and drops ones deleted on the web", async () => {
    const local = await load();
    const photo = (id: string, overrides: Record<string, unknown> = {}) => ({
      id,
      walkthrough_id: WALKTHROUGH,
      node_id: "node-3",
      kind: "photo",
      storage_path: `p/${id}.png`,
      captured_at_ms: 100,
      deleted_at: null as string | null,
      ...overrides,
    });
    // A photo taken on this phone and already synced.
    raw.prepare(
      `insert into media_assets (id, walkthrough_id, node_id, kind, local_path, captured_at_ms, synced)
       values ('phone-1', ?, 'node-3', 'photo', 'file:///own/phone-1.jpg', 50, 1)`,
    ).run(WALKTHROUGH);

    await local.applyRemoteMedia(
      WALKTHROUGH,
      [photo("web-1", { captured_at_ms: 200 }), photo("phone-1"), photo("web-2")],
      new Map([
        ["web-1", "file:///web-media/web-1.png"],
        ["phone-1", "file:///web-media/phone-1.png"],
      ]),
    );
    let media = await local.listMediaAssets(WALKTHROUGH, OWNER);
    // web-2 did not come down, so it is not listed; newest first.
    expect(media.map((item) => [item.id, item.local_path])).toEqual([
      ["web-1", "file:///web-media/web-1.png"],
      ["phone-1", "file:///own/phone-1.jpg"],
    ]);

    await local.applyRemoteMedia(
      WALKTHROUGH,
      [photo("web-1", { deleted_at: "2026-11-17T10:00:00.000Z" })],
      new Map(),
    );
    media = await local.listMediaAssets(WALKTHROUGH, OWNER);
    expect(media.map((item) => item.id)).toEqual(["phone-1"]);
  });

  it("does not insert a node that was already deleted on the web", async () => {
    const local = await load();
    await local.applyRemoteNodes(WALKTHROUGH, [
      remoteNode({ deleted_at: "2026-11-15T13:00:00.000+00:00" }),
    ]);
    expect(raw.prepare("select count(*) as n from nodes").get()).toEqual({ n: 0 });
  });

  it("caches the Categories for this walkthrough, shared ones included", async () => {
    const local = await load();
    await local.replaceCachedNodeTypes(OWNER, WALKTHROUGH, [
      { id: DOOR, walkthrough_id: WALKTHROUGH, template_id: null, name: "Door", color: "#f00", sort_order: 2 },
      { id: CAMERA, walkthrough_id: null, template_id: "t", name: "Camera", color: "#00f", sort_order: 1 },
    ]);
    expect((await local.listNodeTypes(WALKTHROUGH, OWNER)).map((type) => type.name)).toEqual([
      "Camera",
      "Door",
    ]);
    expect(await local.listNodeTypes("other-walkthrough", OWNER)).toHaveLength(1);
    expect(await local.listNodeTypes(WALKTHROUGH, "someone-else")).toHaveLength(0);

    await local.replaceCachedNodeTypes(OWNER, WALKTHROUGH, []);
    expect(await local.listNodeTypes(WALKTHROUGH, OWNER)).toHaveLength(0);
  });
});

describe("phone walkthrough rename (real SQLite)", () => {
  beforeEach(() => openRaw());

  function walkthroughName() {
    return (raw.prepare("select name from walkthroughs where id = ?").get(WALKTHROUGH) as { name: string }).name;
  }

  function webCopy(name: string, updatedAt = "2026-11-16T00:00:00.000Z") {
    return {
      id: WALKTHROUGH,
      name,
      address: null,
      status: "active",
      owner_id: OWNER,
      updated_at: updatedAt,
      default_floor_id: FLOOR,
    };
  }

  it("renames at once and queues one rename against the web name it replaces", async () => {
    const local = await load();
    await local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name: "  Collier lobby  " });
    expect(walkthroughName()).toBe("Collier lobby");
    expect(queuedPayloads()).toEqual([
      { id: WALKTHROUGH, name: "Collier lobby", base_name: "Site", base_updated_at: "2026-11-15T00:00:00.000Z" },
    ]);

    // A second rename before it syncs changes the queued name, still judged
    // against the web's "Site".
    await local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name: "Collier lobby east" });
    expect(walkthroughName()).toBe("Collier lobby east");
    expect(queuedPayloads()).toEqual([
      { id: WALKTHROUGH, name: "Collier lobby east", base_name: "Site", base_updated_at: "2026-11-15T00:00:00.000Z" },
    ]);
  });

  it("keeps a new name through an earlier acknowledgement and remote refresh", async () => {
    const local = await load();
    const rename = (name: string) => local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name });
    await rename("First");
    const [entry] = await local.listOutboxOperations({ ownerId: OWNER });
    await rename("First revised");
    expect(await local.beginWalkthroughRename("other", entry!.id)).toBeNull();
    const payload = await local.beginWalkthroughRename(OWNER, entry!.id);
    expect(JSON.parse(payload!)).toMatchObject({ name: "First revised", base_name: "Site" });
    await rename("Second");
    await rename("Third");
    expect(queuedPayloads()).toMatchObject([
      { name: "First revised", base_name: "Site" },
      { name: "Third", base_name: "First revised" },
    ]);
    await local.markOutboxSynced(entry!.id);
    await local.upsertCachedWalkthroughs([webCopy("First revised")]);
    expect(walkthroughName()).toBe("Third");
    expect(queuedPayloads()).toMatchObject([{ name: "Third", base_name: "First revised" }]);
    expect(await local.beginWalkthroughRename(OWNER, entry!.id)).toBeNull();
  });

  it("keeps an uncertain first rename intact through retries and a restart", async () => {
    const local = await load();
    await local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name: "First" });
    const [entry] = await local.listOutboxOperations({ ownerId: OWNER });
    const first = await local.beginWalkthroughRename(OWNER, entry!.id);
    // The server could have accepted First just before the process stopped.
    vi.resetModules();
    const restarted = await import("./localDatabase");
    await restarted.initializeLocalDatabase();
    await restarted.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name: "Second" });
    expect(await restarted.beginWalkthroughRename(OWNER, entry!.id)).toBe(first);
    await restarted.markOutboxSynced(entry!.id);
    expect(queuedPayloads()).toMatchObject([{ name: "Second", base_name: "First" }]);
  });

  it("refuses a blank or too-long name and changes nothing", async () => {
    const local = await load();
    await expect(local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name: "   " })).rejects.toThrow("blank");
    await expect(
      local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name: "x".repeat(201) }),
    ).rejects.toThrow("too long");
    expect(walkthroughName()).toBe("Site");
    expect(queuedPayloads()).toEqual([]);
  });

  it("keeps the phone's name through a web refresh until the rename has synced", async () => {
    const local = await load();
    await local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name: "Collier lobby" });
    await local.upsertCachedWalkthroughs([webCopy("Site")]);
    expect(walkthroughName()).toBe("Collier lobby");

    raw.exec("delete from outbox");
    await local.upsertCachedWalkthroughs([webCopy("Collier lobby", "2026-11-16T01:00:00.000Z")]);
    expect(walkthroughName()).toBe("Collier lobby");

    // Once nothing is waiting, a later web rename wins as usual.
    await local.upsertCachedWalkthroughs([webCopy("Renamed at the desk", "2026-11-16T02:00:00.000Z")]);
    expect(walkthroughName()).toBe("Renamed at the desk");
  });
});

it("upgrades the pre-Archive cache and preserves offline names, node inserts and drafts across an archive refresh", async () => {
  raw.exec(`
    create table walkthroughs (
      id text primary key, name text not null, address text, status text not null,
      owner_id text not null, updated_at text not null, default_floor_id text
    );
    insert into walkthroughs values ('${WALKTHROUGH}', 'Site', null, 'active', '${OWNER}', '2026-11-01', '${FLOOR}');
  `);
  vi.resetModules();
  const local = await import("./localDatabase");
  await local.initializeLocalDatabase();
  await local.replaceCachedWalkthroughAccess(OWNER, [WALKTHROUGH]);
  const [original] = await local.listCachedWalkthroughs(OWNER);
  expect(original).toMatchObject({ id: WALKTHROUGH, name: "Site", archived_at: null, default_floor_id: FLOOR });
  const draft = await local.createWalkthrough({ ownerId: OWNER, name: "Offline draft" });
  await local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, name: "Offline name" });
  const id = await local.createNode({
    walkthroughId: WALKTHROUGH, ownerId: OWNER, floorId: FLOOR, pageIndex: 0,
    title: "Offline node", recordingMs: 0, xPct: 0.6, yPct: 0.3,
  });
  const queued = queuedPayloads();
  const archived_at = "2026-12-12T00:00:00.000Z";
  await local.upsertCachedWalkthroughs([{ ...original, archived_at }]);
  await local.replaceCachedWalkthroughAccess(OWNER, [WALKTHROUGH]);
  expect(await local.listCachedWalkthroughs(OWNER)).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "Offline name", archived_at }),
    expect.objectContaining({ id: draft.id, archived_at: null }),
  ]));
  expect(await local.listNodes(WALKTHROUGH, OWNER)).toContainEqual(expect.objectContaining({ id, synced: 0 }));
  await local.cacheArchiveState(OWNER, WALKTHROUGH, null);
  expect(queuedPayloads()).toEqual(queued);
  expect(raw.prepare("select state from outbox where state = 'dead_letter'").all()).toEqual([]);
});

it("distinguishes device-only walks and unsent node or note edits by document and account", async () => {
  const local = await load();
  const draft = await local.createWalkthrough({ ownerId: OWNER, name: "Offline draft" });
  expect(await local.documentShareState(OWNER, draft.id)).toEqual({ localOnly: true, unsent: 1 });
  expect(await local.documentShareState(OWNER, WALKTHROUGH)).toEqual({ localOnly: false, unsent: 0 });
  await local.createNote({ ownerId: OWNER, walkthroughId: WALKTHROUGH, text: "Note" });
  expect(await local.documentShareState(OWNER, WALKTHROUGH)).toEqual({ localOnly: false, unsent: 1 });
  raw.exec("update outbox set state = 'dead_letter'");
  expect(await local.documentShareState(OWNER, WALKTHROUGH)).toEqual({ localOnly: false, unsent: 1 });
  expect(await local.documentShareState("another", WALKTHROUGH)).toEqual({ localOnly: false, unsent: 0 });
});

it("rejects oversized inserts and edits before creating unsyncable offline work", async () => {
  const local = await load();
  const input = { ownerId: OWNER, walkthroughId: WALKTHROUGH, text: "x".repeat(1_000_001) };
  await expect(local.createNote(input)).rejects.toThrow(/too large/);
  const id = await local.createNote({ ...input, text: "Kept" });
  await expect(local.updateNote({ ...input, id })).rejects.toThrow(/too large/);
  expect((await local.listNotes(WALKTHROUGH, OWNER)).map(note => note.text.length)).toEqual([4]);
  expect(await local.documentShareState(OWNER, WALKTHROUGH)).toEqual({ localOnly: false, unsent: 1 });
});

it("requires an accessible, synced, active walk with no pending media or recovered audio for web actions", async () => {
  const local = await load();
  const ready = () => local.readyForDocumentActions(OWNER, WALKTHROUGH);
  expect(await ready()).toBe(true);
  expect(await local.readyForDocumentActions("other", WALKTHROUGH)).toBe(false);
  const draft = await local.createWalkthrough({ ownerId: OWNER, name: "Device only" });
  expect(await local.readyForDocumentActions(OWNER, draft.id)).toBe(false);
  expect(await ready()).toBe(true);
  raw.exec(`insert into audio_capture_intents (id, owner_id, walkthrough_id, source_path, local_path, storage_path,
    duration_ms, started_at, ended_at) values ('take', '${OWNER}', '${WALKTHROUGH}', 'src', 'dst', 'remote', 1, 'a', 'b')`);
  expect(await ready()).toBe(false);
  raw.exec("delete from audio_capture_intents");
  await local.cacheArchiveState(OWNER, WALKTHROUGH, "2026-12-01");
  expect(await ready()).toBe(false);
  await local.cacheArchiveState(OWNER, WALKTHROUGH, null);
  expect(await ready()).toBe(true);
  await local.createMediaAsset({ walkthroughId: WALKTHROUGH, ownerId: OWNER, kind: "photo", localPath: "file:///camera.jpg", capturedAtMs: 123 });
  expect(await ready()).toBe(false);
  raw.exec("update outbox set state = 'dead_letter'");
  expect(await ready()).toBe(false);
});

it("does not overwrite a newer title or queue a rename after losing document access", async () => {
  const local = await load();
  const rename = (previousName: string) => local.renameWalkthrough({ id: WALKTHROUGH, ownerId: OWNER, previousName, name: "Edit" });
  await expect(rename("Outdated title")).rejects.toThrow(/renamed/);
  await local.replaceCachedWalkthroughAccess(OWNER, []);
  await expect(rename("Site")).rejects.toThrow(/no longer available/);
  expect(queuedPayloads()).toEqual([]);
});

it("retains highlighter kind and keeps older untyped marks as pen when queuing sync", async () => {
  const local = await load();
  const { makeStroke } = await import("../features/capture/marks");
  const points = [{ xPct: 0.2, yPct: 0.4 }, { xPct: 0.7, yPct: 0.4 }];
  const row = { floor_id: FLOOR, walkthrough_id: WALKTHROUGH, version: 1, page_index: 0, deleted_at: null };
  await local.storePlanMarks(OWNER, [
    { ...row, id: CAMERA, kind: "highlighter", stroke: makeStroke("highlighter", points) },
    { ...row, id: DOOR, stroke: makeStroke("pen", points) },
  ], "create");
  expect(queuedPayloads().map(payload => payload.operation.kind)).toEqual(["highlighter", "pen"]);
  expect(await local.listPlanMarks(OWNER, WALKTHROUGH)).toContainEqual(expect.objectContaining({
    id: CAMERA, kind: "highlighter", stroke: expect.objectContaining({ opacity: 0.5 }),
  }));
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxFailurePlan } from "@walkthrough/shared";

const sqliteMock = vi.hoisted(() => {
  const db = {
    execAsync: vi.fn(),
    getAllAsync: vi.fn(),
    getFirstAsync: vi.fn(),
    runAsync: vi.fn(),
    withExclusiveTransactionAsync: vi.fn(),
  };

  return {
    db,
    openDatabaseAsync: vi.fn(),
  };
});

vi.mock("expo-sqlite", () => ({
  openDatabaseAsync: sqliteMock.openDatabaseAsync,
}));

const legacyOutboxColumns = [
  { name: "id" },
  { name: "entity" },
  { name: "entity_id" },
  { name: "operation" },
  { name: "payload" },
  { name: "attempts" },
  { name: "last_error" },
];

const currentOutboxColumns = [
  ...legacyOutboxColumns,
  { name: "owner_id" },
  { name: "version" },
  { name: "state" },
  { name: "next_attempt_at" },
  { name: "last_error_code" },
  { name: "last_error_message" },
];

async function importLocalDatabase() {
  return import("./localDatabase");
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  sqliteMock.db.execAsync.mockReset().mockResolvedValue(undefined);
  sqliteMock.db.getAllAsync.mockReset().mockResolvedValue(currentOutboxColumns);
  sqliteMock.db.getFirstAsync.mockReset().mockResolvedValue(null);
  sqliteMock.db.runAsync.mockReset().mockResolvedValue(undefined);
  sqliteMock.db.withExclusiveTransactionAsync
    .mockReset()
    .mockImplementation(
      async (task: (transaction: typeof sqliteMock.db) => Promise<void>) =>
        task(sqliteMock.db),
    );
  sqliteMock.openDatabaseAsync.mockReset().mockResolvedValue(sqliteMock.db);
});

describe("mobile local outbox database", () => {
  it("migrates legacy outbox rows to versioned recovery columns", async () => {
    sqliteMock.db.getAllAsync.mockResolvedValue(legacyOutboxColumns);
    const { initializeLocalDatabase } = await importLocalDatabase();

    await initializeLocalDatabase();

    const execStatements = sqliteMock.db.execAsync.mock.calls
      .map(([statement]) => String(statement))
      .join("\n");
    expect(execStatements).toContain("create table if not exists outbox");
    expect(execStatements).toContain("create table if not exists audio_recordings");
    expect(execStatements).toContain("create table if not exists audio_capture_intents");
    expect(execStatements).toContain(
      "create table if not exists walkthrough_cache_access",
    );
    expect(execStatements).toContain(
      "alter table walkthroughs add column default_floor_id text",
    );
    expect(execStatements).toContain(
      "alter table outbox add column version integer not null default 1",
    );
    expect(execStatements).toContain(
      "alter table outbox add column owner_id text",
    );
    expect(execStatements).toContain(
      "alter table outbox add column state text not null default 'pending'",
    );
    expect(execStatements).toContain(
      "alter table outbox add column next_attempt_at text",
    );
    expect(execStatements).toContain(
      "alter table outbox add column last_error_code text",
    );
    expect(execStatements).toContain(
      "alter table outbox add column last_error_message text",
    );
    expect(execStatements).toContain("outbox_replay_owner_state_idx");
    expect(execStatements).toContain("walkthroughs_updated_at_idx");
    expect(execStatements).toContain("walkthroughs_status_updated_at_idx");
    expect(execStatements).toContain("nodes_walkthrough_id_idx");
    expect(execStatements).toContain("notes_walkthrough_id_idx");
    expect(execStatements).toContain("media_assets_walkthrough_node_idx");
    expect(execStatements).toContain("audio_recordings_walkthrough_idx");
    expect(execStatements).toContain("audio_recordings_upload_state_idx");
    expect(execStatements).toContain("audio_capture_intents_created_idx");
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      "update outbox set state = 'pending' where state is null or state = ''",
    );
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("where owner_id is null or owner_id = ''"),
      [
        "Legacy outbox row has no recoverable account identity.",
        "malformed_payload",
        "Legacy outbox row has no recoverable account identity.",
      ],
    );
  });

  it("does not reapply outbox column migrations when columns already exist", async () => {
    const { initializeLocalDatabase } = await importLocalDatabase();

    await initializeLocalDatabase();

    const alterStatements = sqliteMock.db.execAsync.mock.calls
      .map(([statement]) => String(statement))
      .filter((statement) => statement.includes("alter table outbox"));
    expect(alterStatements).toEqual([]);
  });

  it("atomically remaps queued legacy capture ids and their local references", async () => {
    const nodeId = "11111111-1111-4111-8111-111111111111";
    const noteId = "55555555-5555-4555-8555-555555555555";
    const mediaId = "66666666-6666-4666-8666-666666666666";
    vi.stubGlobal("crypto", {
      randomUUID: vi
        .fn()
        .mockReturnValueOnce(nodeId)
        .mockReturnValueOnce(noteId)
        .mockReturnValueOnce(mediaId),
    });
    sqliteMock.db.getAllAsync.mockImplementation(async (statement) => {
      const sql = String(statement);
      if (sql.includes("from nodes") && sql.includes("node_%")) {
        return [{ id: "node_legacy" }];
      }
      if (sql.includes("from notes") && sql.includes("note_%")) {
        return [{ id: "note_legacy" }];
      }
      if (sql.includes("from media_assets") && sql.includes("photo_%")) {
        return [{ id: "photo_legacy" }];
      }
      return currentOutboxColumns;
    });
    const { initializeLocalDatabase } = await importLocalDatabase();

    await initializeLocalDatabase();

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalled();
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("update nodes set id = ?"),
      [nodeId, "node_legacy"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("update notes set node_id = ?"),
      [nodeId, "node_legacy"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("update media_assets set node_id = ?"),
      [nodeId, "node_legacy"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("update notes set id = ?"),
      [noteId, "note_legacy"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("update media_assets set id = ?"),
      [mediaId, "photo_legacy"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("json_set(payload, '$.node_id', ?)"),
      [nodeId, "node_legacy"],
    );
    expect(
      sqliteMock.db.runAsync.mock.calls.some(
        ([sql, values]) =>
          String(sql).includes("state = 'pending'") &&
          Array.isArray(values) &&
          values.includes("node_legacy"),
      ),
    ).toBe(true);
  });

  it("shares one initialization run across concurrent callers", async () => {
    const { initializeLocalDatabase } = await importLocalDatabase();

    const first = initializeLocalDatabase();
    const second = initializeLocalDatabase();

    expect(second).toBe(first);
    await Promise.all([first, second]);
    expect(sqliteMock.openDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.execAsync).toHaveBeenCalled();
  });

  it("persists retry failure state with sanitized code and next attempt", async () => {
    const { markOutboxFailed } = await importLocalDatabase();
    const failure: OutboxFailurePlan = {
      attempts: 2,
      code: "transient_error",
      message: "Network request failed",
      nextAttemptAt: "2026-05-30T00:01:00.000Z",
      state: "retrying",
      terminal: false,
    };

    await markOutboxFailed("op-1", failure);

    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("set attempts = ?"),
      [
        2,
        "retrying",
        "2026-05-30T00:01:00.000Z",
        "Network request failed",
        "transient_error",
        "Network request failed",
        "op-1",
      ],
    );
  });

  it("upserts cached walkthrough pages inside one local transaction", async () => {
    const { upsertCachedWalkthroughs } = await importLocalDatabase();

    await upsertCachedWalkthroughs([
      {
        id: "wt-1",
        name: "Walkthrough 1",
        address: null,
        status: "field-ready",
        owner_id: "owner-1",
        updated_at: "2026-05-30T12:00:00Z",
        default_floor_id: "floor-1",
      },
      {
        id: "wt-2",
        name: "Walkthrough 2",
        address: "10 Main St",
        status: "draft",
        owner_id: "owner-1",
        updated_at: "2026-05-30T11:00:00Z",
        default_floor_id: "floor-2",
      },
    ]);

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenCalledTimes(2);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("insert into walkthroughs"),
      [
        "wt-1",
        "Walkthrough 1",
        null,
        "field-ready",
        "owner-1",
        "2026-05-30T12:00:00Z",
        "floor-1",
      ],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("insert into walkthroughs"),
      [
        "wt-2",
        "Walkthrough 2",
        "10 Main St",
        "draft",
        "owner-1",
        "2026-05-30T11:00:00Z",
        "floor-2",
      ],
    );
  });

  it("upgrades a remapped legacy node insert once its cached floor is known", async () => {
    sqliteMock.db.getAllAsync.mockImplementation(async (statement) => {
      const sql = String(statement);
      if (sql.includes("from outbox legacy") && sql.includes("join nodes")) {
        return [
          {
            outbox_id: "op-legacy",
            entity_id: "11111111-1111-4111-8111-111111111111",
            owner_id: "33333333-3333-4333-8333-333333333333",
            walkthrough_id: "22222222-2222-4222-8222-222222222222",
            floor_id: "44444444-4444-4444-8444-444444444444",
            title: "Legacy node",
            page_index: 0,
            x: 50,
            y: 25,
          },
        ];
      }
      return currentOutboxColumns;
    });
    const { upsertCachedWalkthroughs } = await importLocalDatabase();

    await upsertCachedWalkthroughs([
      {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Walkthrough 1",
        address: null,
        status: "draft",
        owner_id: "33333333-3333-4333-8333-333333333333",
        updated_at: "2026-07-14T10:00:00.000Z",
        default_floor_id: "44444444-4444-4444-8444-444444444444",
      },
    ]);

    const payloadUpdate = sqliteMock.db.runAsync.mock.calls.find(([sql]) =>
      String(sql).includes("update outbox set payload = ?"),
    );
    expect(payloadUpdate?.[1]?.[1]).toBe("op-legacy");
    expect(JSON.parse(String(payloadUpdate?.[1]?.[0]))).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      owner_id: "33333333-3333-4333-8333-333333333333",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      floor_id: "44444444-4444-4444-8444-444444444444",
      client_id: "11111111-1111-4111-8111-111111111111",
      title: "Legacy node",
      page_index: 0,
      x_pct: 0.5,
      y_pct: 0.25,
    });
  });

  it("dead-letters an inspectable legacy node when the walkthrough has no floor", async () => {
    const { upsertCachedWalkthroughs } = await importLocalDatabase();

    await upsertCachedWalkthroughs([
      {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Walkthrough without floors",
        address: null,
        status: "draft",
        owner_id: "33333333-3333-4333-8333-333333333333",
        updated_at: "2026-07-14T10:00:00.000Z",
        default_floor_id: null,
      },
    ]);

    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("state = 'dead_letter'"),
      [
        "Offline node cannot sync because its walkthrough has no active floor.",
        "payload_mismatch",
        "Offline node cannot sync because its walkthrough has no active floor.",
        "22222222-2222-4222-8222-222222222222",
      ],
    );
  });

  it("atomically creates a server-compatible node with canonical floor coordinates", async () => {
    const nodeId = "11111111-1111-4111-8111-111111111111";
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => nodeId) });
    const { createNode } = await importLocalDatabase();

    await expect(
      createNode({
        walkthroughId: "22222222-2222-4222-8222-222222222222",
        ownerId: "33333333-3333-4333-8333-333333333333",
        floorId: "44444444-4444-4444-8444-444444444444",
        title: "Node 1",
        pageIndex: 0,
        xPct: 0.5,
        yPct: 0.25,
        recordingMs: 1_250,
      }),
    ).resolves.toBe(nodeId);

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("insert into nodes"),
      [
        nodeId,
        "22222222-2222-4222-8222-222222222222",
        "44444444-4444-4444-8444-444444444444",
        "Node 1",
        50,
        25,
        0,
        1_250,
        0,
        null,
        null,
      ],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("insert into outbox"),
      expect.arrayContaining([
        "33333333-3333-4333-8333-333333333333",
        "nodes",
        nodeId,
        "insert",
      ]),
    );
    const payload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[6]),
    );
    expect(payload).toEqual({
      id: nodeId,
      owner_id: "33333333-3333-4333-8333-333333333333",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      floor_id: "44444444-4444-4444-8444-444444444444",
      client_id: nodeId,
      title: "Node 1",
      page_index: 0,
      x_pct: 0.5,
      y_pct: 0.25,
    });
    expect(payload).not.toHaveProperty("x");
    expect(payload).not.toHaveProperty("y");
  });

  it("creates a phone node with its Category and Location (KAL-586)", async () => {
    const nodeId = "11111111-1111-4111-8111-111111111111";
    const typeId = "66666666-6666-4666-8666-666666666666";
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => nodeId) });
    const { createNode } = await importLocalDatabase();

    await createNode({
      walkthroughId: "22222222-2222-4222-8222-222222222222",
      ownerId: "33333333-3333-4333-8333-333333333333",
      floorId: "44444444-4444-4444-8444-444444444444",
      title: "Node 1",
      pageIndex: 0,
      xPct: 0.5,
      yPct: 0.5,
      recordingMs: 0,
      nodeTypeId: typeId,
      location: "  Lobby ",
    });

    const localRow = sqliteMock.db.runAsync.mock.calls[0]?.[1] as unknown[];
    expect(localRow.slice(-2)).toEqual([typeId, "Lobby"]);
    const payload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[6]),
    );
    expect(payload).toMatchObject({ node_type_id: typeId, location: "Lobby" });
    expect(payload).not.toHaveProperty("suite_device_id");
  });

  it("upgrades an older phone database with the Category and Location columns", async () => {
    sqliteMock.db.getAllAsync.mockImplementation(async (sql: string) => {
      if (sql.includes("table_info(nodes)")) {
        return [{ name: "id" }, { name: "page_index" }, { name: "base_updated_at" }, { name: "deleted_at" }];
      }
      return currentOutboxColumns;
    });
    const { initializeLocalDatabase } = await importLocalDatabase();

    await initializeLocalDatabase();

    const execStatements = sqliteMock.db.execAsync.mock.calls
      .map(([statement]) => String(statement))
      .join("\n");
    expect(execStatements).toContain("alter table nodes add column node_type_id text");
    expect(execStatements).toContain("alter table nodes add column location text");
    expect(execStatements).toContain("create table if not exists node_types_cache");
    expect(execStatements).not.toContain("drop table");
  });

  it("queues a Category change and clearing it back to a Default node", async () => {
    sqliteMock.db.getFirstAsync.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      base_updated_at: "2026-11-15T10:00:00.000Z",
      deleted_at: null,
    });
    const { updateNode } = await importLocalDatabase();

    await updateNode({
      id: "11111111-1111-4111-8111-111111111111",
      walkthroughId: "22222222-2222-4222-8222-222222222222",
      ownerId: "33333333-3333-4333-8333-333333333333",
      nodeTypeId: "",
      location: "Roof",
    });

    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("node_type_id = ?, location = ?"),
      [null, "Roof", "11111111-1111-4111-8111-111111111111"],
    );
    expect(JSON.parse(String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[6]))).toMatchObject({
      node_type_id: null,
      location: "Roof",
    });
  });

  it("brings the web's Category down only onto nodes with nothing waiting to sync", async () => {
    sqliteMock.db.runAsync.mockResolvedValue({ changes: 1 });
    const { applyRemoteNodeSuiteFields } = await importLocalDatabase();

    const changed = await applyRemoteNodeSuiteFields("user-1", [
      {
        id: "node-1",
        walkthrough_id: "wt-1",
        title: "Camera 1",
        page_index: 0,
        x_pct: 0.5,
        y_pct: 0.25,
        node_type_id: "66666666-6666-4666-8666-666666666666",
        location: "Lobby",
        updated_at: "2026-11-15T11:00:00.000Z",
      },
    ]);

    expect(changed).toBe(1);
    const [sql, params] = sqliteMock.db.runAsync.mock.calls[0] ?? [];
    expect(String(sql)).toContain("synced = 1");
    expect(String(sql)).toContain("not exists");
    expect(String(sql)).toContain("from outbox");
    expect(params).toEqual([
      "Camera 1",
      0,
      50,
      25,
      "66666666-6666-4666-8666-666666666666",
      "Lobby",
      "2026-11-15T11:00:00.000Z",
      "node-1",
      "wt-1",
      "2026-11-15T11:00:00.000Z",
      "user-1",
    ]);
  });

  it("replaces one user's cached Categories in one transaction", async () => {
    const { replaceCachedNodeTypes } = await importLocalDatabase();

    await replaceCachedNodeTypes("user-1", [
      { id: "type-1", walkthrough_id: null, template_id: "tpl-1", name: "Camera", color: "#f00", sort_order: 0 },
    ]);

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      "delete from node_types_cache where user_id = ?",
      ["user-1"],
    );
    expect(sqliteMock.db.runAsync.mock.calls[1]?.[1]).toEqual([
      "user-1", "type-1", null, "tpl-1", "Camera", "#f00", 0,
    ]);
  });

  it("atomically creates a UUID note and its insert outbox row", async () => {
    const noteId = "55555555-5555-4555-8555-555555555555";
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => noteId) });
    const { createNote } = await importLocalDatabase();

    await expect(
      createNote({
        walkthroughId: "22222222-2222-4222-8222-222222222222",
        ownerId: "33333333-3333-4333-8333-333333333333",
        nodeId: "11111111-1111-4111-8111-111111111111",
        text: "Field note",
      }),
    ).resolves.toBe(noteId);

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("insert into notes"),
      [
        noteId,
        "22222222-2222-4222-8222-222222222222",
        "11111111-1111-4111-8111-111111111111",
        "Field note",
      ],
    );
    const payload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[6]),
    );
    expect(payload).toMatchObject({
      id: noteId,
      owner_id: "33333333-3333-4333-8333-333333333333",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      node_id: "11111111-1111-4111-8111-111111111111",
      client_id: noteId,
      input_kind: "typed",
      text: "Field note",
    });
  });

  it("atomically applies an allowlisted node patch and queues its base revision", async () => {
    sqliteMock.db.getFirstAsync.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      floor_id: "44444444-4444-4444-8444-444444444444",
      title: "Node 1",
      x: 50,
      y: 25,
      recording_ms: 1_250,
      synced: 1,
      base_updated_at: "2026-07-14T10:00:00.000Z",
      deleted_at: null,
    });
    const { updateNode } = await importLocalDatabase();

    await updateNode({
      id: "11111111-1111-4111-8111-111111111111",
      walkthroughId: "22222222-2222-4222-8222-222222222222",
      ownerId: "33333333-3333-4333-8333-333333333333",
      title: "  Boiler room  ",
      pageIndex: 2,
      xPct: 0.75,
      yPct: 0.125,
    });

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("update nodes"),
      ["Boiler room", 2, 75, 12.5, "11111111-1111-4111-8111-111111111111"],
    );
    const queued = sqliteMock.db.runAsync.mock.calls[1];
    expect(queued?.[1]).toEqual(
      expect.arrayContaining([
        "33333333-3333-4333-8333-333333333333",
        "nodes",
        "11111111-1111-4111-8111-111111111111",
        "update",
      ]),
    );
    expect(JSON.parse(String(queued?.[1]?.[6]))).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      base_updated_at: "2026-07-14T10:00:00.000Z",
      title: "Boiler room",
      page_index: 2,
      x_pct: 0.75,
      y_pct: 0.125,
    });
  });

  it("atomically updates note text without queuing server-owned columns", async () => {
    sqliteMock.db.getFirstAsync.mockResolvedValue({
      id: "55555555-5555-4555-8555-555555555555",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      node_id: "11111111-1111-4111-8111-111111111111",
      text: "Old",
      synced: 1,
      base_updated_at: "2026-07-14T10:00:00.000Z",
      deleted_at: null,
    });
    const { updateNote } = await importLocalDatabase();

    await updateNote({
      id: "55555555-5555-4555-8555-555555555555",
      walkthroughId: "22222222-2222-4222-8222-222222222222",
      ownerId: "33333333-3333-4333-8333-333333333333",
      text: "Updated",
    });

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("update notes"),
      ["Updated", "55555555-5555-4555-8555-555555555555"],
    );
    const payload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[6]),
    );
    expect(payload).toEqual({
      id: "55555555-5555-4555-8555-555555555555",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      base_updated_at: "2026-07-14T10:00:00.000Z",
      text: "Updated",
      input_kind: "typed",
    });
    expect(payload).not.toHaveProperty("updated_at");
    expect(payload).not.toHaveProperty("version");
  });

  it("atomically tombstones a node, its dependents, and queues one CAS delete", async () => {
    sqliteMock.db.getFirstAsync.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      base_updated_at: "2026-07-14T10:00:00.000Z",
      deleted_at: null,
    });
    const { deleteNode } = await importLocalDatabase();

    await deleteNode({
      id: "11111111-1111-4111-8111-111111111111",
      walkthroughId: "22222222-2222-4222-8222-222222222222",
      ownerId: "33333333-3333-4333-8333-333333333333",
      deletedAt: "2026-07-14T11:00:00.000Z",
    });

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("update nodes"),
      ["2026-07-14T11:00:00.000Z", "11111111-1111-4111-8111-111111111111"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("update notes"),
      [
        "2026-07-14T11:00:00.000Z",
        "11111111-1111-4111-8111-111111111111",
        "22222222-2222-4222-8222-222222222222",
      ],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("update media_assets"),
      [
        "2026-07-14T11:00:00.000Z",
        "11111111-1111-4111-8111-111111111111",
        "22222222-2222-4222-8222-222222222222",
      ],
    );
    const payload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[3]?.[1]?.[6]),
    );
    expect(payload).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      base_updated_at: "2026-07-14T10:00:00.000Z",
      deleted_at: "2026-07-14T11:00:00.000Z",
    });
  });

  it("atomically tombstones a note and queues its CAS delete", async () => {
    sqliteMock.db.getFirstAsync.mockResolvedValue({
      id: "55555555-5555-4555-8555-555555555555",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      node_id: null,
      text: "Field note",
      synced: 1,
      base_updated_at: "2026-07-14T10:00:00.000Z",
      deleted_at: null,
    });
    const { deleteNote } = await importLocalDatabase();

    await deleteNote({
      id: "55555555-5555-4555-8555-555555555555",
      walkthroughId: "22222222-2222-4222-8222-222222222222",
      ownerId: "33333333-3333-4333-8333-333333333333",
      deletedAt: "2026-07-14T11:00:00.000Z",
    });

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("update notes"),
      ["2026-07-14T11:00:00.000Z", "55555555-5555-4555-8555-555555555555"],
    );
    expect(
      JSON.parse(String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[6])),
    ).toEqual({
      id: "55555555-5555-4555-8555-555555555555",
      walkthrough_id: "22222222-2222-4222-8222-222222222222",
      base_updated_at: "2026-07-14T10:00:00.000Z",
      deleted_at: "2026-07-14T11:00:00.000Z",
    });
  });

  it("atomically creates a UUID media upload row", async () => {
    const mediaId = "66666666-6666-4666-8666-666666666666";
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => mediaId) });
    const { createMediaAsset } = await importLocalDatabase();

    await expect(
      createMediaAsset({
        walkthroughId: "22222222-2222-4222-8222-222222222222",
        ownerId: "33333333-3333-4333-8333-333333333333",
        nodeId: null,
        kind: "photo",
        localPath: "file:///capture/photo.jpg",
        capturedAtMs: 1_250,
      }),
    ).resolves.toBe(mediaId);

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[6]),
    );
    expect(payload).toMatchObject({
      id: mediaId,
      client_id: mediaId,
      storagePath:
        `33333333-3333-4333-8333-333333333333/walkthroughs/22222222-2222-4222-8222-222222222222/media/${mediaId}.jpg`,
    });
  });

  it("atomically replaces one principal's walkthrough cache access", async () => {
    const { replaceCachedWalkthroughAccess } = await importLocalDatabase();

    await replaceCachedWalkthroughAccess("user-1", ["wt-shared", "wt-owned"]);

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      "delete from walkthrough_cache_access where user_id = ?",
      ["user-1"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("insert into walkthrough_cache_access"),
      ["user-1", "wt-shared"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("insert into walkthrough_cache_access"),
      ["user-1", "wt-owned"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("and not exists ("),
      [
        "Legacy node cannot sync because its walkthrough is no longer accessible.",
        "payload_mismatch",
        "Legacy node cannot sync because its walkthrough is no longer accessible.",
        "user-1",
        "user-1",
      ],
    );
  });

  it("lists unassigned terminal rows through an explicit diagnostic surface", async () => {
    const { listUnassignedTerminalOutboxOperations } =
      await importLocalDatabase();

    await listUnassignedTerminalOutboxOperations({ limit: 7 });

    expect(sqliteMock.db.getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining("owner_id is null or owner_id = ''"),
      [7],
    );
  });

  it("reads walkthroughs and children only through the active principal's access map", async () => {
    const { listCachedWalkthroughs, listNodes, listNotes } =
      await importLocalDatabase();

    await listCachedWalkthroughs("user-1");
    expect(sqliteMock.db.getAllAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("walkthrough_cache_access"),
      ["user-1"],
    );
    expect(String(sqliteMock.db.getAllAsync.mock.calls[0]?.[0])).not.toContain(
      "owner_id = ?",
    );

    await listNodes("wt-shared", "user-1");
    expect(sqliteMock.db.getAllAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("walkthrough_cache_access"),
      ["wt-shared", "user-1"],
    );

    await listNotes("wt-shared", "user-1");
    expect(sqliteMock.db.getAllAsync).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("walkthrough_cache_access"),
      ["wt-shared", "user-1"],
    );
  });

  it("can reset a terminal outbox row for manual retry", async () => {
    const { resetOutboxOperationForRetry } = await importLocalDatabase();

    await resetOutboxOperationForRetry("op-1");

    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("set state = 'pending'"),
      [1, "op-1"],
    );
  });

  it("reads the exact durable audio state used by capture UI", async () => {
    const row = {
      id: "audio-1",
      upload_state: "retrying",
      upload_attempts: 2,
    };
    sqliteMock.db.getFirstAsync.mockResolvedValue(row);
    const { getLocalAudioRecording } = await importLocalDatabase();

    await expect(getLocalAudioRecording("audio-1")).resolves.toBe(row);
    expect(sqliteMock.db.getFirstAsync).toHaveBeenCalledWith(
      "select * from audio_recordings where id = ?",
      ["audio-1"],
    );
  });

  it("returns the queue head deadline for coordinator scheduling", async () => {
    sqliteMock.db.getFirstAsync.mockResolvedValue({
      next_attempt_at: "2026-07-10T20:00:05.000Z",
    });
    const { getNextOutboxReplay } = await importLocalDatabase();

    await expect(getNextOutboxReplay("owner-1")).resolves.toEqual({
      nextAttemptAt: "2026-07-10T20:00:05.000Z",
    });
    expect(sqliteMock.db.getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining("order by candidate.rowid asc"),
      ["owner-1"],
    );
  });

  it("lists capture intents and replayable outbox rows for one owner", async () => {
    const { listAudioCaptureIntents, listOutboxOperations } =
      await importLocalDatabase();

    await listAudioCaptureIntents("owner-1");
    expect(sqliteMock.db.getAllAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("where owner_id = ?"),
      ["owner-1"],
    );

    await listOutboxOperations({ ownerId: "owner-1", limit: 10 });
    expect(sqliteMock.db.getAllAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("blocker.state = 'dead_letter'"),
      ["owner-1", 10],
    );
  });

  it("persists an audio capture intent before filesystem copy", async () => {
    const { beginAudioCaptureIntent } = await importLocalDatabase();

    await beginAudioCaptureIntent({
      id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      sourcePath: "file:///cache/temporary.m4a",
      localPath:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      storagePath:
        "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });

    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("insert into audio_capture_intents"),
      [
        "818d69cc-10d0-45bb-a47a-b447a52c26b4",
        "owner-1",
        "wt-1",
        "file:///cache/temporary.m4a",
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
        "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
        12_345,
        "2026-07-10T20:00:00.000Z",
        "2026-07-10T20:00:12.345Z",
      ],
    );
  });

  it("atomically finalizes a capture intent into one local row and one upload", async () => {
    sqliteMock.db.getFirstAsync.mockResolvedValue({
      id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      source_path: "file:///cache/temporary.m4a",
      local_path:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      storage_path:
        "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      duration_ms: 12_345,
      started_at: "2026-07-10T20:00:00.000Z",
      ended_at: "2026-07-10T20:00:12.345Z",
      recovery_attempts: 0,
      last_error_message: null,
      created_at: "2026-07-10T20:00:12.345Z",
    });
    const { finalizeAudioCaptureIntent } = await importLocalDatabase();

    await finalizeAudioCaptureIntent({
      id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      fileSizeBytes: 197_520,
      contentType: "audio/mp4",
    });

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenCalledTimes(3);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("insert into audio_recordings"),
      [
        "818d69cc-10d0-45bb-a47a-b447a52c26b4",
        "owner-1",
        "wt-1",
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
        "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
        12_345,
        197_520,
        "audio/mp4",
        "2026-07-10T20:00:00.000Z",
        "2026-07-10T20:00:12.345Z",
      ],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("insert or ignore into outbox"),
      expect.arrayContaining([
        "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
        "audioRecording",
        "818d69cc-10d0-45bb-a47a-b447a52c26b4",
        "upload",
      ]),
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      3,
      "delete from audio_capture_intents where id = ?",
      ["818d69cc-10d0-45bb-a47a-b447a52c26b4"],
    );

    const queuedPayload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[6]),
    );
    expect(queuedPayload).toMatchObject({
      id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      localPath:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      storagePath:
        "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      duration_ms: 12_345,
      file_size_bytes: 197_520,
      contentType: "audio/mp4",
      uploadCompletedAt: null,
      uploadSession: null,
    });
    expect(queuedPayload).not.toHaveProperty("storage_path");
  });

  it("mirrors audio retry and attachment state without exposing raw errors", async () => {
    const { markOutboxFailed, markOutboxSynced } = await importLocalDatabase();
    const failure: OutboxFailurePlan = {
      attempts: 1,
      code: "transient_error",
      message: "Network request failed",
      nextAttemptAt: "2026-07-10T20:01:00.000Z",
      state: "retrying",
      terminal: false,
    };

    await markOutboxFailed("op-1", failure, {
      entity: "audioRecording",
      entityId: "audio-1",
    });

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("update audio_recordings"),
      ["retrying", 1, "transient_error", "Network request failed", "audio-1"],
    );

    sqliteMock.db.runAsync.mockClear();
    sqliteMock.db.withExclusiveTransactionAsync.mockClear();
    await markOutboxSynced("op-1", {
      entity: "audioRecording",
      entityId: "audio-1",
      attachedAt: "2026-07-10T20:02:00.000Z",
    });

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("set upload_state = 'attached'"),
      ["2026-07-10T20:02:00.000Z", "audio-1"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      "delete from outbox where id = ?",
      ["op-1"],
    );

  });

  it("advances local and queued base revisions after a successful CAS replay", async () => {
    const { markOutboxSynced } = await importLocalDatabase();
    sqliteMock.db.getFirstAsync.mockResolvedValueOnce({
      owner_id: "owner-1",
      rowid: 41,
    });

    await markOutboxSynced("op-1", {
      entity: "nodes",
      entityId: "node-1",
      updatedAt: "2026-07-14T10:01:00.000Z",
      previousBaseUpdatedAt: "2026-07-14T10:00:00.000Z",
      deletedAt: null,
    });

    expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining("select rowid, owner_id from outbox"),
      ["op-1"],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(
        /json_set\(payload, '\$\.base_updated_at', \?\)[\s\S]*owner_id = \?[\s\S]*rowid > \?/,
      ),
      [
        "2026-07-14T10:01:00.000Z",
        "owner-1",
        41,
        "node-1",
        "nodes",
        "2026-07-14T10:00:00.000Z",
      ],
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("synced = case when exists"),
      expect.arrayContaining([
        "2026-07-14T10:01:00.000Z",
        "op-1",
        "node-1",
        null,
        "node-1",
      ]),
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      3,
      "delete from outbox where id = ?",
      ["op-1"],
    );
  });

  it("keeps cross-principal mutations unresolved without rebasing them", async () => {
    const { markOutboxSynced } = await importLocalDatabase();
    sqliteMock.db.getFirstAsync.mockResolvedValueOnce({
      owner_id: "owner-1",
      rowid: 9,
    });

    await markOutboxSynced("owner-1-op", {
      entity: "noteBlock",
      entityId: "shared-note",
      updatedAt: "2026-07-14T10:01:00.000Z",
      previousBaseUpdatedAt: "2026-07-14T10:00:00.000Z",
      deletedAt: null,
    });

    const [rebaseSql, rebaseParameters] =
      sqliteMock.db.runAsync.mock.calls[0] ?? [];
    expect(String(rebaseSql)).toContain("owner_id = ?");
    expect(rebaseParameters).toEqual([
      "2026-07-14T10:01:00.000Z",
      "owner-1",
      9,
      "shared-note",
      "noteBlock",
      "notes",
      "2026-07-14T10:00:00.000Z",
    ]);

    const [localStateSql] = sqliteMock.db.runAsync.mock.calls[1] ?? [];
    expect(String(localStateSql)).toContain(
      "pending.state in ('pending', 'retrying', 'dead_letter')",
    );
    expect(String(localStateSql)).not.toContain("pending.owner_id =");
  });
});

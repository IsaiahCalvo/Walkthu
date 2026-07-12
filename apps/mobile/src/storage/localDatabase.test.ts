import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxFailurePlan } from "@walkthrough/shared";

const sqliteMock = vi.hoisted(() => {
  const db = {
    execAsync: vi.fn(),
    getAllAsync: vi.fn(),
    getFirstAsync: vi.fn(),
    runAsync: vi.fn(),
    withTransactionAsync: vi.fn(),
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
  vi.resetModules();
  sqliteMock.db.execAsync.mockReset().mockResolvedValue(undefined);
  sqliteMock.db.getAllAsync.mockReset().mockResolvedValue(currentOutboxColumns);
  sqliteMock.db.getFirstAsync.mockReset().mockResolvedValue(null);
  sqliteMock.db.runAsync.mockReset().mockResolvedValue(undefined);
  sqliteMock.db.withTransactionAsync
    .mockReset()
    .mockImplementation(async (task: () => Promise<void>) => task());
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
  });

  it("does not reapply outbox column migrations when columns already exist", async () => {
    const { initializeLocalDatabase } = await importLocalDatabase();

    await initializeLocalDatabase();

    const alterStatements = sqliteMock.db.execAsync.mock.calls
      .map(([statement]) => String(statement))
      .filter((statement) => statement.includes("alter table outbox"));
    expect(alterStatements).toEqual([]);
  });

  it("shares one initialization run across concurrent callers", async () => {
    const { initializeLocalDatabase } = await importLocalDatabase();

    const first = initializeLocalDatabase();
    const second = initializeLocalDatabase();

    expect(second).toBe(first);
    await Promise.all([first, second]);
    expect(sqliteMock.db.execAsync).toHaveBeenCalledTimes(2);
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
      },
      {
        id: "wt-2",
        name: "Walkthrough 2",
        address: "10 Main St",
        status: "draft",
        owner_id: "owner-1",
        updated_at: "2026-05-30T11:00:00Z",
      },
    ]);

    expect(sqliteMock.db.withTransactionAsync).toHaveBeenCalledTimes(1);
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
      ],
    );
  });

  it("atomically replaces one principal's walkthrough cache access", async () => {
    const { replaceCachedWalkthroughAccess } = await importLocalDatabase();

    await replaceCachedWalkthroughAccess("user-1", ["wt-shared", "wt-owned"]);

    expect(sqliteMock.db.withTransactionAsync).toHaveBeenCalledTimes(1);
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
      expect.stringContaining("order by rowid asc"),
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
      expect.stringContaining("owner_id = ?"),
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

    expect(sqliteMock.db.withTransactionAsync).toHaveBeenCalledTimes(1);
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

    expect(sqliteMock.db.withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("update audio_recordings"),
      ["retrying", 1, "transient_error", "Network request failed", "audio-1"],
    );

    sqliteMock.db.runAsync.mockClear();
    sqliteMock.db.withTransactionAsync.mockClear();
    await markOutboxSynced("op-1", {
      entity: "audioRecording",
      entityId: "audio-1",
      attachedAt: "2026-07-10T20:02:00.000Z",
    });

    expect(sqliteMock.db.withTransactionAsync).toHaveBeenCalledTimes(1);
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

    if (false) {
      // @ts-expect-error Only the typed audioRecording target may use mirrored state.
      await markOutboxSynced("op-2", { entity: "nodes", entityId: "node-1" });
    }
  });
});

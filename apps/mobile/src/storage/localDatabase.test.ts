import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxFailurePlan } from "@walkthrough/shared";

const sqliteMock = vi.hoisted(() => {
  const db = {
    execAsync: vi.fn(),
    getAllAsync: vi.fn(),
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
    expect(execStatements).toContain(
      "alter table outbox add column version integer not null default 1",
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
    expect(execStatements).toContain("outbox_replay_state_idx");
    expect(execStatements).toContain("walkthroughs_updated_at_idx");
    expect(execStatements).toContain("walkthroughs_status_updated_at_idx");
    expect(execStatements).toContain("nodes_walkthrough_id_idx");
    expect(execStatements).toContain("notes_walkthrough_id_idx");
    expect(execStatements).toContain("media_assets_walkthrough_node_idx");
    expect(execStatements).toContain("audio_recordings_walkthrough_idx");
    expect(execStatements).toContain("audio_recordings_upload_state_idx");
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

  it("can reset a terminal outbox row for manual retry", async () => {
    const { resetOutboxOperationForRetry } = await importLocalDatabase();

    await resetOutboxOperationForRetry("op-1");

    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("set state = 'pending'"),
      [1, "op-1"],
    );
  });

  it("durably stores one audio upload operation with its local and remote metadata", async () => {
    const { createAudioRecording } = await importLocalDatabase();

    await createAudioRecording({
      id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      localPath:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      storagePath:
        "owner-1/walkthroughs/wt-1/recordings/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      durationMs: 12_345,
      fileSizeBytes: 197_520,
      contentType: "audio/mp4",
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });

    expect(sqliteMock.db.withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(sqliteMock.db.runAsync).toHaveBeenCalledTimes(2);
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("insert into audio_recordings"),
      [
        "818d69cc-10d0-45bb-a47a-b447a52c26b4",
        "owner-1",
        "wt-1",
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
        "owner-1/walkthroughs/wt-1/recordings/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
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

    const queuedPayload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[1]?.[1]?.[5]),
    );
    expect(queuedPayload).toMatchObject({
      id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      localPath:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      storagePath:
        "owner-1/walkthroughs/wt-1/recordings/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      duration_ms: 12_345,
      file_size_bytes: 197_520,
      contentType: "audio/mp4",
      uploadCompletedAt: null,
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
  });
});

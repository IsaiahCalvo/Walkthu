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
});

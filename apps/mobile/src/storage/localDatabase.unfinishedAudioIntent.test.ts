import { beforeEach, expect, it, vi } from "vitest";

// Walkthu #939: an unplayable take is set aside, never deleted, so its
// record, node times and file stay for a later rebuild.

const sqliteMock = vi.hoisted(() => {
  const db = {
    execAsync: vi.fn(),
    getAllAsync: vi.fn(),
    getFirstAsync: vi.fn(),
    runAsync: vi.fn(),
    withExclusiveTransactionAsync: vi.fn(),
  };
  return { db, openDatabaseAsync: vi.fn() };
});

vi.mock("expo-sqlite", () => ({ openDatabaseAsync: sqliteMock.openDatabaseAsync }));

const outboxColumns = [
  "id", "entity", "entity_id", "operation", "payload", "attempts", "last_error",
  "owner_id", "version", "state", "next_attempt_at", "last_error_code", "last_error_message",
].map((name) => ({ name }));

beforeEach(() => {
  vi.resetModules();
  sqliteMock.db.execAsync.mockReset().mockResolvedValue(undefined);
  sqliteMock.db.getAllAsync.mockReset().mockResolvedValue(outboxColumns);
  sqliteMock.db.getFirstAsync.mockReset().mockResolvedValue(null);
  sqliteMock.db.runAsync.mockReset().mockResolvedValue(undefined);
  sqliteMock.db.withExclusiveTransactionAsync
    .mockReset()
    .mockImplementation(async (task: (transaction: typeof sqliteMock.db) => Promise<void>) => task(sqliteMock.db));
  sqliteMock.openDatabaseAsync.mockReset().mockResolvedValue(sqliteMock.db);
});

it("marks the intent unfinished and deletes nothing", async () => {
  const { markAudioCaptureIntentUnfinished } = await import("./localDatabase");
  sqliteMock.db.runAsync.mockClear();

  await markAudioCaptureIntentUnfinished("rec-1");

  const calls = sqliteMock.db.runAsync.mock.calls.map(([sql, params]) => [
    String(sql).replace(/\s+/g, " ").trim(),
    params,
  ]);
  expect(calls).toEqual([
    ["update audio_capture_intents set last_error_message = ? where id = ?", ["unfinished-take", "rec-1"]],
  ]);
  expect(calls.some(([sql]) => String(sql).includes("delete"))).toBe(false);
});

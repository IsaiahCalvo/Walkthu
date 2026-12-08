import { beforeEach, expect, it, vi } from "vitest";

// Walkthu #939: an unplayable take is dropped with its unqueued node times.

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

it("drops the intent and its unqueued audio ranges in one transaction", async () => {
  const { discardAudioCaptureIntent } = await import("./localDatabase");
  sqliteMock.db.runAsync.mockClear();
  sqliteMock.db.withExclusiveTransactionAsync.mockClear();

  await discardAudioCaptureIntent("rec-1");

  expect(sqliteMock.db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
  const calls = sqliteMock.db.runAsync.mock.calls.map(([sql, params]) => [String(sql), params]);
  expect(calls).toEqual([
    ["delete from audio_ranges where recording_id = ? and queued = 0", ["rec-1"]],
    ["delete from audio_capture_intents where id = ?", ["rec-1"]],
  ]);
});

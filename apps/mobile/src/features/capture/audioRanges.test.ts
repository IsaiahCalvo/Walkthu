import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildOutboxReplayPlan } from "@/storage/outboxOperations";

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

beforeEach(() => {
  vi.resetModules();
  sqliteMock.db.execAsync.mockReset().mockResolvedValue(undefined);
  sqliteMock.db.getAllAsync.mockReset().mockResolvedValue([]);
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

describe("mobile audio range persistence and outbox replay (#632)", () => {
  it("rejects the fake 'master' recording id", async () => {
    const { createAudioRange } = await import("@/storage/localDatabase");

    await expect(
      createAudioRange({
        ownerId: "owner-1",
        walkthroughId: "wt-1",
        recordingId: "master",
        mediaAssetId: "media-uuid-1",
        startMs: 5_000,
        endMs: 35_000,
      }),
    ).rejects.toThrow("real recording id");
  });

  it("persists an audio range for an active take and queues it right after the recording upload on finalize", async () => {
    const { createAudioRange, finalizeAudioCaptureIntent } = await import(
      "@/storage/localDatabase"
    );

    const recordingId = "818d69cc-10d0-45bb-a47a-b447a52c26b4";
    const mediaAssetId = "2a4e8c91-70f1-4c22-910b-8c2f86e44012";
    const rangeId = await createAudioRange({
      id: "5c14f3d2-1234-4b56-89ab-cdef01234567",
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      recordingId,
      nodeId: "node-1",
      mediaAssetId,
      startMs: 5_000,
      endMs: 35_000,
    });

    expect(rangeId).toBe("5c14f3d2-1234-4b56-89ab-cdef01234567");
    expect(sqliteMock.db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("insert into audio_ranges"),
      [
        rangeId,
        "owner-1",
        "wt-1",
        recordingId,
        "node-1",
        mediaAssetId,
        5_000,
        35_000,
        30_000,
        0,
      ],
    );

    sqliteMock.db.runAsync.mockClear();
    sqliteMock.db.getFirstAsync.mockResolvedValue({
      id: recordingId,
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      source_path: "file:///cache/temp.m4a",
      local_path: `file:///documents/walkthroughs/wt-1/audio/${recordingId}.m4a`,
      storage_path: `owner-1/walkthroughs/wt-1/recording-uploads/${recordingId}.m4a`,
      duration_ms: 25_000,
      started_at: "2026-12-02T18:00:00.000Z",
      ended_at: "2026-12-02T18:00:25.000Z",
      recovery_attempts: 0,
      last_error_message: null,
      created_at: "2026-12-02T18:00:25.000Z",
    });
    sqliteMock.db.getAllAsync.mockResolvedValue([
      {
        id: rangeId,
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        recording_id: recordingId,
        node_id: "node-1",
        media_asset_id: mediaAssetId,
        start_ms: 5_000,
        end_ms: 35_000,
        duration_ms: 30_000,
        queued: 0,
      },
    ]);

    await finalizeAudioCaptureIntent({
      id: recordingId,
      fileSizeBytes: 120_000,
      contentType: "audio/mp4",
    });

    // Outbox insert for audioRange happens after audioRecording upload and clamps end_ms to 25_000.
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("insert or ignore into outbox"),
      expect.arrayContaining([`audio-upload:${recordingId}`, "audioRecording", recordingId]),
    );
    expect(sqliteMock.db.runAsync).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("insert or ignore into outbox"),
      expect.arrayContaining([`audio-range:${rangeId}`, "audioRange", rangeId, "insert"]),
    );
    const queuedRangePayload = JSON.parse(
      String(sqliteMock.db.runAsync.mock.calls[3]?.[1]?.[6]),
    );
    expect(queuedRangePayload).toEqual({
      id: rangeId,
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      recording_id: recordingId,
      node_id: "node-1",
      media_asset_id: mediaAssetId,
      start_ms: 5_000,
      end_ms: 25_000,
      duration_ms: 20_000,
    });
  });

  it("builds a valid canonical replay plan for audioRange inserts and rejects 'master'", () => {
    const plan = buildOutboxReplayPlan({
      entity: "audioRange",
      entityId: "range-1",
      operation: "insert",
      version: 1,
      payload: {
        id: "range-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        recording_id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
        node_id: "node-1",
        media_asset_id: "media-1",
        start_ms: 5_000,
        end_ms: 25_000,
        duration_ms: 20_000,
        organization_id: "org-should-be-stripped",
      },
    });

    expect(plan).toEqual({
      action: "insert",
      entity: "audioRange",
      entityId: "range-1",
      table: "audio_ranges",
      version: 1,
      payload: {
        id: "range-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        recording_id: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
        node_id: "node-1",
        media_asset_id: "media-1",
        start_ms: 5_000,
        end_ms: 25_000,
        duration_ms: 20_000,
      },
    });

    expect(() =>
      buildOutboxReplayPlan({
        entity: "audioRange",
        entityId: "range-2",
        operation: "insert",
        version: 1,
        payload: {
          id: "range-2",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          recording_id: "master",
          start_ms: 0,
          end_ms: 1_000,
          duration_ms: 1_000,
        },
      }),
    ).toThrow("invalid canonical audio range insert");
  });
});

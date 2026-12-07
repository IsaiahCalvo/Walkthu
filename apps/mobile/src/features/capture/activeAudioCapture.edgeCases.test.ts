import { createRequire } from "node:module";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type SqliteParam = string | number | null;
type SqliteStatement = {
  all: (...params: SqliteParam[]) => unknown[];
  get: (...params: SqliteParam[]) => unknown;
  run: (...params: SqliteParam[]) => unknown;
};
type DatabaseSyncInstance = {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
};
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (path: string) => DatabaseSyncInstance;
};

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  localPath: vi.fn(),
  copy: vi.fn(),
  inspect: vi.fn(),
}));

vi.mock("expo-sqlite", () => ({ openDatabaseAsync: mocks.open }));
vi.mock("@/storage/walkthroughFiles", () => ({
  walkthroughAudioLocalPath: mocks.localPath,
  copyIntoWalkthroughAudio: mocks.copy,
  inspectWalkthroughAudioFile: mocks.inspect,
}));

import {
  createAudioRange,
  initializeLocalDatabase,
  listAudioCaptureIntents,
  listAudioRangesForRecording,
  listOutboxOperations,
  markOutboxSynced,
} from "@/storage/localDatabase";
import {
  clearActiveRecordingId,
  isActiveRecordingId,
  journalProvisionalMasterAudioCapture,
  markActiveRecordingId,
  persistMasterAudioCapture,
  recoverMasterAudioCaptureIntents,
} from "./masterAudioCapture";
import {
  createActiveAudioCaptureController,
  type ActiveRecordingRecorder,
} from "./activeAudioCapture";

type ExpoSqliteAdapter = {
  execAsync: (sql: string) => Promise<void>;
  getAllAsync: (sql: string, args?: SqliteParam[]) => Promise<unknown[]>;
  getFirstAsync: (sql: string, args?: SqliteParam[]) => Promise<unknown>;
  runAsync: (sql: string, args?: SqliteParam[]) => Promise<unknown>;
  withExclusiveTransactionAsync: (
    task: (transaction: ExpoSqliteAdapter) => Promise<void>,
  ) => Promise<void>;
};

const disk = new DatabaseSync(":memory:");
const db: ExpoSqliteAdapter = {
  execAsync: async (sql: string) => {
    disk.exec(sql);
  },
  getAllAsync: async (sql: string, args: SqliteParam[] = []) =>
    disk.prepare(sql).all(...args),
  getFirstAsync: async (sql: string, args: SqliteParam[] = []) =>
    disk.prepare(sql).get(...args) ?? null,
  runAsync: async (sql: string, args: SqliteParam[] = []) =>
    disk.prepare(sql).run(...args),
  async withExclusiveTransactionAsync(task) {
    disk.exec("BEGIN");
    try {
      await task(db);
      disk.exec("COMMIT");
    } catch (error) {
      disk.exec("ROLLBACK");
      throw error;
    }
  },
};
mocks.open.mockResolvedValue(db);

const ownerId = "owner-1";
const walkthroughId = "walk-1";
const recordingId = "818d69cc-10d0-45bb-a47a-b447a52c26b4";
const sourcePath = "file:///cache/take.m4a";
const file = {
  localPath: "file:///documents/take.m4a",
  fileSizeBytes: 5_000,
  contentType: "audio/mp4" as const,
};
const startedAt = "2026-12-02T18:00:00.000Z";
const uploadId = `audio-upload:${recordingId}`;

beforeEach(async () => {
  await initializeLocalDatabase();
  disk.exec(
    "delete from audio_capture_intents; delete from audio_recordings; delete from audio_ranges; delete from outbox",
  );
  clearActiveRecordingId(recordingId);
  mocks.localPath.mockReset().mockResolvedValue(file.localPath);
  mocks.copy.mockReset().mockResolvedValue(file);
  mocks.inspect.mockReset().mockResolvedValue(file);
});

afterAll(() => disk.close());

function gate() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

function setupCapture() {
  let live = false;
  let duration = 12_000;
  let canRecord: boolean | undefined;
  let mediaServicesDidReset: boolean | undefined;
  const stop = vi.fn(async () => {
    live = false;
  });
  const prepareToRecordAsync = vi.fn(async () => {});
  const record = vi.fn((): void | Promise<void> => {
    live = true;
  });
  const recorder: ActiveRecordingRecorder & {
    prepareToRecordAsync: typeof prepareToRecordAsync;
    record: typeof record;
    stop: typeof stop;
  } = {
    uri: sourcePath,
    prepareToRecordAsync,
    record,
    stop,
    getStatus: () => ({
      isRecording: live,
      durationMillis: duration,
      ...(canRecord !== undefined ? { canRecord } : {}),
      ...(mediaServicesDidReset !== undefined ? { mediaServicesDidReset } : {}),
    }),
  };
  const controller = createActiveAudioCaptureController({
    createUuid: () => recordingId,
    now: () => Date.parse(startedAt),
    measureAudioFileDurationMs: async () => 12_000,
    journalProvisionalMasterAudioCapture,
    persistMasterAudioCapture,
    markActiveRecordingId,
    clearActiveRecordingId,
  });
  const start = () =>
    controller.start({
      ownerId,
      walkthroughId,
      recorder,
      platform: "ios",
      androidApiLevel: 0,
      requestMicrophonePermission: async () => ({ granted: true }),
      chooseBackgroundRecording: async () => true,
      requestNotificationPermission: async () => "granted",
      configureAudioMode: async () => {},
    });
  return {
    controller,
    recorder,
    start,
    isLive: () => live,
    setLive: (value: boolean) => {
      live = value;
    },
    setCanRecord: (value: boolean | undefined) => {
      canRecord = value;
    },
    setMediaServicesDidReset: (value: boolean | undefined) => {
      mediaServicesDidReset = value;
    },
    setDuration: (value: number) => {
      duration = value;
    },
  };
}

describe("PR #638 review findings — capture, recovery, and audio ranges", () => {
  it.each(["Back", "sign-out"])(
    "Finding 1: does not leave the old take recording when %s races recorder startup",
    async (exit) => {
      const { controller, recorder, start, isLive } = setupCapture();
      const prepare = gate();
      recorder.prepareToRecordAsync.mockImplementation(() => prepare.wait);

      const starting = start();
      await vi.waitFor(() =>
        expect(recorder.prepareToRecordAsync).toHaveBeenCalledOnce(),
      );

      let left = false;
      const leaving =
        exit === "Back"
          ? controller.handleBack(() => {
              left = true;
            })
          : controller.stopAndKeepIfRecording().then(() => {
              left = true;
            });

      await new Promise<void>((resolve) => setImmediate(resolve));
      const leftBeforeStart = left;

      prepare.release();
      await Promise.all([starting, leaving]);

      expect({ leftBeforeStart, micLiveAfterExit: isLive() }).toEqual({
        leftBeforeStart: false,
        micLiveAfterExit: false,
      });
      expect(recorder.record).not.toHaveBeenCalled();
    },
  );

  it("Finding 2: settles Back and keeps the live-recording recovery guard when native Stop rejects", async () => {
    const { controller, recorder, start, isLive } = setupCapture();
    await start();
    const nativeStop = gate();
    recorder.stop.mockImplementationOnce(async () => {
      await nativeStop.wait;
      throw new Error("Native stop rejected");
    });

    const stopping = controller.stopAndKeep().catch(() => "stop rejected");
    const backing = controller
      .handleBack(vi.fn())
      .then(() => "resolved", () => "rejected");

    nativeStop.release();
    await stopping;

    const back = await Promise.race([
      backing,
      new Promise<string>((resolve) => setImmediate(() => resolve("pending"))),
    ]);
    const recovery = await recoverMasterAudioCaptureIntents(ownerId, {
      measureDurationMs: async () => 12_000,
    });

    expect({
      backSettled: back !== "pending",
      micLive: isLive(),
      recoveryGuard: isActiveRecordingId(recordingId),
      recovery,
    }).toMatchObject({
      backSettled: true,
      micLive: true,
      recoveryGuard: true,
      recovery: { recovered: 0 },
    });
  });

  it("Finding 3: does not recreate a recovery intent when a late background checkpoint settles after Stop and sync", async () => {
    const { controller, start } = setupCapture();
    await start();

    const backgroundPath = gate();
    mocks.localPath.mockImplementationOnce(async () => {
      await backgroundPath.wait;
      return file.localPath;
    });

    const background = controller.handleAppStateChange("inactive");
    await vi.waitFor(() => expect(mocks.localPath).toHaveBeenCalledTimes(2));

    expect(await controller.stopAndKeep()).toMatchObject({
      result: { ok: true },
    });
    await markOutboxSynced(uploadId, {
      entity: "audioRecording",
      entityId: recordingId,
    });
    expect(await listOutboxOperations({ ownerId })).toHaveLength(0);

    backgroundPath.release();
    await background;

    const journal = (await listAudioCaptureIntents(ownerId)).map(
      (row) => row.id,
    );
    const recovery = await recoverMasterAudioCaptureIntents(ownerId);
    expect({
      journal,
      recovered: recovery.recovered,
      queue: (await listOutboxOperations({ ownerId })).map((row) => row.id),
    }).toEqual({ journal: [], recovered: 0, queue: [] });
  });

  it("Finding 5: clamps late photo audio ranges to the saved take duration and drops out-of-range ranges", async () => {
    const { controller, start } = setupCapture();
    await start();

    // Pending range completely past the 12s take (15s-30s) must be dropped on finalize.
    const pendingOutOfRangeId = await createAudioRange({
      id: "5c14f3d2-1234-4b56-89ab-cdef01234561",
      ownerId,
      walkthroughId,
      recordingId,
      mediaAssetId: "2a4e8c91-70f1-4c22-910b-8c2f86e44011",
      startMs: 15_000,
      endMs: 30_000,
    });
    expect(await listOutboxOperations({ ownerId })).toHaveLength(0);

    await controller.stopAndKeep();

    // Late range overlapping end of 12s take (8s-30s) must clamp to 8s-12s.
    const lateClampedId = await createAudioRange({
      id: "5c14f3d2-1234-4b56-89ab-cdef01234562",
      ownerId,
      walkthroughId,
      recordingId,
      mediaAssetId: "2a4e8c91-70f1-4c22-910b-8c2f86e44012",
      startMs: 8_000,
      endMs: 30_000,
    });

    // Late range completely past the 12s take (15s-30s) must be dropped.
    const lateOutOfRangeId = await createAudioRange({
      id: "5c14f3d2-1234-4b56-89ab-cdef01234563",
      ownerId,
      walkthroughId,
      recordingId,
      mediaAssetId: "2a4e8c91-70f1-4c22-910b-8c2f86e44013",
      startMs: 15_000,
      endMs: 30_000,
    });

    const queue = await listOutboxOperations({ ownerId });
    expect(queue.map((row) => row.id)).toEqual([
      uploadId,
      `audio-range:${lateClampedId}`,
    ]);
    expect(
      queue.find((row) => row.id === `audio-range:${pendingOutOfRangeId}`),
    ).toBeUndefined();
    expect(lateOutOfRangeId).toBeNull();

    const clampedPayload = JSON.parse(queue[1].payload);
    expect(clampedPayload).toMatchObject({
      recording_id: recordingId,
      start_ms: 8_000,
      end_ms: 12_000,
      duration_ms: 4_000,
    });

    const savedRanges = await listAudioRangesForRecording(recordingId, ownerId);
    expect(savedRanges.map((row) => row.id)).toEqual([lateClampedId]);
  });

  it("Finding 6: keeps a background-enabled take alive through a temporary OS pause, while a real stop still saves", async () => {
    const {
      controller,
      recorder,
      start,
      setLive,
      setCanRecord,
      setMediaServicesDidReset,
    } = setupCapture();
    await start();

    // Temporary OS pause on inactive: recorder reports isRecording=false while still resumable.
    setLive(false);
    expect(await controller.handleAppStateChange("inactive")).toBeNull();
    expect(recorder.stop).not.toHaveBeenCalled();
    expect(controller.getSnapshot().active).not.toBeNull();

    // Also stays alive when canRecord is explicitly true during a paused background state.
    setCanRecord(true);
    setMediaServicesDidReset(false);
    expect(await controller.handleAppStateChange("background")).toBeNull();
    expect(recorder.stop).not.toHaveBeenCalled();

    // Permanent OS stop (canRecord becomes false): saves the partial take.
    setCanRecord(false);
    const outcome = await controller.handleAppStateChange("background");
    expect(outcome).toMatchObject({ ok: true, durationMs: 12_000 });
    expect(recorder.stop).toHaveBeenCalledOnce();
  });

  it("Finding 7: re-measures a provisional audio file during recovery even when the checkpoint had a positive duration", async () => {
    const { controller, start, setDuration } = setupCapture();
    await start();
    setDuration(12_000);
    await controller.handleAppStateChange("background");

    // Simulate process restart with persisted SQLite rows and a longer 40s file on disk.
    clearActiveRecordingId(recordingId);
    const measure = vi.fn(async () => 40_000);

    expect(
      await recoverMasterAudioCaptureIntents(ownerId, {
        measureDurationMs: measure,
      }),
    ).toEqual({ recovered: 1, failed: 0 });

    expect(measure).toHaveBeenCalledWith(file.localPath);
    const [upload] = await listOutboxOperations({ ownerId });
    expect(JSON.parse(upload.payload).duration_ms).toBe(40_000);
  });
});

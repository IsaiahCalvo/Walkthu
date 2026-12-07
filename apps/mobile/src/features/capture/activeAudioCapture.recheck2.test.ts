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
  initializeLocalDatabase,
  listAudioCaptureIntents,
  listOutboxOperations,
} from "@/storage/localDatabase";
import {
  clearActiveRecordingId,
  isActiveRecordingId,
  journalProvisionalMasterAudioCapture,
  markActiveRecordingId,
  persistMasterAudioCapture,
} from "./masterAudioCapture";
import {
  createActiveAudioCaptureController,
  orphanedActiveTake,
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
// Codex recheck of PR 638 at 5ed153e2 (walkthru-638-codex-recheck.md).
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

describe("PR #638 Codex recheck 2", () => {
  it("Recheck finding 1: cancelling startup after Android prepares the recorder leaves it ready for the next take", async () => {
    const { controller, recorder, start, isLive } = setupCapture();
    // Expo Audio 58 on Android: prepare throws while a MediaRecorder is held,
    // and stop() releases it even when it never started.
    let prepared = false;
    const prepare = gate();
    recorder.prepareToRecordAsync.mockImplementation(async () => {
      if (prepared) throw new Error("AudioRecorderAlreadyPreparedException");
      await prepare.wait;
      prepared = true;
    });
    recorder.stop.mockImplementation(async () => {
      const wasLive = isLive();
      prepared = false;
      if (!wasLive) throw new Error("stop called before start");
    });
    recorder.record.mockImplementation(() => {
      if (!prepared) throw new Error("not prepared");
    });

    const first = start();
    await vi.waitFor(() => expect(recorder.prepareToRecordAsync).toHaveBeenCalledOnce());
    const back = controller.handleBack(vi.fn());
    prepare.release();
    await Promise.all([first, back]);
    expect(recorder.record).not.toHaveBeenCalled();

    const second = await start();
    expect(second).toMatchObject({ executed: true, result: { ok: true } });
    expect(recorder.record).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().active).not.toBeNull();
  });

  it("Recheck finding 3: a Stop that ends the take and then rejects still saves it out of cache and queues its upload", async () => {
    const { controller, recorder, start, setLive } = setupCapture();
    await start();
    recorder.stop.mockImplementationOnce(async () => {
      setLive(false);
      throw new Error("Native stop rejected after finishing");
    });

    const stopped = await controller.stopAndKeep();

    expect(stopped).toMatchObject({
      executed: true,
      result: { ok: true, capture: { recordingId, localPath: file.localPath }, durationMs: 12_000 },
    });
    expect(mocks.copy).toHaveBeenCalledWith(
      expect.objectContaining({ recordingId, sourceUri: sourcePath }),
    );
    expect((await listOutboxOperations({ ownerId })).map((row) => row.id)).toContain(uploadId);
    expect(await listAudioCaptureIntents(ownerId)).toEqual([]);
    expect(isActiveRecordingId(recordingId)).toBe(false);
    expect(controller.getSnapshot().active).toBeNull();
  });

  it("Recheck finding 2: a sign-out during a failing Stop retries once, and a take still on stays visible app-wide", async () => {
    const { controller, recorder, start, isLive } = setupCapture();
    await start();
    recorder.stop.mockImplementation(async () => {
      throw new Error("Native stop rejected");
    });

    const ended = await controller.endTakeForPrincipalChange();
    expect(recorder.stop).toHaveBeenCalledTimes(2);
    expect(ended).toMatchObject({ stillLive: true, result: { ok: false, reason: "stop_failed" } });
    expect(isLive()).toBe(true);

    // After sign-out no screen shows a Stop for this take, so the app-wide bar must.
    expect(orphanedActiveTake(controller.getSnapshot())?.recordingId).toBe(recordingId);
  });

  it("Recheck finding 2: a sign-out whose retry succeeds saves the take and leaves nothing on", async () => {
    const { controller, recorder, start, setLive } = setupCapture();
    await start();
    recorder.stop
      .mockImplementationOnce(async () => {
        throw new Error("Native stop rejected");
      })
      .mockImplementationOnce(async () => {
        setLive(false);
      });

    const ended = await controller.endTakeForPrincipalChange();
    expect(ended).toMatchObject({ stillLive: false, result: { ok: true } });
    expect((await listOutboxOperations({ ownerId })).map((row) => row.id)).toContain(uploadId);
    expect(orphanedActiveTake(controller.getSnapshot())).toBeNull();
  });
});

describe("PR #638 Codex recheck 3", () => {
  it("shows the Stop bar exactly while no screen shows its own Stop for the live take", async () => {
    const { controller, start } = setupCapture();
    await start();
    // Nobody claims it: another walk, the camera, or the signed-out screen.
    expect(orphanedActiveTake(controller.getSnapshot())?.recordingId).toBe(recordingId);

    // The owning capture screen shows its Stop pill.
    const release = controller.claimStopControl(recordingId);
    expect(orphanedActiveTake(controller.getSnapshot())).toBeNull();

    // A second mount (remount race) keeps it claimed until both let go.
    const releaseAgain = controller.claimStopControl(recordingId);
    release();
    release();
    expect(orphanedActiveTake(controller.getSnapshot())).toBeNull();
    releaseAgain();
    expect(orphanedActiveTake(controller.getSnapshot())?.recordingId).toBe(recordingId);

    // A claim for some other take does not hide this one.
    const releaseOther = controller.claimStopControl("another-take");
    expect(orphanedActiveTake(controller.getSnapshot())?.recordingId).toBe(recordingId);
    releaseOther();
  });

  it("keeps a confirmed-finished take when a later status read throws", async () => {
    const { controller, recorder, start, setLive } = setupCapture();
    await start();
    const realStatus = recorder.getStatus;
    let reads = 0;
    recorder.stop.mockImplementationOnce(async () => {
      setLive(false);
      // After Stop: the first read confirms the end, the next one throws.
      recorder.getStatus = () => {
        reads += 1;
        if (reads === 1) return realStatus();
        throw new Error("status unavailable");
      };
      throw new Error("Native stop rejected after finishing");
    });

    const stopped = await controller.stopAndKeep();

    expect(stopped).toMatchObject({
      executed: true,
      result: { ok: true, capture: { recordingId, localPath: file.localPath }, durationMs: 12_000 },
    });
    expect(mocks.copy).toHaveBeenCalledWith(
      expect.objectContaining({ recordingId, sourceUri: sourcePath }),
    );
    expect((await listOutboxOperations({ ownerId })).map((row) => row.id)).toContain(uploadId);
    expect(await listAudioCaptureIntents(ownerId)).toEqual([]);
    expect(controller.getSnapshot().active).toBeNull();
  });
});

describe("Walkthru #903: status reads around Stop", () => {
  it("still stops and keeps the take when the status read before Stop throws", async () => {
    const { controller, recorder, start, isLive } = setupCapture();
    await start();
    const realStatus = recorder.getStatus;
    let reads = 0;
    recorder.getStatus = () => {
      reads += 1;
      if (reads === 1) throw new Error("status unavailable");
      return realStatus();
    };

    const stopped = await controller.stopAndKeep();

    expect(recorder.stop).toHaveBeenCalledTimes(1);
    expect(isLive()).toBe(false);
    expect(stopped).toMatchObject({
      executed: true,
      result: { ok: true, capture: { recordingId, localPath: file.localPath }, durationMs: 12_000 },
    });
    expect((await listOutboxOperations({ ownerId })).map((row) => row.id)).toContain(uploadId);
    expect(isActiveRecordingId(recordingId)).toBe(false);
    expect(controller.getSnapshot().active).toBeNull();
  });

  it("says the file will be looked for again when a clean Stop cannot read the file path", async () => {
    const { controller, recorder, start } = setupCapture();
    await start();
    recorder.stop.mockImplementationOnce(async () => {
      Object.defineProperty(recorder, "uri", {
        configurable: true,
        get() {
          throw new Error("uri unavailable");
        },
      });
    });

    const stopped = await controller.stopAndKeep();

    expect(stopped).toMatchObject({ executed: true, result: { ok: false, reason: "missing_uri" } });
    const alert = stopped.executed && !stopped.result.ok ? stopped.result.alert : undefined;
    expect(alert).toMatch(/look for it again/);
    // The provisional record stays so the next sync can save the take.
    expect((await listAudioCaptureIntents(ownerId)).map((row) => row.id)).toContain(recordingId);
    expect(isActiveRecordingId(recordingId)).toBe(false);
  });
});

// @vitest-environment jsdom

// #597: two screens' Stops saved the same take id, and the later save
// replaced the earlier bytes, so a long take could be lost to a short one.

import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/audio-actions", () => ({
  endWalkthroughRecordingAction: vi.fn(),
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));

import {
  flushPendingRecordings,
  keepPendingRecording,
  listPendingRecordings,
  type PendingRecordingsEnv,
} from "./pending-recordings";

function record(id: string, overrides: Record<string, unknown> = {}) {
  return {
    recordingId: id,
    walkthroughId: "walk-1",
    blob: new Blob(["sound"], { type: "audio/webm" }),
    mimeType: "audio/webm",
    startedAt: "2026-11-17T01:00:00.000Z",
    endedAt: "2026-11-17T01:10:00.000Z",
    needsEnd: false,
    durationMs: 600_000,
    ...overrides,
  };
}

function setup(overrides: Partial<PendingRecordingsEnv> = {}) {
  const endRecording = vi.fn();
  const upload = vi.fn();
  const env: PendingRecordingsEnv = {
    indexedDb: new IDBFactory(),
    endRecording,
    upload,
    ...overrides,
  };
  return { env, endRecording, upload };
}

describe("two copies of one take on this device (#597)", () => {
  it("keeps the longer copy when a shorter one is saved after it", async () => {
    const { env } = setup();
    const long = new Blob(["fifteen minutes of sound"], { type: "audio/webm" });
    const short = new Blob(["short"], { type: "audio/webm" });
    expect(await keepPendingRecording(record("a", { blob: long }), env)).toBe(true);
    expect(await keepPendingRecording(record("a", { blob: short }), env)).toBe(true);

    const [kept] = await listPendingRecordings("walk-1", env);
    expect(kept?.blob.size).toBe(long.size);
  });

  it("still takes a longer copy, and updates to the same copy", async () => {
    const { env } = setup();
    await keepPendingRecording(record("a", { blob: new Blob(["short"]) }), env);
    await keepPendingRecording(record("a", { blob: new Blob(["a longer take"]) }), env);
    await keepPendingRecording(record("a", { blob: new Blob(["a longer take"]), refusedReason: "Nope." }), env);

    const [kept] = await listPendingRecordings("walk-1", env);
    expect(kept?.blob.size).toBe("a longer take".length);
    expect(kept?.refusedReason).toBe("Nope.");
  });
});

describe("flushing a take while another screen recovers it", () => {
  const long = new Blob(["the full recovered take"], { type: "audio/webm" });
  const sent = { ok: true, storagePath: "rec/a.webm", sizeBytes: 5, mimeType: "audio/webm" };

  it("re-reads the longer take before starting the upload", async () => {
    const { env, upload, endRecording } = setup();
    await keepPendingRecording(record("a", { needsEnd: true }), env);
    endRecording.mockImplementation(async () => {
      await keepPendingRecording(record("a", { blob: long }), env);
      return { ok: true, durationMs: 600_000 };
    });
    upload.mockResolvedValue(sent);

    expect(await flushPendingRecordings("walk-1", env)).toHaveLength(1);
    expect(upload).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ blob: expect.objectContaining({ size: long.size }) }));
    expect(await listPendingRecordings("walk-1", env)).toEqual([]);
  });

  it("keeps the longer take when it arrives during upload", async () => {
    const { env, upload } = setup();
    await keepPendingRecording(record("a"), env);
    upload.mockImplementation(async () => {
      await keepPendingRecording(record("a", { blob: long }), env);
      return sent;
    });

    expect(await flushPendingRecordings("walk-1", env)).toHaveLength(1);
    expect(await listPendingRecordings("walk-1", env)).toEqual([
      expect.objectContaining({ blob: expect.objectContaining({ size: long.size }) }),
    ]);
  });
});

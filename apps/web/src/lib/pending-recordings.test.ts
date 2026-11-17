// @vitest-environment jsdom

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

describe("recordings kept on this device (KAL-684)", () => {
  it("keeps a recording and lists it for its walkthrough only", async () => {
    const { env } = setup();
    expect(await keepPendingRecording(record("a"), env)).toBe(true);
    expect(await keepPendingRecording(record("b", { walkthroughId: "walk-2" }), env)).toBe(true);
    const kept = await listPendingRecordings("walk-1", env);
    expect(kept.map((r) => r.recordingId)).toEqual(["a"]);
    expect(kept[0].blob.size).toBe(5);
  });

  it("says when the device can't keep it", async () => {
    expect(await keepPendingRecording(record("a"), { indexedDb: null })).toBe(false);
  });

  it("ends the row with Stop's time, uploads, then forgets the local copy", async () => {
    const { env, endRecording, upload } = setup();
    await keepPendingRecording(record("a", { needsEnd: true, durationMs: null }), env);
    endRecording.mockResolvedValue({ ok: true, durationMs: 590_000 });
    upload.mockResolvedValue({ ok: true, storagePath: "rec/a.webm", sizeBytes: 5, mimeType: "audio/webm" });

    const uploaded = await flushPendingRecordings("walk-1", env);

    expect(endRecording).toHaveBeenCalledWith({
      recordingId: "a",
      endedAt: "2026-11-17T01:10:00.000Z",
    });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(uploaded).toEqual([
      expect.objectContaining({ recordingId: "a", storagePath: "rec/a.webm", durationMs: 590_000 }),
    ]);
    expect(await listPendingRecordings("walk-1", env)).toEqual([]);
  });

  it("keeps everything when still offline, and stops at the first failure", async () => {
    const { env, endRecording, upload } = setup();
    await keepPendingRecording(record("a", { savedAt: 1 }), env);
    await keepPendingRecording(record("b", { savedAt: 2 }), env);
    upload.mockResolvedValue({ ok: false, reason: "Couldn't reach the server.", retryable: true });

    expect(await flushPendingRecordings("walk-1", env)).toEqual([]);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(endRecording).not.toHaveBeenCalled();
    expect((await listPendingRecordings("walk-1", env)).map((r) => r.recordingId)).toEqual(["a", "b"]);
  });

  it("an end that can't reach the server keeps the recording as it was", async () => {
    const { env, endRecording, upload } = setup();
    await keepPendingRecording(record("a", { needsEnd: true }), env);
    endRecording.mockRejectedValue(new Error("Failed to fetch"));

    expect(await flushPendingRecordings("walk-1", env)).toEqual([]);
    expect(upload).not.toHaveBeenCalled();
    const [kept] = await listPendingRecordings("walk-1", env);
    expect(kept.needsEnd).toBe(true);
    expect(kept.refusedReason ?? null).toBe(null);
  });

  it("a refusal keeps the audio with its reason and is not retried by itself", async () => {
    const { env, upload } = setup();
    await keepPendingRecording(record("a", { savedAt: 1 }), env);
    await keepPendingRecording(record("b", { savedAt: 2 }), env);
    upload
      .mockResolvedValueOnce({ ok: false, reason: "Audio too large (max 100 MB).", retryable: false })
      .mockResolvedValueOnce({ ok: true, storagePath: "rec/b.webm", sizeBytes: 5, mimeType: "audio/webm" });

    const uploaded = await flushPendingRecordings("walk-1", env);
    expect(uploaded.map((u) => u.recordingId)).toEqual(["b"]);
    const kept = await listPendingRecordings("walk-1", env);
    expect(kept.map((r) => [r.recordingId, r.refusedReason])).toEqual([
      ["a", "Audio too large (max 100 MB)."],
    ]);

    upload.mockClear();
    await flushPendingRecordings("walk-1", env);
    expect(upload).not.toHaveBeenCalled();
  });
});

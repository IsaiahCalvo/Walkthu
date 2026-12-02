// @vitest-environment jsdom

import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/audio-actions", () => ({
  endWalkthroughRecordingAction: vi.fn(),
  saveOfflineRecordingAction: vi.fn(),
}));

import { flushPendingRecordings, keepPendingRecording, listPendingRecordings } from "./pending-recordings";

const take = {
  recordingId: "33333333-3333-4333-8333-333333333333",
  walkthroughId: "walk-1",
  blob: new Blob(["sound"], { type: "audio/webm" }),
  mimeType: "audio/webm",
  startedAt: "2026-12-02T01:00:00.000Z",
  endedAt: "2026-12-02T01:05:00.000Z",
  needsEnd: false,
  create: { pausedDurationMs: 30_000 },
  durationMs: null,
};

// #571: a take started with no connection has no row; it gets one, already
// ended, before it uploads.
describe("a take recorded with no connection", () => {
  it("adds its row, then uploads, and never ends it a second time", async () => {
    const createRecording = vi.fn().mockResolvedValue({ ok: true, durationMs: 270_000 });
    const endRecording = vi.fn();
    const upload = vi.fn().mockResolvedValue({ ok: true, storagePath: "w/a.webm" });
    const env = { indexedDb: new IDBFactory(), createRecording, endRecording, upload };
    await keepPendingRecording(take, env);

    const uploaded = await flushPendingRecordings("walk-1", env);
    expect(createRecording).toHaveBeenCalledWith({
      walkthroughId: "walk-1",
      recordingId: take.recordingId,
      startedAt: take.startedAt,
      endedAt: take.endedAt,
      pausedDurationMs: 30_000,
    });
    expect(endRecording).not.toHaveBeenCalled();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(uploaded).toEqual([expect.objectContaining({ recordingId: take.recordingId, durationMs: 270_000 })]);
    expect(await listPendingRecordings("walk-1", env)).toEqual([]);
  });

  it("waits for the connection when the row can't be added yet", async () => {
    const createRecording = vi.fn().mockRejectedValue(new Error("offline"));
    const upload = vi.fn();
    const env = { indexedDb: new IDBFactory(), createRecording, upload };
    await keepPendingRecording(take, env);
    expect(await flushPendingRecordings("walk-1", env)).toEqual([]);
    expect(upload).not.toHaveBeenCalled();
    const kept = await listPendingRecordings("walk-1", env);
    expect(kept[0]).toMatchObject({ create: { pausedDurationMs: 30_000 }, refusedReason: null });
  });
});

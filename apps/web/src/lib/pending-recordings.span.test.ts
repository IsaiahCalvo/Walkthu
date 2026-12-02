import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import {
  flushPendingRecordings,
  keepPendingRecording,
  type PendingRecordingsEnv,
} from "./pending-recordings";

// Codex on PR 606: a take kept after a slow Start ends with the device's span.
describe("a slow-start take ended by the outbox", () => {
  it("sends the device's span with the end", async () => {
    const endRecording = vi.fn().mockResolvedValue({ ok: true, durationMs: 4_620 });
    const upload = vi.fn().mockResolvedValue({ ok: true, storagePath: "rec/take-1.webm", sizeBytes: 5, mimeType: "audio/webm" });
    const env: PendingRecordingsEnv = { indexedDb: new IDBFactory(), endRecording, upload };
    await keepPendingRecording(
      {
        recordingId: "take-1",
        walkthroughId: "walk-1",
        blob: new Blob(["sound"], { type: "audio/webm" }),
        mimeType: "audio/webm",
        startedAt: "2026-12-02T10:00:00.000Z",
        endedAt: "2026-12-02T10:00:04.620Z",
        needsEnd: true,
        spanMs: 4_620,
        durationMs: null,
      },
      env,
    );

    await flushPendingRecordings("walk-1", env);

    expect(endRecording).toHaveBeenCalledWith({
      recordingId: "take-1",
      endedAt: "2026-12-02T10:00:04.620Z",
      spanMs: 4_620,
    });
  });
});

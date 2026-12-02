// @vitest-environment jsdom

// #598: a recording refused before the fix (a server hiccup stored as for
// good) gets "Try again", which puts it back in line.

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
  PENDING_RECORDINGS_RETRY_EVENT,
  retryRefusedPendingRecording,
  type PendingRecordingsEnv,
} from "./pending-recordings";

describe("Try again on a refused recording", () => {
  it("clears the refusal, asks for a retry, and the next flush uploads it", async () => {
    const upload = vi.fn().mockResolvedValue({ ok: true, storagePath: "rec/a.webm", sizeBytes: 5, mimeType: "audio/webm" });
    const env: PendingRecordingsEnv = { indexedDb: new IDBFactory(), endRecording: vi.fn(), upload };
    await keepPendingRecording(
      {
        recordingId: "a",
        walkthroughId: "walk-1",
        blob: new Blob(["sound"], { type: "audio/webm" }),
        mimeType: "audio/webm",
        startedAt: "2026-12-02T10:00:00.000Z",
        endedAt: "2026-12-02T10:10:00.000Z",
        needsEnd: false,
        durationMs: 600_000,
        refusedReason: "Audio upload could not be finalized.",
      },
      env,
    );
    const retried = vi.fn();
    window.addEventListener(PENDING_RECORDINGS_RETRY_EVENT, retried);

    await retryRefusedPendingRecording("a", env);

    expect(retried).toHaveBeenCalledTimes(1);
    expect((await listPendingRecordings("walk-1", env))[0]?.refusedReason).toBeNull();
    const uploaded = await flushPendingRecordings("walk-1", env);
    expect(uploaded.map((u) => u.recordingId)).toEqual(["a"]);
    window.removeEventListener(PENDING_RECORDINGS_RETRY_EVENT, retried);
  });
});

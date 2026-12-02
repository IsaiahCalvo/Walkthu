// @vitest-environment jsdom

// Codex on PR 603 (#571): a take paused while offline and stopped offline was
// ended by the outbox before the retried Pause reached the server, so the
// pause was stored as recorded time. The device's paused total now rides
// with the end. And once a kept take uploads, the page hears about it, so the
// "saved on this device" note can go (#598).

import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/audio-actions", () => ({
  endWalkthroughRecordingAction: vi.fn(),
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));

import { withDevicePausedMs } from "./end-walkthrough-recording";
import { PENDING_RECORDING_UPLOADED_EVENT } from "./pending-recording-events";
import {
  flushPendingRecordings,
  keepPendingRecording,
  type PendingRecordingsEnv,
} from "./pending-recordings";

function keptTake(extra: Record<string, unknown>) {
  return {
    recordingId: "take-1",
    walkthroughId: "walk-1",
    blob: new Blob(["sound"], { type: "audio/webm" }),
    mimeType: "audio/webm",
    startedAt: "2026-12-02T10:00:00.000Z",
    endedAt: "2026-12-02T10:00:07.400Z",
    needsEnd: true,
    durationMs: null,
    ...extra,
  };
}

describe("an offline pause on a take ended by the outbox", () => {
  it("sends the device's paused total with the end", async () => {
    const endRecording = vi.fn().mockResolvedValue({ ok: true, durationMs: 2_900 });
    const upload = vi.fn().mockResolvedValue({ ok: true, storagePath: "rec/take-1.webm", sizeBytes: 5, mimeType: "audio/webm" });
    const env: PendingRecordingsEnv = { indexedDb: new IDBFactory(), endRecording, upload };
    await keepPendingRecording(keptTake({ pausedDurationMs: 4_500 }), env);

    await flushPendingRecordings("walk-1", env);

    expect(endRecording).toHaveBeenCalledWith({
      recordingId: "take-1",
      endedAt: "2026-12-02T10:00:07.400Z",
      pausedDurationMs: 4_500,
    });
  });

  it("leaves the end as it was for a take with no pauses", async () => {
    const endRecording = vi.fn().mockResolvedValue({ ok: true, durationMs: 7_400 });
    const upload = vi.fn().mockResolvedValue({ ok: true, storagePath: "rec/take-1.webm", sizeBytes: 5, mimeType: "audio/webm" });
    const env: PendingRecordingsEnv = { indexedDb: new IDBFactory(), endRecording, upload };
    await keepPendingRecording(keptTake({}), env);

    await flushPendingRecordings("walk-1", env);

    expect(endRecording.mock.calls[0]?.[0]).not.toHaveProperty("pausedDurationMs");
  });

  it("tells the page when a kept take has uploaded", async () => {
    const env: PendingRecordingsEnv = {
      indexedDb: new IDBFactory(),
      endRecording: vi.fn().mockResolvedValue({ ok: true, durationMs: 7_400 }),
      upload: vi.fn().mockResolvedValue({ ok: true, storagePath: "rec/take-1.webm", sizeBytes: 5, mimeType: "audio/webm" }),
    };
    await keepPendingRecording(keptTake({}), env);
    const heard: string[] = [];
    const listener = (event: Event) =>
      heard.push((event as CustomEvent<{ recordingId: string }>).detail.recordingId);
    window.addEventListener(PENDING_RECORDING_UPLOADED_EVENT, listener);

    await flushPendingRecordings("walk-1", env);

    window.removeEventListener(PENDING_RECORDING_UPLOADED_EVENT, listener);
    expect(heard).toEqual(["take-1"]);
  });
});

describe("the paused total the end keeps", () => {
  it("takes the device's total when the server missed a pause", () => {
    expect(withDevicePausedMs({ serverPausedMs: 0, devicePausedMs: 4_500, spanMs: 7_400 })).toBe(4_500);
  });

  it("keeps the server's total when it is larger or the device sent none", () => {
    expect(withDevicePausedMs({ serverPausedMs: 5_000, devicePausedMs: 4_500, spanMs: 7_400 })).toBe(5_000);
    expect(withDevicePausedMs({ serverPausedMs: 1_000, devicePausedMs: undefined, spanMs: 7_400 })).toBe(1_000);
  });

  it("never counts more paused time than the take's span", () => {
    expect(withDevicePausedMs({ serverPausedMs: 0, devicePausedMs: 60_000, spanMs: 7_400 })).toBe(7_400);
    expect(withDevicePausedMs({ serverPausedMs: 0, devicePausedMs: Number.NaN, spanMs: 7_400 })).toBe(0);
  });
});

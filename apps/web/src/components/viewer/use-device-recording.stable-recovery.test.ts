// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  endWalkthroughRecordingAction,
  saveOfflineRecordingAction,
  startWalkthroughRecordingAction,
} from "@/app/actions/audio-actions";
import {
  listOtherDeviceRecordingsAction,
  saveRecordingDeviceTraceAction,
  startDeviceRecordingAction,
} from "@/app/actions/multi-device-recording-actions";
import {
  flushPendingRecordings,
  listPendingRecordings,
  PENDING_RECORDINGS_RETRY_EVENT,
} from "@/lib/pending-recordings";
import { LIVE_TAKE_GRACE_MS, listChunkTakes, readTakeAudio } from "@/lib/recording-chunk-store";
import { uploadWalkthroughRecording } from "@/lib/walkthrough-audio";
import { useDeviceRecording } from "./use-device-recording";

// Multi-device recording is on by default now. This file pins the one-device
// path, so it turns that flag off.
beforeEach(() => window.localStorage.setItem("walkthrough.flag.multi-device-recording", "0"));
afterEach(() => window.localStorage.removeItem("walkthrough.flag.multi-device-recording"));

vi.mock("@/app/actions/audio-actions", () => ({
  endWalkthroughRecordingAction: vi.fn(),
  saveOfflineRecordingAction: vi.fn(),
  startWalkthroughRecordingAction: vi.fn(),
}));
vi.mock("@/app/actions/multi-device-recording-actions", () => ({
  listOtherDeviceRecordingsAction: vi.fn(),
  saveRecordingDeviceTraceAction: vi.fn(),
  startDeviceRecordingAction: vi.fn(),
}));
vi.mock("@/lib/walkthrough-audio", () => ({ uploadWalkthroughRecording: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("uploads one recovered offline take after a quick tab reopen on stable (#627)", async () => {
  vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "stable");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.mocked(startWalkthroughRecordingAction).mockRejectedValue(new Error("offline"));
  vi.mocked(saveOfflineRecordingAction).mockResolvedValue({ ok: true, durationMs: 5_000 });
  vi.mocked(uploadWalkthroughRecording).mockResolvedValue({
    ok: true,
    storagePath: "walk/take.webm",
    sizeBytes: 5,
    mimeType: "audio/webm",
  });

  const walkthroughId = "walk";
  const recordingId = "take";
  const startedAt = new Date(Date.now() - 5_000).toISOString();
  const original = renderHook(() => useDeviceRecording(walkthroughId, true));
  expect(original.result.current.enabled).toBe(false);
  await expect(original.result.current.start()).resolves.toMatchObject({ ok: false, offline: true });
  const onChunk = await original.result.current.beginTake({
    recordingId,
    startedAt,
    mimeType: "audio/webm",
    context: null,
    source: null,
    offline: true,
  });
  expect(onChunk).toBeTypeOf("function");
  onChunk?.(new Blob(["sound"], { type: "audio/webm" }), 0);
  await waitFor(async () => expect(await readTakeAudio(recordingId)).toHaveProperty("size", 5));
  const [stored] = await listChunkTakes(walkthroughId);
  original.unmount();
  expect(await listPendingRecordings(walkthroughId)).toEqual([]);

  const timer = vi.spyOn(window, "setTimeout");
  const retryUpload = vi.fn(() => flushPendingRecordings(walkthroughId));
  window.addEventListener(PENDING_RECORDINGS_RETRY_EVENT, retryUpload);
  try {
    const reopened = renderHook(() => useDeviceRecording(walkthroughId, true));
    await waitFor(() => expect(timer).toHaveBeenCalledWith(expect.any(Function), LIVE_TAKE_GRACE_MS + 1));
    expect(await listPendingRecordings(walkthroughId)).toEqual([]);

    const [recover] = timer.mock.calls.find(([, delay]) => delay === LIVE_TAKE_GRACE_MS + 1)!;
    vi.spyOn(Date, "now").mockReturnValue(stored.updatedAt + LIVE_TAKE_GRACE_MS + 1);
    if (typeof recover === "function") recover();

    await waitFor(() => expect(retryUpload).toHaveBeenCalledTimes(1));
    await expect(retryUpload.mock.results[0].value).resolves.toEqual([
      expect.objectContaining({ recordingId, storagePath: "walk/take.webm" }),
    ]);
    expect(saveOfflineRecordingAction).toHaveBeenCalledOnce();
    expect(saveOfflineRecordingAction).toHaveBeenCalledWith({
      walkthroughId,
      recordingId,
      startedAt,
      endedAt: new Date(stored.updatedAt).toISOString(),
      pausedDurationMs: 0,
    });
    expect(endWalkthroughRecordingAction).not.toHaveBeenCalled();
    expect(await listChunkTakes(walkthroughId)).toEqual([]);
    expect(await flushPendingRecordings(walkthroughId)).toEqual([]);
    expect(uploadWalkthroughRecording).toHaveBeenCalledOnce();
    expect(startDeviceRecordingAction).not.toHaveBeenCalled();
    expect(listOtherDeviceRecordingsAction).not.toHaveBeenCalled();
    expect(saveRecordingDeviceTraceAction).not.toHaveBeenCalled();
    reopened.unmount();
  } finally {
    window.removeEventListener(PENDING_RECORDINGS_RETRY_EVENT, retryUpload);
  }
});

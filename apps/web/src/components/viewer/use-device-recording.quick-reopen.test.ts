// @vitest-environment jsdom

// #913: with multi-device recording on, a take from a tab that closed was
// skipped when the walk reopened within 30 s, and nothing looked at it again
// until a later open. A quick reopen now retries once, as the one-device
// path does.

import { renderHook, waitFor } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, expect, it, vi } from "vitest";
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

it("uploads a closed tab's take after a quick reopen with multi-device recording on (#913)", async () => {
  vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "stable");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.mocked(listOtherDeviceRecordingsAction).mockResolvedValue({ ok: true, otherDevices: [] });
  vi.mocked(startDeviceRecordingAction).mockRejectedValue(new Error("offline"));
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
  // On by default now: no local override.
  expect(original.result.current.enabled).toBe(true);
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
    expect(endWalkthroughRecordingAction).not.toHaveBeenCalled();
    expect(startWalkthroughRecordingAction).not.toHaveBeenCalled();
    expect(saveRecordingDeviceTraceAction).not.toHaveBeenCalled();
    expect(await listChunkTakes(walkthroughId)).toEqual([]);
    reopened.unmount();
  } finally {
    window.removeEventListener(PENDING_RECORDINGS_RETRY_EVENT, retryUpload);
  }
});

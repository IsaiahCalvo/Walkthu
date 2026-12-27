// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listPendingRecordings } from "@/lib/pending-recordings";
import { appendTakeChunk, listChunkTakes, saveChunkTake } from "@/lib/recording-chunk-store";
import { useDeviceRecording } from "./use-device-recording";

vi.mock("@/app/actions/audio-actions", () => ({
  endWalkthroughRecordingAction: vi.fn(),
  saveOfflineRecordingAction: vi.fn(),
  startWalkthroughRecordingAction: vi.fn(),
}));
vi.mock("@/app/actions/multi-device-recording-actions", () => ({
  listOtherDeviceRecordingsAction: vi.fn(async () => ({ ok: true, otherDevices: [] })),
  saveRecordingDeviceTraceAction: vi.fn(async () => ({ ok: true })),
  startDeviceRecordingAction: vi.fn(),
}));
vi.mock("@/lib/walkthrough-audio", () => ({ uploadWalkthroughRecording: vi.fn() }));

async function takeWrittenJustNow() {
  await saveChunkTake({
    recordingId: "take",
    walkthroughId: "walk",
    startedAt: new Date(Date.now() - 5_000).toISOString(),
    mimeType: "audio/webm",
    pauseSpans: [],
    levelProfile: null,
    updatedAt: Date.now(),
  });
  await appendTakeChunk({ recordingId: "take", seq: 0, blob: new Blob(["sound"]) });
}
const holdLock = (names: string[]) =>
  vi.stubGlobal("navigator", {
    ...window.navigator,
    locks: { query: async () => ({ held: names.map((name) => ({ name })), pending: [] }) },
  });

beforeEach(() => vi.stubGlobal("indexedDB", new IDBFactory()));
afterEach(() => vi.unstubAllGlobals());

it("brings the sound back at once after a reload: no tab is recording", async () => {
  holdLock([]);
  await takeWrittenJustNow();
  const { unmount } = renderHook(() => useDeviceRecording("walk", true));
  await waitFor(async () => expect(await listPendingRecordings("walk")).toHaveLength(1));
  expect(await listChunkTakes("walk")).toEqual([]);
  unmount();
});

it("leaves a take alone while another tab still records it", async () => {
  holdLock(["walkthru-recording:walk"]);
  await takeWrittenJustNow();
  const { unmount } = renderHook(() => useDeviceRecording("walk", true));
  await new Promise((done) => setTimeout(done, 100));
  expect(await listPendingRecordings("walk")).toEqual([]);
  expect(await listChunkTakes("walk")).toHaveLength(1);
  unmount();
});

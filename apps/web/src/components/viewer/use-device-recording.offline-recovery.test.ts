// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChunkTake } from "@/lib/recording-chunk-store";

const mocks = vi.hoisted(() => ({
  keep: vi.fn(),
  list: vi.fn(),
  retry: vi.fn(),
  takes: vi.fn(),
  audio: vi.fn(),
  saveTake: vi.fn(),
  dropTake: vi.fn(),
  trace: vi.fn(),
}));

vi.mock("@/app/actions/audio-actions", () => ({
  startWalkthroughRecordingAction: vi.fn(),
}));
vi.mock("@/app/actions/multi-device-recording-actions", () => ({
  listOtherDeviceRecordingsAction: vi.fn(async () => ({ ok: true, otherDevices: [] })),
  saveRecordingDeviceTraceAction: mocks.trace,
  startDeviceRecordingAction: vi.fn(),
}));
vi.mock("@/lib/level-meter", () => ({ startLevelMeter: vi.fn() }));
vi.mock("@/lib/pending-recordings", () => ({
  keepPendingRecording: mocks.keep,
  listPendingRecordings: mocks.list,
  requestPendingRecordingsRetry: mocks.retry,
}));
vi.mock("@/lib/recording-chunk-store", () => ({
  abandonedTakes: (takes: ChunkTake[]) => takes,
  appendTakeChunk: vi.fn(),
  dropChunkTake: mocks.dropTake,
  listChunkTakes: mocks.takes,
  readTakeAudio: mocks.audio,
  saveChunkTake: mocks.saveTake,
}));
vi.mock("@/lib/recording-device", () => ({
  recordingDevice: () => ({ id: "device-1", label: "Chrome on Mac" }),
}));
vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: () => true }));

import { useDeviceRecording } from "./use-device-recording";

const WALK = "11111111-1111-4111-8111-111111111111";
const TAKE = "22222222-2222-4222-8222-222222222222";

function take(extra: Partial<ChunkTake> = {}): ChunkTake {
  return {
    recordingId: TAKE,
    walkthroughId: WALK,
    startedAt: "2026-12-02T10:00:00.000Z",
    mimeType: "audio/webm",
    pauseSpans: [
      { offsetMs: 1_000, ms: 2_000 },
      { offsetMs: 5_000, ms: 500 },
    ],
    levelProfile: null,
    updatedAt: Date.parse("2026-12-02T10:05:00.000Z"),
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.keep.mockResolvedValue(true);
  mocks.list.mockResolvedValue([]);
  mocks.audio.mockResolvedValue(new Blob(["sound"], { type: "audio/webm" }));
  mocks.trace.mockResolvedValue({ ok: false, reason: "Recording not found." });
  mocks.saveTake.mockResolvedValue(undefined);
  mocks.dropTake.mockResolvedValue(undefined);
});

// #627: a take started offline was recovered with "end it" and no row to
// end, so it failed with "Recording not found" on every try.
describe("recovering a take a dead tab left behind", () => {
  it("has the outbox add the row of a take that started offline", async () => {
    mocks.takes.mockResolvedValue([take({ offline: true })]);
    renderHook(() => useDeviceRecording(WALK, true));

    await waitFor(() => expect(mocks.keep).toHaveBeenCalled());
    expect(mocks.keep).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: TAKE,
        needsEnd: false,
        create: { pausedDurationMs: 2_500 },
        endedAt: "2026-12-02T10:05:00.000Z",
      }),
    );
    await waitFor(() => expect(mocks.retry).toHaveBeenCalled());
    // The trace waits for the row; it stays on the device for next time.
    expect(mocks.saveTake).toHaveBeenCalledWith(expect.objectContaining({ recordingId: TAKE }));
  });

  it("still ends the row of a take the server knew", async () => {
    mocks.takes.mockResolvedValue([take()]);
    renderHook(() => useDeviceRecording(WALK, true));

    await waitFor(() => expect(mocks.keep).toHaveBeenCalled());
    expect(mocks.keep).toHaveBeenCalledWith(
      expect.objectContaining({ recordingId: TAKE, needsEnd: true, create: null }),
    );
  });
});

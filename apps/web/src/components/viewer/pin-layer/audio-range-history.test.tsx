// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/audio-actions", () => ({
  deleteAudioRangeAction: vi.fn(),
  restoreAudioRangeAction: vi.fn(),
}));

import type { AudioRangeRecord } from "@/lib/walkthroughs";
import {
  audioRangeCreateCommand,
  audioRangeDeleteCommand,
  replayAudioRangeHistoryCommand,
  showAudioRangeLocally,
  useLiveAudioRanges,
} from "./use-audio-range-history";

const saved: AudioRangeRecord = {
  id: "r1",
  recording_id: "rec",
  node_id: "n1",
  start_ms: 1000,
  end_ms: 4000,
  duration_ms: 3000,
};
const fresh: AudioRangeRecord = { ...saved, id: "r2", start_ms: 5000 };
const SERVER = [saved];

afterEach(cleanup);

function liveRanges() {
  return renderHook(() => useLiveAudioRanges("w", SERVER));
}

describe("audio range undo", () => {
  it("undo of a new mark hides it and redo brings the same row back", async () => {
    const view = liveRanges();
    act(() => showAudioRangeLocally("w", fresh, false));
    expect(view.result.current.map((r) => r.id)).toEqual(["r1", "r2"]);

    const save = vi.fn(async () => true);
    const command = audioRangeCreateCommand("w", fresh);
    await act(async () => {
      await replayAudioRangeHistoryCommand("undo", command, save);
    });
    expect(save).toHaveBeenLastCalledWith({ type: "delete", range: fresh });
    expect(view.result.current.map((r) => r.id)).toEqual(["r1"]);

    await act(async () => {
      await replayAudioRangeHistoryCommand("redo", command, save);
    });
    expect(save).toHaveBeenLastCalledWith({ type: "restore", range: fresh });
    expect(view.result.current.map((r) => r.id)).toEqual(["r1", "r2"]);
  });

  it("undo of a delete restores a range that came from the server", async () => {
    const view = liveRanges();
    act(() => showAudioRangeLocally("w", saved, true));
    expect(view.result.current).toEqual([]);
    await act(async () => {
      await replayAudioRangeHistoryCommand(
        "undo",
        audioRangeDeleteCommand("w", saved),
        async () => true,
      );
    });
    expect(view.result.current).toEqual([saved]);
  });

  it("hides the range again when the restore fails", async () => {
    const view = liveRanges();
    act(() => showAudioRangeLocally("w", saved, true));
    let ok = true;
    await act(async () => {
      ok = await replayAudioRangeHistoryCommand(
        "undo",
        audioRangeDeleteCommand("w", saved),
        async () => false,
      );
    });
    expect(ok).toBe(false);
    expect(view.result.current).toEqual([]);
  });

  it("ignores changes for another walkthrough", () => {
    const view = liveRanges();
    act(() => showAudioRangeLocally("other", saved, true));
    expect(view.result.current).toEqual([saved]);
  });
});

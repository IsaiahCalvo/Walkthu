// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { AudioRangeControls } from "./audio-range-controls";

vi.mock("@/app/actions/audio-actions", () => ({ attachNodeAudioRangeAction: vi.fn(), deleteAudioRangeAction: vi.fn() }));
vi.mock("./use-audio-range-history", () => ({ showAudioRangeLocally: vi.fn(), useRecordAudioRangeHistory: () => vi.fn() }));

afterEach(cleanup);

const recording = { id: "rec", started_at: "2026-12-24T10:00:00Z", ended_at: "2026-12-24T10:01:00Z" } as AudioRecordingRecord;
const range = { id: "r", recording_id: "rec", node_id: "n", start_ms: 5_000, end_ms: 9_000, duration_ms: 4_000 };

function show(active: AudioRecordingRecord | null) {
  render(
    <ViewerActiveStateProvider value={{ walkthroughId: "w", isActive: true }}>
      <AudioRangeControls nodeId="n" activeRecording={active} latestCompletedRecording={active ? null : recording} audioRanges={[range]} />
    </ViewerActiveStateProvider>,
  );
  return screen.getByRole("button", { name: "Play 0:05 to 0:09" }) as HTMLButtonElement;
}

it("plays the recording from the start of the range (KAL-1005)", () => {
  const played = vi.fn();
  const stop = addWalkthroughEventListener("walkthrough.recording.play", ({ detail }) => played(detail));
  fireEvent.click(show(null));
  expect(played).toHaveBeenCalledWith({ walkthroughId: "w", recordingId: "rec", ms: 5_000, untilMs: 9_000 });
  stop();
});

it("can't be pressed while that recording still runs: it has no file yet", () => {
  expect(show({ ...recording, ended_at: null }).disabled).toBe(true);
});

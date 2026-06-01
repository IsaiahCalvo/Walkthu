// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { useViewerAudioSession } from "./use-viewer-audio-session";

function recording(
  id: string,
  endedAt: string | null,
  overrides: Partial<AudioRecordingRecord> = {},
): AudioRecordingRecord {
  return {
    id,
    duration_ms: endedAt ? 30_000 : null,
    storage_path: endedAt ? `${id}.webm` : null,
    started_at: "2026-05-29T12:00:00Z",
    ended_at: endedAt,
    paused_at: null,
    paused_duration_ms: 0,
    ...overrides,
  };
}

function AudioSessionHarness({
  initialActiveRecording = null,
  initialAudioRecordings = [],
  initialLatestCompletedRecording = null,
  completedRecording = recording("session-1", "2026-05-29T12:05:00Z"),
  deleteId = "session-1",
}: {
  initialActiveRecording?: AudioRecordingRecord | null;
  initialAudioRecordings?: AudioRecordingRecord[];
  initialLatestCompletedRecording?: AudioRecordingRecord | null;
  completedRecording?: AudioRecordingRecord;
  deleteId?: string;
}) {
  const session = useViewerAudioSession({
    walkthroughId: "walkthrough-1",
    initialActiveRecording,
    initialAudioRecordings,
    initialLatestCompletedRecording,
  });

  return (
    <div>
      <span data-testid="active-id">{session.activeRecordingId ?? "none"}</span>
      <span data-testid="active-ui-id">
        {session.activeRecordingForUi?.id ?? "none"}
      </span>
      <span data-testid="paused">
        {session.activeRecordingPausedAt ? "paused" : "playing"}
      </span>
      <span data-testid="has-active">
        {session.hasActiveRecording ? "yes" : "no"}
      </span>
      <span data-testid="recording-count">
        {session.mergedAudioRecordings.length}
      </span>
      <span data-testid="latest-id">
        {session.latestCompletedRecording?.id ?? "none"}
      </span>
      <button
        type="button"
        onClick={() => session.setActiveRecordingId("active-1")}
      >
        Set active
      </button>
      <button
        type="button"
        onClick={() => session.handleActiveRecordingPausedChange(true)}
      >
        Pause
      </button>
      <button
        type="button"
        onClick={() => session.handleRecordingCompleted(completedRecording)}
      >
        Complete
      </button>
      <button
        type="button"
        onClick={() => session.handleDeleteRecording(deleteId)}
      >
        Delete
      </button>
    </div>
  );
}

describe("useViewerAudioSession", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("merges completed recordings without duplicate ids", () => {
    const existing = recording("session-1", "2026-05-29T12:03:00Z");
    const completed = recording("session-1", "2026-05-29T12:05:00Z");
    render(
      <AudioSessionHarness
        initialAudioRecordings={[existing]}
        completedRecording={completed}
      />,
    );

    fireEvent.click(screen.getByText("Complete"));
    fireEvent.click(screen.getByText("Complete"));

    expect(screen.getByTestId("recording-count").textContent).toBe("1");
  });

  it("selects the latest completed recording and falls back after deletion", () => {
    const initialLatest = recording("old", "2026-05-29T12:01:00Z");
    const completed = recording("new", "2026-05-29T12:05:00Z");
    render(
      <AudioSessionHarness
        initialLatestCompletedRecording={initialLatest}
        initialAudioRecordings={[initialLatest]}
        completedRecording={completed}
        deleteId="new"
      />,
    );

    expect(screen.getByTestId("latest-id").textContent).toBe("old");
    fireEvent.click(screen.getByText("Complete"));
    expect(screen.getByTestId("latest-id").textContent).toBe("new");
    fireEvent.click(screen.getByText("Delete"));
    expect(screen.getByTestId("latest-id").textContent).toBe("old");
  });

  it("tracks pause state and clears active recording when it is deleted", () => {
    render(
      <AudioSessionHarness
        initialActiveRecording={recording("active-1", null)}
        deleteId="active-1"
      />,
    );

    expect(screen.getByTestId("active-id").textContent).toBe("active-1");
    fireEvent.click(screen.getByText("Pause"));
    expect(screen.getByTestId("paused").textContent).toBe("paused");
    fireEvent.click(screen.getByText("Delete"));
    expect(screen.getByTestId("active-id").textContent).toBe("none");
    expect(screen.getByTestId("paused").textContent).toBe("playing");
    expect(screen.getByTestId("has-active").textContent).toBe("no");
  });

  it("emits a completion event for newly completed recordings", () => {
    const completed = recording("session-1", "2026-05-29T12:05:00Z", {
      duration_ms: 45_000,
    });
    const onCompleted = vi.fn();
    const removeCompleted = addWalkthroughEventListener(
      "walkthrough.recording.completed",
      onCompleted,
    );
    render(<AudioSessionHarness completedRecording={completed} />);

    fireEvent.click(screen.getByText("Complete"));

    expect(onCompleted).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: {
          walkthroughId: "walkthrough-1",
          recordingId: "session-1",
          durationMs: 45_000,
        },
      }),
    );
    removeCompleted();
  });
});

// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  retryRefused: vi.fn(),
}));
vi.mock("@/lib/pending-recordings", () => ({
  dropPendingRecording: vi.fn(),
  listPendingRecordings: mocks.list,
  pendingRecordingFileName: vi.fn(() => "take.webm"),
  pendingRecordingsVersion: () => 0,
  requestPendingRecordingsRetry: vi.fn(),
  retryRefusedPendingRecording: mocks.retryRefused,
  saveRecordingToDevice: vi.fn(() => true),
  subscribePendingRecordings: () => () => {},
}));

import { GlobalWorkspacePendingRecordings } from "./global-workspace-pending-recordings";

describe("a refused recording in the Audio tab (#598)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("offers Try again, which puts it back in line", async () => {
    mocks.list.mockResolvedValue([
      {
        recordingId: "rec-1",
        walkthroughId: "walk-1",
        blob: new Blob(["sound"]),
        mimeType: "audio/webm",
        startedAt: "2026-12-02T10:00:00.000Z",
        endedAt: "2026-12-02T10:10:00.000Z",
        needsEnd: false,
        durationMs: 600_000,
        refusedReason: "Audio upload could not be finalized.",
        savedAt: 1,
      },
    ]);
    render(<GlobalWorkspacePendingRecordings walkthroughId="walk-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(mocks.retryRefused).toHaveBeenCalledWith("rec-1");
  });

  // #1066: with a connection up, "when the connection is back" was wrong.
  it("says it waits for the server while online, and for the connection while offline", async () => {
    mocks.list.mockResolvedValue([
      { recordingId: "rec-1", walkthroughId: "walk-1", blob: new Blob(["sound"]), endedAt: "2026-12-02T10:10:00.000Z" },
    ]);
    render(<GlobalWorkspacePendingRecordings walkthroughId="walk-1" />);
    expect(await screen.findByText("Waiting for the server. Walkthru keeps trying while this walk is open.")).toBeTruthy();
    cleanup();
    const offline = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<GlobalWorkspacePendingRecordings walkthroughId="walk-1" />);
    expect(await screen.findByText("Waiting to upload. It goes up when the connection is back.")).toBeTruthy();
    offline.mockRestore();
  });
});

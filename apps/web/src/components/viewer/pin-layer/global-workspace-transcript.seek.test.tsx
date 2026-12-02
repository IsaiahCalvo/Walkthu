// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TranscriptCue } from "@walkthrough/shared";
import { TimedTranscript } from "./global-workspace-transcript";

const cues: TranscriptCue[] = [
  { startMs: 0, endMs: 5_000, text: "First line" },
  { startMs: 5_000, endMs: 9_000, text: "Later line" },
];

// #567: clicking a transcript line did not move playback.
describe("TimedTranscript seeking", () => {
  afterEach(() => cleanup());

  it("asks to move playback to a clicked line's start", () => {
    const onSeek = vi.fn();
    render(<TimedTranscript cues={cues} currentMs={0} editing={false} onChange={vi.fn()} onSeek={onSeek} />);
    fireEvent.click(screen.getByRole("button", { name: /Later line/ }));
    expect(onSeek).toHaveBeenCalledWith(5_000);
  });
});

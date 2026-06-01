// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TranscriptCue } from "@walkthrough/shared";
import { TimedTranscript } from "./global-workspace-transcript";

const cues: TranscriptCue[] = [
  { startMs: 0, endMs: 2_000, text: "First cue" },
  { startMs: 2_000, endMs: 4_000, text: "Second cue" },
];

describe("TimedTranscript", () => {
  afterEach(() => {
    cleanup();
  });

  it("marks the cue active for the current audio time", () => {
    render(
      <TimedTranscript
        cues={cues}
        currentMs={2_500}
        editing={false}
        onChange={vi.fn()}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons[0].className).toContain("hover:bg-[var(--bg-elev-2)]");
    expect(buttons[1].className).toContain("bg-[var(--accent)]");
  });

  it("renders editable cue ranges and emits changed cues", () => {
    const onChange = vi.fn();

    render(
      <TimedTranscript
        cues={cues}
        currentMs={0}
        editing
        onChange={onChange}
      />,
    );

    expect(screen.getByText("0:00 - 0:02")).toBeTruthy();
    fireEvent.change(screen.getAllByRole("textbox")[1], {
      target: { value: "Updated cue" },
    });

    expect(onChange).toHaveBeenCalledWith([
      cues[0],
      { ...cues[1], text: "Updated cue" },
    ]);
  });
});

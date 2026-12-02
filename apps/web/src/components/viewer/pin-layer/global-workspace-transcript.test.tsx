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

  it("shows speaker labels alongside timestamps when cues carry speakers", () => {
    const speakerCues: TranscriptCue[] = [
      { startMs: 0, endMs: 12_000, speaker: "A", text: "First speaker" },
      { startMs: 3_000, endMs: 11_000, speaker: "B", text: "Second speaker" },
      { startMs: 9_000, endMs: 17_000, speaker: "C", text: "Third speaker" },
    ];

    const { rerender } = render(
      <TimedTranscript
        cues={speakerCues}
        currentMs={0}
        editing={false}
        onChange={vi.fn()}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons[0].textContent).toBe("0:00 A First speaker");
    expect(buttons[1].textContent).toBe("0:03 B Second speaker");
    expect(buttons[2].textContent).toBe("0:09 C Third speaker");

    rerender(
      <TimedTranscript
        cues={speakerCues}
        currentMs={0}
        editing
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText("0:00 - 0:12 · A")).toBeTruthy();
    expect(screen.getByText("0:03 - 0:11 · B")).toBeTruthy();
    expect(screen.getByText("0:09 - 0:17 · C")).toBeTruthy();
  });
});

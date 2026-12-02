// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordingToggleView } from "./recording-toggle-view";

afterEach(() => cleanup());

// #614 (Codex on PR 606): a three-line note at 390 wide covered the notes and
// workspace toggle in the plan's top right corner and ate its first tap.
describe("the phone note under the recording bar", () => {
  it("keeps clear of the 44px toggles in both top corners of the plan", () => {
    render(
      <RecordingToggleView
        isRecording={false}
        isPaused={false}
        displayedLevel={0}
        elapsedMs={0}
        isPending={false}
        isUploading={false}
        error="This walk is already recording on another screen. What the mic caught is kept in the Audio tab."
        errorTone="info"
        onStart={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onStop={vi.fn()}
        onDismissError={vi.fn()}
      />,
    );

    const note = [...document.body.querySelectorAll<HTMLElement>('[role="status"]')].find((el) =>
      el.className.includes("fixed"),
    );
    expect(note).toBeTruthy();
    // The toggles sit 8px in from each side and are 44px wide: 8 + 44 + 8.
    expect(note!.className).toContain("inset-x-[60px]");
    expect(note!.className).not.toContain("inset-x-3");
  });
});

// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalWorkspaceRecordingPager } from "./global-workspace-recording-pager";

describe("GlobalWorkspaceRecordingPager", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders recording position and reports navigation actions", () => {
    const onPrevious = vi.fn();
    const onNext = vi.fn();

    render(
      <GlobalWorkspaceRecordingPager
        recordingIndex={1}
        recordingCount={3}
        startedAt="2026-05-29T12:00:00Z"
        previousAriaLabel="Previous walkthrough audio"
        nextAriaLabel="Next walkthrough audio"
        onPrevious={onPrevious}
        onNext={onNext}
      />,
    );

    expect(screen.getByText("2 / 3")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Previous walkthrough audio" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Next walkthrough audio" }));
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("preserves meeting-notes labels and disables edge buttons", () => {
    const { rerender } = render(
      <GlobalWorkspaceRecordingPager
        recordingIndex={0}
        recordingCount={2}
        startedAt="2026-05-29T12:00:00Z"
        previousAriaLabel="Previous Summary"
        nextAriaLabel="Next Summary"
        onPrevious={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(
      (screen.getByRole("button", {
        name: "Previous Summary",
      }) as HTMLButtonElement).disabled,
    ).toBe(true);

    rerender(
      <GlobalWorkspaceRecordingPager
        recordingIndex={1}
        recordingCount={2}
        startedAt="2026-05-29T12:00:00Z"
        previousAriaLabel="Previous Summary"
        nextAriaLabel="Next Summary"
        onPrevious={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(
      (screen.getByRole("button", {
        name: "Next Summary",
      }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("shows only the date when there is one recording", () => {
    render(
      <GlobalWorkspaceRecordingPager
        recordingIndex={0}
        recordingCount={1}
        startedAt="2026-05-29T12:00:00Z"
        previousAriaLabel="Previous Summary"
        nextAriaLabel="Next Summary"
        onPrevious={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(screen.getByText(/May 29/)).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText("1 / 1")).toBeNull();
  });
});

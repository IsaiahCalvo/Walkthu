// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOP_BAR_BUTTON } from "./top-bar-button";
import { SIDE_PANEL_CLOSE, SIDE_STRIP_BUTTON } from "./side-rail-look";
import { RecordingToggleView } from "./recording-toggle-view";
import { ZoomPercentControl } from "./zoom-percent-control";
import { GlobalWorkspaceRail } from "./pin-layer/global-workspace-rail";

afterEach(() => {
  cleanup();
});

describe("Phone viewer 44px touch targets and collapsed side rails (#411, #372)", () => {
  it("gives top-bar, rail, Start, and zoom controls 44px phone/coarse targets (#411)", () => {
    expect(TOP_BAR_BUTTON).toContain("max-sm:h-11");
    expect(TOP_BAR_BUTTON).toContain("max-sm:w-11");
    expect(SIDE_STRIP_BUTTON).toContain("max-sm:h-11");
    expect(SIDE_STRIP_BUTTON).toContain("max-sm:min-w-[44px]");
    expect(SIDE_PANEL_CLOSE).toContain("max-sm:h-11");
    expect(SIDE_PANEL_CLOSE).toContain("max-sm:w-11");

    render(
      <>
        <RecordingToggleView
          isRecording={false}
          isPaused={false}
          displayedLevel={0}
          elapsedMs={0}
          isPending={false}
          isUploading={false}
          error={null}
          onStart={() => {}}
          onPause={() => {}}
          onResume={() => {}}
          onStop={() => {}}
        />
        <ZoomPercentControl
          percentValue={100}
          railOpen={false}
          onZoomIn={() => {}}
          onZoomOut={() => {}}
          onZoomPercentChange={() => {}}
        />
      </>,
    );

    const startBtn = screen.getByRole("button", { name: "Start" });
    expect(startBtn.className).toContain("max-sm:h-11");
    expect(screen.getByRole("button", { name: "Zoom in" }).className).toContain("max-sm:h-11");
    expect(screen.getByRole("button", { name: "Zoom out" }).className).toContain("max-sm:h-11");
  });

  it("hides the closed right workspace rail on phone behind a 44x44px toggle button (#372)", () => {
    const onOpenChange = vi.fn();
    render(
      <GlobalWorkspaceRail
        open={false}
        activeTab="notes"
        onOpenChange={onOpenChange}
        onSelectTab={() => {}}
      >
        <div>Notes body</div>
      </GlobalWorkspaceRail>,
    );

    const aside = screen.getByTestId("global-workspace-panel");
    expect(aside.className).toContain("max-sm:hidden");

    const toggle = screen.getByTestId("phone-right-rail-toggle");
    expect(toggle.className).toContain("h-11");
    expect(toggle.className).toContain("w-11");
    fireEvent.click(toggle);
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });
});

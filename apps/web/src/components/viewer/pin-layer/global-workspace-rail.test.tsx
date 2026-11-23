// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalWorkspaceRail } from "./global-workspace-rail";

function RailControl({ railOpen }: { railOpen?: boolean }) {
  return <span>{railOpen ? "open controls" : "closed controls"}</span>;
}

describe("GlobalWorkspaceRail", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders open tab chrome and reports tab/collapse actions", () => {
    const onOpenChange = vi.fn();
    const onSelectTab = vi.fn();

    render(
      <GlobalWorkspaceRail
        open
        activeTab="notes"
        onOpenChange={onOpenChange}
        onSelectTab={onSelectTab}
        railControls={null}
      >
        <div>Panel body</div>
      </GlobalWorkspaceRail>,
    );

    expect(screen.getByText("Panel body")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Media" }));
    expect(onSelectTab).toHaveBeenCalledWith("media");

    fireEvent.click(screen.getByRole("button", { name: "Close Notes" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes the panel when the open tab's icon is tapped again", () => {
    const onOpenChange = vi.fn();
    const onSelectTab = vi.fn();
    render(
      <GlobalWorkspaceRail
        open
        activeTab="media"
        onOpenChange={onOpenChange}
        onSelectTab={onSelectTab}
        railControls={null}
      >
        <div>Panel body</div>
      </GlobalWorkspaceRail>,
    );
    expect(screen.getByRole("heading", { name: "Media" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Media" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSelectTab).not.toHaveBeenCalled();
  });

  it("hides body content when closed but still reports tab selection", () => {
    const onSelectTab = vi.fn();

    render(
      <GlobalWorkspaceRail
        open={false}
        activeTab="notes"
        onOpenChange={vi.fn()}
        onSelectTab={onSelectTab}
        railControls={null}
      >
        <div>Panel body</div>
      </GlobalWorkspaceRail>,
    );

    expect(screen.queryByText("Panel body")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Audio" }));
    expect(onSelectTab).toHaveBeenCalledWith("audio");
  });

  it("keeps the injected controls in the strip, open or closed", () => {
    const { rerender } = render(
      <GlobalWorkspaceRail
        open
        activeTab="notes"
        onOpenChange={vi.fn()}
        onSelectTab={vi.fn()}
        railControls={<RailControl />}
      >
        <div>Panel body</div>
      </GlobalWorkspaceRail>,
    );
    expect(screen.getByText("closed controls")).toBeTruthy();

    rerender(
      <GlobalWorkspaceRail
        open={false}
        activeTab="notes"
        onOpenChange={vi.fn()}
        onSelectTab={vi.fn()}
        railControls={<RailControl />}
      >
        <div>Panel body</div>
      </GlobalWorkspaceRail>,
    );
    expect(screen.getByText("closed controls")).toBeTruthy();
  });
});

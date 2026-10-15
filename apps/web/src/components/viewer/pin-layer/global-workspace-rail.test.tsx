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

  it("keeps persistent icon tabs and closes the active panel or switches to another", () => {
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

    const notes = screen.getByRole("button", { name: "Notes" });
    expect(notes.getAttribute("aria-expanded")).toBe("true");
    expect(notes.getAttribute("aria-controls")).toBe(screen.getByTestId("global-workspace-body").id);
    expect(screen.getByRole("button", { name: "Media" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Collapse workspace" })).toBeNull();
    fireEvent.click(notes);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps body content mounted while closed and still reports tab selection", () => {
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

    expect(screen.getByText("Panel body")).toBeTruthy();
    expect(screen.getByTestId("global-workspace-body").hidden).toBe(true);
    expect(screen.getByRole("button", { name: "Notes" }).getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Audio" }));
    expect(onSelectTab).toHaveBeenCalledWith("audio");
  });

  it("bounds the Notes canvas while keeping other workspace tabs scrollable", () => {
    const props = {
      open: true,
      onOpenChange: vi.fn(),
      onSelectTab: vi.fn(),
    };
    const { rerender } = render(
      <GlobalWorkspaceRail {...props} activeTab="notes"><div>Canvas</div></GlobalWorkspaceRail>,
    );
    const body = screen.getByTestId("global-workspace-body");
    expect(body.classList.contains("min-h-0")).toBe(true);
    expect(body.classList.contains("overflow-y-hidden")).toBe(true);
    expect(body.classList.contains("overflow-y-auto")).toBe(false);
    expect(screen.getByTestId("global-workspace-panel").style.width).toBe("388px");
    expect(screen.getByTestId("global-workspace-panel").style.maxWidth).toBe("100%");
    expect(body.classList.contains("right-12")).toBe(true);

    for (const activeTab of ["media", "audio", "actions"] as const) {
      rerender(<GlobalWorkspaceRail {...props} activeTab={activeTab}><div>Tab content</div></GlobalWorkspaceRail>);
      expect(body.classList.contains("overflow-y-auto")).toBe(true);
      expect(body.classList.contains("overflow-y-hidden")).toBe(false);
    }
  });

  it("keeps PDF controls vertical in the permanent strip outside the Notes body", () => {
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
    const controls = screen.getByText("closed controls");
    const tabStrip = screen.getByTestId("global-workspace-tab-strip");
    expect(tabStrip.classList.contains("overflow-y-auto")).toBe(true);
    expect(tabStrip.classList.contains("min-h-0")).toBe(true);
    expect(tabStrip.tabIndex).toBe(0);
    const notes = screen.getByRole("button", { name: "Notes" });
    expect(tabStrip.contains(controls)).toBe(true);
    expect(screen.getByTestId("global-workspace-body").contains(controls)).toBe(false);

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
    expect(screen.getByTestId("global-workspace-tab-strip")).toBe(tabStrip);
    expect(screen.getByRole("button", { name: "Notes" })).toBe(notes);
  });
});

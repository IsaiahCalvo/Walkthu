// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalWorkspaceRail } from "./global-workspace-rail";

const phoneLayout = vi.hoisted(() => ({ on: false }));
vi.mock("../use-phone-width", () => ({
  usePhoneWidth: () => phoneLayout.on,
  isPhoneWidth: () => phoneLayout.on,
  PHONE_WIDTH_QUERY: "(max-width: 0px)",
}));

function RailControl({ railOpen }: { railOpen?: boolean }) {
  return <span>{railOpen ? "open controls" : "closed controls"}</span>;
}

describe("GlobalWorkspaceRail", () => {
  afterEach(() => {
    cleanup();
    phoneLayout.on = false;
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

  it("never slides under the left tool strip in a desktop window as narrow as a phone (#1096)", () => {
    render(
      <GlobalWorkspaceRail
        open
        activeTab="notes"
        onOpenChange={vi.fn()}
        onSelectTab={vi.fn()}
        railControls={null}
      >
        <div>Panel body</div>
      </GlobalWorkspaceRail>,
    );
    const aside = screen.getByTestId("global-workspace-panel");
    expect(aside.style.maxWidth).toBe("calc(100vw - 48px)");
    // The body shrinks with it, so its first letters stay on screen.
    const body = screen.getByTestId("global-workspace-body").firstElementChild as HTMLElement;
    expect(body.className).toContain("desk:w-[min(320px,calc(100vw-96px))]");
  });

  it("is a bottom sheet over the full width on a phone, never a side panel by the rail (#1096)", async () => {
    phoneLayout.on = true;
    render(
      <GlobalWorkspaceRail
        open
        activeTab="notes"
        onOpenChange={vi.fn()}
        onSelectTab={vi.fn()}
        railControls={null}
      >
        <div>Panel body</div>
      </GlobalWorkspaceRail>,
    );
    await act(async () => {});
    expect(screen.queryByTestId("global-workspace-panel")).toBeNull();
    expect(screen.getByTestId("global-workspace-sheet").classList.contains("phone-sheet")).toBe(true);
    expect(screen.getByText("Panel body")).toBeTruthy();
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

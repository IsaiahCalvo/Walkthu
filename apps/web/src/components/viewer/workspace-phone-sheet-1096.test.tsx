// @vitest-environment jsdom
// Walkthu #1096 (Grok, Dec 16, 320 and 360 wide): Notes, Media, Audio and
// Summary opened as a side panel whose left edge sat under the left tool
// rail, so every line lost its first letters. On a phone the workspace is
// now Survey's work panel: the shared bottom sheet over the full width,
// opened from the dock's right button, with its tabs in a row under the
// handle. Nothing of it sits beside the rail any more.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { GlobalWorkspaceRail, type WorkspaceTab } from "./pin-layer/global-workspace-rail";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { phoneDockSelector } from "./phone-dock-store";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

function setPhone(phone: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && (query === PHONE_LAYOUT_MEDIA || query.includes("max-device-width: 599px")),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
}

beforeEach(() => setPhone(true));

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function Rail({
  open = true,
  tab = "notes",
  onOpenChange = () => {},
  onSelectTab = () => {},
}: {
  open?: boolean;
  tab?: WorkspaceTab;
  onOpenChange?: (open: boolean) => void;
  onSelectTab?: (tab: WorkspaceTab) => void;
}) {
  return (
    <GlobalWorkspaceRail
      open={open}
      activeTab={tab}
      onOpenChange={onOpenChange}
      onSelectTab={onSelectTab}
      phoneDockShown
      railControls={<span>zoom controls</span>}
    >
      <p>Notes for the whole walkthrough - type anything you want to remember.</p>
    </GlobalWorkspaceRail>
  );
}

describe("on a phone", () => {
  it("opens as the bottom sheet on the page's body, never as a side panel by the left rail", async () => {
    const { container } = render(<Rail />);
    await act(async () => {});
    expect(screen.queryByTestId("global-workspace-panel")).toBeNull();
    const sheet = screen.getByTestId("global-workspace-sheet");
    expect(sheet.classList.contains("phone-sheet")).toBe(true);
    expect(sheet.getAttribute("role")).toBe("dialog");
    expect(sheet.getAttribute("aria-label")).toBe("Notes");
    // Not inside the viewer's right-hand slot: on the body, over every bar.
    expect(container.contains(sheet)).toBe(false);
    expect(sheet.parentElement).toBe(document.body);
    expect(within(sheet).getByText(/^Notes for the whole walkthrough/)).toBeTruthy();
    expect(sheet.style.maxWidth).toBe("");
    // The zoom controls of the desk strip stay out of it: the header has them.
    expect(within(sheet).queryByText("zoom controls")).toBeNull();
  });

  it("spans the screen from edge to edge and stands over the rails (phone-sheet.css)", () => {
    const css = readFileSync(join(__dirname, "../phone-sheet/phone-sheet.css"), "utf8");
    const rule = /\.phone-sheet \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/position: fixed;/);
    expect(rule).toMatch(/left: 0;/);
    expect(rule).toMatch(/right: 0;/);
    expect(rule).toMatch(/z-index: 95;/);
  });

  it("has the four panels in a tab row under the handle, the open one marked", async () => {
    const onSelectTab = vi.fn();
    render(<Rail tab="audio" onSelectTab={onSelectTab} />);
    await act(async () => {});
    const row = screen.getByTestId("global-workspace-tabs");
    const buttons = within(row).getAllByRole("button");
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["Notes", "Media", "Audio", "Summary"]);
    expect(within(row).getByRole("button", { name: "Audio" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(row).getByRole("button", { name: "Summary" }));
    expect(onSelectTab).toHaveBeenCalledWith("actions");
    onSelectTab.mockClear();
    // The open tab stays open: the sheet closes by a tap outside, a swipe or Back.
    fireEvent.click(within(row).getByRole("button", { name: "Audio" }));
    expect(onSelectTab).not.toHaveBeenCalled();
  });

  it("closes on Escape and on Back", async () => {
    const onOpenChange = vi.fn();
    render(<Rail onOpenChange={onOpenChange} />);
    await act(async () => {});
    fireEvent.keyDown(screen.getByTestId("global-workspace-sheet"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockClear();
    cleanup();
    render(<Rail onOpenChange={onOpenChange} />);
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("a walk kept open in another tab never shows its sheet", async () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-b", isActive: false }}>
        <Rail />
      </ViewerActiveStateProvider>,
    );
    await act(async () => {});
    expect(screen.queryByTestId("global-workspace-sheet")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the viewer's keys off while you work in it, as the desk panel does", async () => {
    render(<Rail tab="media" />);
    await act(async () => {});
    const tab = within(screen.getByTestId("global-workspace-tabs")).getByRole("button", { name: "Notes" });
    expect(shouldIgnoreViewerHotkeyTarget(tab)).toBe(true);
  });

  it("draws nothing while shut", async () => {
    render(<Rail open={false} />);
    await act(async () => {});
    expect(screen.queryByTestId("global-workspace-sheet")).toBeNull();
    expect(screen.queryByText(/^Notes for the whole walkthrough/)).toBeNull();
  });
});

describe("on a desk", () => {
  it("keeps Survey's right rail, which stops at the left strip in a narrow window", () => {
    setPhone(false);
    render(<Rail />);
    expect(screen.queryByTestId("global-workspace-sheet")).toBeNull();
    const aside = screen.getByTestId("global-workspace-panel");
    expect(aside.style.maxWidth).toBe("calc(100vw - 48px)");
    expect(screen.getByText("zoom controls")).toBeTruthy();
  });
});

it("the dock's selector names this walk's own dock", () => {
  expect(phoneDockSelector('a"b')).toBe('[data-testid="phone-viewer-dock"][data-walkthrough-id="a\\"b"]');
});

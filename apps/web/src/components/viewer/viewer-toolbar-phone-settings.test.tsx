// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerToolbar } from "./viewer-toolbar";
import { toolHasMoreSettings } from "./annotation-tool-dock";

const phone = vi.hoisted(() => ({ on: true }));
vi.mock("./use-phone-width", () => ({
  PHONE_WIDTH_QUERY: "(max-width: 599px)",
  isPhoneWidth: () => phone.on,
  usePhoneWidth: () => phone.on,
}));

function renderToolbar(activeTool: Parameters<typeof ViewerToolbar>[0]["activeTool"]) {
  return render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}>
      <ViewerToolbar activeTool={activeTool} onToolChange={() => {}} />
    </ViewerActiveStateProvider>,
  );
}

beforeEach(() => {
  phone.on = true;
});

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
});

describe("the tool settings row on a phone (Survey's strip and sheet)", () => {
  it("keeps colour and width on the strip and the rest behind …", () => {
    renderToolbar("shape-rect");
    const row = screen.getByTestId("viewer-tool-subrow");
    const strip = within(row).getByTestId("annotation-tool-dock");
    expect(strip.dataset.part).toBe("quick");
    // Line style, opacity and the like are not on the strip.
    expect(within(row).queryByRole("button", { name: /line style/i })).toBeNull();
    expect(within(row).getByRole("button", { name: "More settings for Rectangle" })).toBeTruthy();
  });

  it("opens every setting of that tool in a bottom sheet, reusing the same controls", async () => {
    renderToolbar("shape-rect");
    const more = screen.getByRole("button", { name: "More settings for Rectangle" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    const sheet = await screen.findByRole("dialog", { name: "Rectangle settings" });
    expect(more.getAttribute("aria-expanded")).toBe("true");
    const dock = within(sheet).getByTestId("annotation-tool-dock");
    expect(dock.dataset.part).toBeUndefined();
    // It wraps in the sheet instead of scrolling sideways.
    expect(dock.className).toContain("flex-wrap");
    expect(dock.className).not.toContain("min-w-max");
    // The sheet holds more controls than the strip does.
    const stripDock = within(screen.getByTestId("viewer-tool-subrow")).getByTestId("annotation-tool-dock");
    expect(dock.querySelectorAll("button").length).toBeGreaterThan(stripDock.querySelectorAll("button").length);
  });

  it("closes the sheet on Escape and when the tool changes", async () => {
    const { rerender } = renderToolbar("pen");
    fireEvent.click(screen.getByRole("button", { name: "More settings for Pen" }));
    const sheet = await screen.findByRole("dialog", { name: "Pen settings" });
    fireEvent.keyDown(sheet, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pen settings" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "More settings for Pen" }));
    await screen.findByRole("dialog", { name: "Pen settings" });
    act(() => {
      rerender(
        <ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}>
          <ViewerToolbar activeTool="highlighter" onToolChange={() => {}} />
        </ViewerActiveStateProvider>,
      );
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: "More settings for Highlighter" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("puts the eraser and the stamp on the strip whole, with no …", () => {
    expect(toolHasMoreSettings("eraser")).toBe(false);
    expect(toolHasMoreSettings("stamp")).toBe(false);
    expect(toolHasMoreSettings("text")).toBe(true);
    renderToolbar("eraser");
    expect(screen.queryByTestId("tool-settings-more")).toBeNull();
    expect(screen.getByRole("button", { name: "Partial Eraser" })).toBeTruthy();
  });

  it("text highlight keeps only its colour on the strip; the mark kinds are in the sheet", async () => {
    renderToolbar("text-highlight");
    const row = screen.getByTestId("viewer-tool-subrow");
    expect(within(row).queryByRole("button", { name: "Mark: Underline" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More settings for Highlight text" }));
    const sheet = await screen.findByRole("dialog", { name: "Highlight text settings" });
    expect(within(sheet).getByRole("button", { name: "Mark: Underline" })).toBeTruthy();
  });
});

describe("the tool settings row on a desktop", () => {
  it("is unchanged: every setting on one line, no …", () => {
    phone.on = false;
    renderToolbar("shape-rect");
    const dock = screen.getByTestId("annotation-tool-dock");
    expect(dock.dataset.part).toBeUndefined();
    expect(dock.className).toContain("min-w-max");
    expect(screen.queryByTestId("tool-settings-more")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

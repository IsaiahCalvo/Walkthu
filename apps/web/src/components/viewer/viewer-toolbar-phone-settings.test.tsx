// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ENDING_NAMES } from "./markup-style-controls";
import { useMarkTextTyping } from "./text-typing-store";
import { ViewerToolbar } from "./viewer-toolbar";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";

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
  it("keeps colour, width and line style on the strip and the rest behind …", () => {
    renderToolbar("shape-rect");
    const row = screen.getByTestId("viewer-tool-subrow");
    const strip = within(row).getByTestId("annotation-tool-dock");
    expect(strip.dataset.part).toBe("quick");
    // One swatch for the border and the fill; opacity and the like are in the sheet.
    expect(within(row).getByRole("button", { name: "Border and fill colors" })).toBeTruthy();
    expect(within(row).getByTestId("markup-width-pill")).toBeTruthy();
    expect(within(row).getByTestId("markup-style-pill")).toBeTruthy();
    expect(within(row).queryByRole("slider")).toBeNull();
    expect(within(row).getByRole("button", { name: "More settings for Rectangle" })).toBeTruthy();
  });

  it("opens Survey's tool sheet: the tool's name, no X, a preview, then 44px rows", async () => {
    renderToolbar("shape-rect");
    const more = screen.getByRole("button", { name: "More settings for Rectangle" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    const sheet = await screen.findByRole("dialog", { name: "Rectangle settings" });
    expect(more.getAttribute("aria-expanded")).toBe("true");
    // The title is the tool's name alone, and there is no close X.
    expect(sheet.querySelector(".phone-tool-sheet__header")?.textContent).toBe("Rectangle");
    expect(within(sheet).queryByRole("button", { name: /^close/i })).toBeNull();
    // Not the desktop pills: nothing in it opens a list outside the sheet.
    expect(within(sheet).queryByTestId("annotation-tool-dock")).toBeNull();
    expect(within(sheet).getByTestId("tool-sheet-preview").dataset.previewKind).toBe("shape");
    expect(within(sheet).getByRole("tablist", { name: "Shape color section" })).toBeTruthy();
    // It opens on the border, the paint you can see; the fill has its own side.
    fireEvent.click(within(sheet).getByRole("tab", { name: "Fill color" }));
    expect(within(sheet).getByRole("group", { name: "Fill color" })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("tab", { name: "Border color" }));
    expect(within(sheet).getByRole("group", { name: "Border color" })).toBeTruthy();
    expect(within(sheet).getByRole("slider", { name: "Opacity" })).toBeTruthy();
    expect(within(sheet).getByRole("slider", { name: "Line width" })).toBeTruthy();
    expect(within(sheet).getByRole("textbox", { name: "Width" })).toBeTruthy();
    expect(within(sheet).getByRole("radiogroup", { name: "Stroke style" })).toBeTruthy();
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

  it("opens the eraser's own card from its …", async () => {
    renderToolbar("eraser");
    expect(screen.getByRole("button", { name: "Partial Eraser" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More settings for Eraser" }));
    const sheet = await screen.findByRole("dialog", { name: "Eraser settings" });
    expect(within(sheet).getByRole("radiogroup", { name: "Eraser mode" })).toBeTruthy();
    expect(within(sheet).getByRole("slider", { name: "Eraser size" })).toBeTruthy();
  });

  it("text highlight keeps only its colour on the strip; the mark kinds are in the sheet", async () => {
    renderToolbar("text-highlight");
    const row = screen.getByTestId("viewer-tool-subrow");
    expect(within(row).queryByRole("button", { name: "Mark: Underline" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More settings for Highlight text" }));
    const sheet = await screen.findByRole("dialog", { name: "Highlight text settings" });
    const marks = within(sheet).getByRole("radiogroup", { name: "Text mark" });
    expect(within(marks).getByRole("radio", { name: "Underline" })).toBeTruthy();
  });

  it("opens the text box's sheet on its Text side from Aa", async () => {
    renderToolbar("text");
    fireEvent.click(screen.getByRole("button", { name: "Text formatting" }));
    const sheet = await screen.findByRole("dialog", { name: "Text settings" });
    const tabs = within(sheet).getByRole("tablist", { name: "Annotation settings section" });
    expect(within(tabs).getByRole("tab", { name: "Text settings" }).getAttribute("aria-selected")).toBe("true");
    expect(within(sheet).getByRole("radiogroup", { name: "Font" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Bold" })).toBeTruthy();
    fireEvent.click(within(tabs).getByRole("tab", { name: "Shape settings" }));
    expect(within(sheet).getByRole("slider", { name: "Border width" })).toBeTruthy();
  });

  it("opens the strip's custom colour as a bottom sheet with a Done, not a floating card", async () => {
    renderToolbar("pen");
    const row = screen.getByTestId("viewer-tool-subrow");
    fireEvent.click(within(row).getByRole("button", { name: "Custom color" }));
    const sheet = await screen.findByRole("dialog", { name: "Color picker" });
    expect(within(sheet).getByTestId("compact-color-picker").getAttribute("data-color-picker-platform")).toBe("phone");
    expect(document.querySelector("[data-annotation-color-picker]")).toBeNull();
    fireEvent.click(within(sheet).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Color picker" })).toBeNull());
  });

  it("writes a colour circle's pick to the armed tool", async () => {
    renderToolbar("pen");
    fireEvent.click(screen.getByRole("button", { name: "More settings for Pen" }));
    const sheet = await screen.findByRole("dialog", { name: "Pen settings" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Set color #22c55e" }));
    expect(getStrokeStyleStore().getState().pen.color).toBe("#22c55e");
    expect(within(sheet).getByRole("button", { name: "Set color #22c55e" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("picks a width and a line style from the strip's own lists", () => {
    renderToolbar("shape-line");
    const row = screen.getByTestId("viewer-tool-subrow");
    fireEvent.click(within(row).getByTestId("markup-width-pill"));
    fireEvent.click(screen.getByRole("option", { name: "6 pt" }));
    fireEvent.click(within(row).getByTestId("markup-style-pill"));
    fireEvent.click(screen.getByRole("option", { name: "Dashed" }));
    expect(within(row).getByTestId("markup-width-pill").textContent).toContain("6 pt");
    expect(within(row).getByTestId("markup-style-pill").textContent).toContain("Dashed");
  });

  it("shows only the words' look while a text box is open for typing, and keeps its focus", () => {
    const Pair = () => (useMarkTextTyping(), null);
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}>
        <ViewerToolbar activeTool="text" onToolChange={() => {}} />
        <Pair />
      </ViewerActiveStateProvider>,
    );
    const row = screen.getByTestId("viewer-tool-subrow");
    expect(within(row).getByRole("group", { name: "Text style" })).toBeTruthy();
    expect(within(row).getByRole("button", { name: "Font color" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Text formatting" })).toBeNull();
    expect(screen.queryByTestId("tool-settings-more")).toBeNull();
    // A press on the strip must not take the caret out of the box.
    expect(fireEvent.mouseDown(within(row).getByRole("button", { name: "Bold" }))).toBe(false);
  });

  it("shows a picked mark's colour and width on the strip, and … opens the same sheet for the mark", async () => {
    const requests: unknown[] = [];
    const stop = addWalkthroughEventListener("walkthrough.stroke.style.requested", ({ detail }) => requests.push(detail.patch));
    renderToolbar("select");
    act(() => {
      dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
        walkthroughId: "walk-a",
        selection: { kind: "pen", color: "#ff0000", widthPx: 4, opacity: 1, shapeKind: "line", lineStyle: "solid" },
      });
    });
    const row = screen.getByTestId("viewer-tool-subrow");
    const strip = within(row).getByTestId("stroke-style-panel");
    expect(strip.dataset.part).toBe("quick");
    expect(within(row).getByTestId("markup-style-pill")).toBeTruthy();
    fireEvent.click(within(row).getByRole("button", { name: "More settings for Line" }));
    const sheet = await screen.findByRole("dialog", { name: "Line settings" });
    fireEvent.click(within(sheet).getByRole("radio", { name: "Dashed" }));
    expect(requests).toContainEqual({ lineStyle: "dashed" });
    fireEvent.click(within(sheet).getByRole("button", { name: "All endings" }));
    const ends = within(sheet).getByRole("group", { name: "All endings" });
    fireEvent.click(within(ends).getByRole("button", { name: ENDING_NAMES.solidTriangle }));
    expect(requests).toContainEqual({ endArrowhead: "solidTriangle" });
    stop();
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

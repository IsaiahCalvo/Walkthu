// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToolSheetBody, type ToolSheetBinding } from "./phone-tool-sheet";

afterEach(cleanup);

function penSheet(set = vi.fn()) {
  const binding: ToolSheetBinding = {
    values: { tool: "pen", color: "#e03131", opacity: 1, widthPx: 4, penType: "basic" },
    set,
    setText: vi.fn(),
  };
  render(<ToolSheetBody binding={binding} tab="shape" onOpenColour={vi.fn()} section="border" onSection={vi.fn()} />);
  return set;
}

describe("the phone Pen sheet's pen kinds (KAL-965, as Survey's)", () => {
  it("shows Basic, Pro and Calligraphy as three big tiles, first under the sample", () => {
    penSheet();
    const group = screen.getByRole("radiogroup", { name: "Pen type" });
    const tiles = Array.from(group.querySelectorAll("[data-pen-type]")).map((tile) => tile.getAttribute("data-pen-type"));
    expect(tiles).toEqual(["basic", "pro", "calligraphy"]);
    const section = group.closest("section")!;
    expect(section.classList.contains("phone-tool-sheet__pens")).toBe(true);
    // Nothing but the sample strip comes before the tiles.
    const sections = Array.from(document.querySelectorAll("section.phone-tool-sheet__section"));
    expect(sections[0]).toBe(section);
    expect(screen.getByRole("radio", { name: /^Basic/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("writes the picked pen through the sheet", () => {
    const set = penSheet();
    fireEvent.click(screen.getByRole("radio", { name: /^Calligraphy/ }));
    expect(set).toHaveBeenCalledWith({ penType: "calligraphy" });
  });
});

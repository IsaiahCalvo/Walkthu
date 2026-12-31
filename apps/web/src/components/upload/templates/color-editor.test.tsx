// @vitest-environment jsdom

// KAL-931 P6: a Node's color swatches were 24px with 6px gaps on a phone,
// named by hex code, and the hex field was 12px text (iOS zooms the page).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColorEditor } from "./color-editor";
import { PRESET_COLORS, PRESET_COLOR_NAMES, colorName } from "./template-node-appearance";

afterEach(() => cleanup());

describe("the Node color editor", () => {
  it("names every preset swatch by its color, not its hex code", () => {
    for (const hex of PRESET_COLORS) expect(PRESET_COLOR_NAMES[hex]).toBeTruthy();
    render(<ColorEditor value="#dc2626" onChange={vi.fn()} swatches={PRESET_COLORS} />);
    const red = screen.getByRole("button", { name: "Red" });
    expect(red.getAttribute("aria-pressed")).toBe("true");
    expect(red.getAttribute("data-tip")).toBe("Red");
    expect(screen.queryByRole("button", { name: "#dc2626" })).toBeNull();
    expect(colorName("#ABCDEF")).toBe("#ABCDEF");
  });

  it("sizes swatches 44px for a finger", () => {
    render(<ColorEditor value="" onChange={vi.fn()} swatches={PRESET_COLORS} allowEmpty emptyLabel="Auto" />);
    for (const swatch of [screen.getByRole("button", { name: "Blue" }), screen.getByRole("button", { name: "Auto" })]) {
      expect(swatch.className).toContain("phone:h-11");
      expect(swatch.className).toContain("pointer-coarse:w-11");
    }
  });

  // KAL-1076: the browser's own color window stood here, with a hex field under it.
  it("opens the app's color picker from the rainbow disc, and takes what it gives", () => {
    const onChange = vi.fn();
    const { container } = render(<ColorEditor value="" onChange={onChange} swatches={PRESET_COLORS} allowEmpty title="Ring color" />);
    expect(container.querySelector('input[type="color"]')).toBeNull();
    expect(document.querySelector("[data-own-color-picker]")).toBeNull();
    fireEvent.click(container.querySelector("[data-quick-colour-custom]")!);
    const picker = document.querySelector("[data-own-color-picker]")!;
    fireEvent.click(picker.querySelector('button[aria-label^="Orange"]')!);
    expect(onChange).toHaveBeenLastCalledWith(expect.stringMatching(/^#[0-9a-f]{6}$/));
  });

  it("keeps a ring, never a fill, on a swatch's hover", () => {
    render(<ColorEditor value="" onChange={vi.fn()} swatches={PRESET_COLORS} />);
    const swatch = screen.getByRole("button", { name: "Green" });
    expect(swatch.hasAttribute("data-plain-states")).toBe(true);
    expect(swatch.className).toContain("hover:shadow-[0_0_0_2px_var(--edge)]");
    expect(swatch.className).not.toMatch(/hover:bg-/);
  });

  it("picks a swatch", () => {
    const onChange = vi.fn();
    render(<ColorEditor value="" onChange={onChange} swatches={PRESET_COLORS} />);
    fireEvent.click(screen.getByRole("button", { name: "Purple" }));
    expect(onChange).toHaveBeenCalledWith("#7c3aed");
  });
});

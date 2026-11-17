// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Segment, Toggle } from "./settings-controls-primitives";

describe("settings switch", () => {
  it("is a switch the keyboard can reach and that says its state", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Toggle checked={false} onChange={onChange} label="Watermark" />);
    const control = screen.getByRole("switch", { name: "Watermark" });
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(control.tabIndex).toBe(0);
    fireEvent.click(control);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<Toggle checked onChange={onChange} label="Watermark" />);
    expect(screen.getByRole("switch", { name: "Watermark" }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("settings pick row", () => {
  it("marks the chosen pick with the selected fill and leaves hover and press to the shared rule", () => {
    const onChange = vi.fn();
    render(
      <Segment
        value="7d"
        onChange={onChange}
        options={[
          { id: "24h", label: "24h" },
          { id: "7d", label: "7d" },
        ]}
      />,
    );
    const chosen = screen.getByRole("button", { name: "7d" });
    const other = screen.getByRole("button", { name: "24h" });
    expect(chosen.getAttribute("aria-pressed")).toBe("true");
    expect(chosen.className).toContain("bg-[var(--accent-bg)]");
    expect(other.getAttribute("aria-pressed")).toBe("false");
    // globals.css tints every button on hover and press; a fill of its own
    // here would stack a second tint on top.
    expect(other.className).not.toMatch(/(hover|active):bg-/);
    expect(chosen.className).not.toMatch(/(hover|active):bg-/);
    fireEvent.click(other);
    expect(onChange).toHaveBeenCalledWith("24h");
  });
});

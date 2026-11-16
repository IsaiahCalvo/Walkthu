// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Toggle } from "./settings-controls-primitives";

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

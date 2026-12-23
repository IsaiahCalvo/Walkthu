// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Segment, SelectInput, TextInput, Toggle } from "./settings-controls-primitives";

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
    const chosen = screen.getByRole("radio", { name: "7d" });
    const other = screen.getByRole("radio", { name: "24h" });
    expect(chosen.getAttribute("aria-checked")).toBe("true");
    expect(chosen.className).toContain("bg-[var(--bg-elev-3)]");
    expect(other.getAttribute("aria-checked")).toBe("false");
    // globals.css tints every button on hover and press; a fill of its own
    // here would stack a second tint on top.
    expect(other.className).not.toMatch(/(hover|active):bg-/);
    expect(chosen.className).not.toMatch(/(hover|active):bg-/);
    fireEvent.click(other);
    expect(onChange).toHaveBeenCalledWith("24h");
  });

  it("moves between the picks with the arrows, Home and End, as Survey's ButtonGroup", () => {
    const onChange = vi.fn();
    const options = [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }];
    render(<Segment label="Letters" value="a" onChange={onChange} options={options} />);
    const pick = (name: string) => screen.getByRole("radio", { name });
    const group = screen.getByRole("radiogroup", { name: "Letters" });
    // One stop for Tab: the chosen pick.
    expect(["A", "B", "C"].map((name) => pick(name).tabIndex)).toEqual([0, -1, -1]);
    pick("A").focus();
    for (const [key, name] of [["ArrowRight", "B"], ["End", "C"], ["ArrowDown", "A"], ["ArrowLeft", "C"], ["Home", "A"]]) {
      fireEvent.keyDown(group, { key });
      expect(document.activeElement).toBe(pick(name));
    }
    // Moving picks nothing, and neither does the pick already chosen.
    fireEvent.click(pick("A"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("fits 100% width with one-line labels and 44px touch height on narrow screens without changing desktop sizing (#466)", () => {
    const { container } = render(
      <Segment
        value="std"
        onChange={() => undefined}
        options={[
          { id: "low", label: "Low (32 kbps)" },
          { id: "std", label: "Standard (64 kbps)" },
          { id: "high", label: "High (128 kbps)" },
        ]}
      />,
    );

    const group = container.firstElementChild as HTMLElement;
    expect(group.className).toContain("w-fit");
    expect(group.className).toContain("max-w-full");
    expect(group.className).toContain("phone:flex");
    expect(group.className).toContain("phone:w-full");
    expect(group.className).toContain("phone:overflow-x-auto");

    for (const label of ["Low (32 kbps)", "Standard (64 kbps)", "High (128 kbps)"]) {
      const btn = screen.getByRole("radio", { name: label });
      expect(btn.className).toContain("min-h-8");
      expect(btn.className).toContain("whitespace-nowrap");
      expect(btn.className).toContain("pointer-coarse:min-h-[44px]");
      expect(btn.className).toContain("phone:min-h-[44px]");
      // One line each: a choice never breaks in two ("24 / h"); a row too
      // wide for the phone scrolls sideways instead.
      expect(btn.className).toContain("phone:flex-[1_0_auto]");
      expect(btn.className).not.toContain("phone:whitespace-normal");
    }
  });
});

describe("settings fields", () => {
  it("take the hover tint and a grey focus line, never coral, from classes an inline style can't beat", () => {
    render(<TextInput value="" onChange={() => undefined} placeholder="Your name" />);
    const field = screen.getByPlaceholderText("Your name");
    expect(field.className).toContain("border-[var(--edge)]");
    expect(field.className).toContain("[&:read-write:hover]:shadow-[inset_0_0_0_100px_var(--state-hover)]");
    expect(field.className).toContain("[&:read-write:focus]:border-[var(--text-muted)]");
    expect(field.className).not.toContain("var(--accent)");
    expect(field.style.border).toBe("");
  });

  it("give a drop-down the hover tint and the same focus line", () => {
    render(<SelectInput value="a" onChange={() => undefined} options={["a", "b"]} />);
    const select = screen.getByRole("combobox");
    expect(select.className).toContain("enabled:hover:shadow-[inset_0_0_0_100px_var(--state-hover)]");
    expect(select.className).toContain("focus:border-[var(--text-muted)]");
    expect(select.style.border).toBe("");
  });
});

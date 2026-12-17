// @vitest-environment jsdom

// KAL-931 P3: a PDF's own rectangle or ellipse could not be recoloured or
// commented on a phone. Its menu now holds "Color…" (phone) and Comment, and
// "Color…" opens a colour sheet with Fill and Border tabs.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportedShapeMenu } from "./imported-shape-menu";
import { ImportedShapeColourSheet, colourPatch } from "./imported-shape-colour-sheet";
import { pickedColourChange } from "../markup-style-controls";

afterEach(() => cleanup());

function menu(extra: Partial<Parameters<typeof ImportedShapeMenu>[0]> = {}) {
  return render(
    <ImportedShapeMenu
      x={40} y={40} touch locked={false} canPaste={false}
      stack={[]} index={0}
      onCommand={vi.fn()} onArrange={vi.fn()}
      selectionTarget={() => null} onClose={vi.fn()}
      {...extra}
    />,
  );
}

describe("a PDF shape's menu on a phone", () => {
  it("offers Color… and Comment when given them, and runs each", () => {
    const onColour = vi.fn();
    const onComment = vi.fn();
    menu({ onColour, onComment });
    fireEvent.click(screen.getByRole("menuitem", { name: /Color…/ }));
    expect(onColour).toHaveBeenCalledTimes(1);
  });

  it("runs Comment", () => {
    const onComment = vi.fn();
    menu({ onComment });
    fireEvent.click(screen.getByRole("menuitem", { name: /Comment/ }));
    expect(onComment).toHaveBeenCalledTimes(1);
  });

  it("holds neither when not given them (the desk keeps its quick bar)", () => {
    menu();
    expect(screen.queryByRole("menuitem", { name: /Color…/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /Comment/ })).toBeNull();
  });

  it("greys Color… on a locked shape", () => {
    menu({ locked: true, onColour: vi.fn() });
    expect(screen.getByRole("menuitem", { name: /Color…/ })).toHaveProperty("disabled", true);
  });
});

describe("the colour sheet", () => {
  const mark = {
    tool: "shape-rect", color: "#ff0000", opacity: 1, widthPx: 2, fillable: true,
    fillColor: "none", fillOpacity: 1, lineStyles: [], locked: false,
  } as const;

  it("shows the picker in Survey's colour sheet: the title and a gold Done", () => {
    const onClose = vi.fn();
    render(<ImportedShapeColourSheet open mark={mark} onStyle={vi.fn()} onClose={onClose} />);
    const sheet = screen.getByRole("dialog", { name: "Color picker" });
    expect(sheet.querySelector(".phone-tool-sheet__header strong")?.textContent).toBe("Color");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByTestId("compact-color-picker").getAttribute("data-color-picker-platform")).toBe("phone");
  });

  it("draws nothing with no shape to colour", () => {
    render(<ImportedShapeColourSheet open mark={null} onStyle={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog", { name: "Color picker" })).toBeNull();
  });

  it("turns a pick into the quick bar's patch: fill on the Fill tab, border with its floor", () => {
    expect(pickedColourChange(true, false, "#00ff00", 0)).toEqual({ fillColor: "none" });
    expect(pickedColourChange(true, true, "#00ff00", 0.5)).toEqual({ fillColor: "#00ff00", fillOpacity: 0.5 });
    expect(pickedColourChange(false, false, "#00FF00", 0, 0.2)).toEqual({ color: "#00FF00", opacity: 0.2 });
    expect(colourPatch({ color: "#00FF00", opacity: 0.2 })).toEqual({ color: "#00ff00", opacity: 0.2 });
  });
});

// @vitest-environment jsdom

// KAL-931 P3: a PDF's own rectangle or ellipse could not be commented on a
// phone. Its colours are on the settings strip, as Survey's (group-style-phone.test.tsx).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportedShapeMenu } from "./imported-shape-menu";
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
  it("runs Comment", () => {
    const onComment = vi.fn();
    menu({ onComment });
    fireEvent.click(screen.getByRole("menuitem", { name: /Comment/ }));
    expect(onComment).toHaveBeenCalledTimes(1);
  });

  it("holds no Comment when not given one, and no Color row", () => {
    menu();
    expect(screen.queryByRole("menuitem", { name: /Color…/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /Comment/ })).toBeNull();
  });
});

describe("the phone's colour picker", () => {
  it("writes one change: fill on the Fill tab, border with its floor", () => {
    expect(pickedColourChange(true, false, "#00ff00", 0)).toEqual({ fillColor: "none" });
    expect(pickedColourChange(true, true, "#00ff00", 0.5)).toEqual({ fillColor: "#00ff00", fillOpacity: 0.5 });
    expect(pickedColourChange(false, false, "#00FF00", 0, 0.2)).toEqual({ color: "#00FF00", opacity: 0.2 });
  });
});

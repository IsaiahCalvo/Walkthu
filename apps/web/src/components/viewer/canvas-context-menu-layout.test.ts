import { describe, expect, it } from "vitest";
import { layoutMarkContextMenu, quickActionKind } from "./canvas-context-menu-layout";
import type { CanvasMenuItem } from "./canvas-context-menu";

const action = (label: string): CanvasMenuItem => ({
  label,
  onSelect: () => undefined,
});

describe("layoutMarkContextMenu", () => {
  it("lifts duplicate/cut/copy/paste/delete into an icon row", () => {
    const layout = layoutMarkContextMenu([
      action("Cut"),
      action("Copy"),
      action("Paste"),
      action("Duplicate"),
      "separator",
      action("Lock"),
      { label: "Arrange", submenu: [action("Bring to front")] },
      action("Properties"),
      "separator",
      action("Delete"),
    ]);
    expect(layout).not.toBeNull();
    expect(layout!.quick.map((item) => item.label)).toEqual([
      "Duplicate",
      "Cut",
      "Copy",
      "Paste",
      "Delete",
    ]);
    expect(layout!.rows.map((item) => (item === "separator" ? "|" : "label" in item ? item.label : "?"))).toEqual([
      "Lock",
      "Arrange",
      "Properties",
    ]);
  });

  it("leaves a short page menu as a plain list", () => {
    expect(layoutMarkContextMenu([action("Paste"), "separator", action("Delete page")])).toBeNull();
  });

  it("matches Delete N annotations as the delete action", () => {
    expect(quickActionKind("Delete 3 annotations")).toBe("delete");
  });
});

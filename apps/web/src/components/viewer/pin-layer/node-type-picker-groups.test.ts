import { describe, expect, it } from "vitest";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { groupNodeTypesByTemplate } from "./node-type-picker";

function type(
  id: string,
  name: string,
  templateId: string | null,
  walkthroughId: string | null = templateId ? null : "w1",
): NodeTypeRecord {
  return {
    id,
    template_id: templateId,
    walkthrough_id: walkthroughId,
    name,
    color: null,
    fill_color: null,
    text_color: null,
    glyph: null,
    icon_storage_path: null,
    icon_mode: null,
    icon_offset_x: null,
    icon_offset_y: null,
    icon_scale: null,
  };
}

describe("groupNodeTypesByTemplate", () => {
  it("keeps one Template's Categories as a plain list", () => {
    const groups = groupNodeTypesByTemplate([type("a", "Camera", "t1"), type("b", "Door", "t1")], [
      { id: "t1", name: "Security" },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBeNull();
  });

  it("splits a Camera from two Templates into named groups", () => {
    const groups = groupNodeTypesByTemplate(
      [type("a", "Camera", "t1"), type("b", "Camera", "t2"), type("c", "Note spot", null)],
      [
        { id: "t1", name: "Security" },
        { id: "t2", name: "Cameras" },
      ],
    );
    expect(groups.map((g) => [g.label, g.types.map((t) => t.id)])).toEqual([
      ["Security", ["a"]],
      ["Cameras", ["b"]],
      ["Only in this walkthrough", ["c"]],
    ]);
  });

  it("leaves out Categories deleted from the library", () => {
    const groups = groupNodeTypesByTemplate(
      [type("a", "Camera", "t1"), type("d", "d", null, null), type("e", "e", null, null)],
      [{ id: "t1", name: "Security" }],
    );
    expect(groups).toEqual([{ key: "all", label: null, types: [expect.objectContaining({ id: "a" })] }]);
  });

  it("still shows a deleted Category on the node that uses it, under its own heading", () => {
    const groups = groupNodeTypesByTemplate(
      [type("a", "Camera", "t1"), type("d", "d", null, null), type("e", "e", null, null)],
      [{ id: "t1", name: "Security" }],
      "d",
    );
    expect(groups.map((g) => [g.label, g.types.map((t) => t.id)])).toEqual([
      ["Security", ["a"]],
      ["Deleted from the library", ["d"]],
    ]);
  });
});

import { describe, expect, it } from "vitest";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import {
  clampNodeDockVisibleLimit,
  getNodeDockGlyphText,
  getNodeDockOrderKey,
  orderNodeDockCategories,
  parseOrderSnapshot,
  splitNodeDockCategories,
} from "./node-dock-model";

function nodeType(
  id: string,
  overrides: Partial<NodeTypeRecord> = {},
): NodeTypeRecord {
  return {
    id,
    template_id: "template-1",
    walkthrough_id: null,
    name: id,
    color: "#111111",
    fill_color: "#ffffff",
    text_color: null,
    glyph: null,
    icon_storage_path: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
    ...overrides,
  };
}

describe("node dock model", () => {
  it("builds stable per-template order keys", () => {
    expect(getNodeDockOrderKey("template-1")).toBe(
      "walkthrough.nodeDock.order.template-1",
    );
    expect(getNodeDockOrderKey(null)).toBe("walkthrough.nodeDock.order.fallback");
  });

  it("parses stored order snapshots and filters stale ids", () => {
    expect(parseOrderSnapshot('["b","missing","a",7]', ["a", "b"])).toEqual([
      "b",
      "a",
    ]);
    expect(parseOrderSnapshot('{"bad":true}', ["a"])).toEqual([]);
    expect(parseOrderSnapshot("not json", ["a"])).toEqual([]);
  });

  it("orders categories from stored ids and appends remaining categories", () => {
    const categories = [nodeType("a"), nodeType("b"), nodeType("c")];

    expect(
      orderNodeDockCategories(categories, ["c", "a"]).map((node) => node.id),
    ).toEqual(["c", "a", "b"]);
  });

  it("clamps visible categories and computes overflow layout", () => {
    const categories = Array.from({ length: 8 }, (_, index) =>
      nodeType(`node-${index + 1}`),
    );

    expect(clampNodeDockVisibleLimit(3)).toBe(5);
    expect(clampNodeDockVisibleLimit(12)).toBe(10);
    expect(splitNodeDockCategories(categories, 5)).toMatchObject({
      visibleCategories: categories.slice(0, 5),
      overflowCategories: categories.slice(5),
      overflowCount: 3,
      overflowColumns: 3,
      overflowWidth: 236,
    });
  });

  it("uses explicit glyphs before category-name fallbacks", () => {
    expect(getNodeDockGlyphText(nodeType("a", { name: "Alpha", glyph: " A " }))).toBe(
      "A",
    );
    expect(getNodeDockGlyphText(nodeType("b", { name: "beta", glyph: null }))).toBe(
      "b",
    );
  });
});

import { describe, expect, it } from "vitest";
import { normalizeBookmarkRecords } from "./floor-rail-bookmark-records";
import type { RailBookmark } from "./floor-rail-model";

function bookmark(
  overrides: Partial<RailBookmark> & Pick<RailBookmark, "id">,
): RailBookmark {
  return {
    name: overrides.id,
    type: "bookmark",
    parentId: null,
    order: 0,
    ...overrides,
  };
}

describe("normalizeBookmarkRecords", () => {
  it("keeps orphaned branches visible and assigns unique sibling order", () => {
    const normalized = normalizeBookmarkRecords([
      bookmark({ id: "root-b", order: 2 }),
      bookmark({ id: "folder", type: "folder", order: 1 }),
      bookmark({ id: "child-b", parentId: "folder", order: 8 }),
      bookmark({ id: "orphan", parentId: "missing", order: 0 }),
      bookmark({ id: "child-a", parentId: "folder", order: 8 }),
      bookmark({ id: "root-a", order: 2 }),
    ]);

    expect(
      normalized
        .filter((item) => item.parentId === null)
        .sort((a, b) => a.order - b.order)
        .map((item) => [item.id, item.order]),
    ).toEqual([
      ["orphan", 0],
      ["folder", 1],
      ["root-b", 2],
      ["root-a", 3],
    ]);
    expect(
      normalized
        .filter((item) => item.parentId === "folder")
        .sort((a, b) => a.order - b.order)
        .map((item) => [item.id, item.order]),
    ).toEqual([
      ["child-b", 0],
      ["child-a", 1],
    ]);
  });

  it("breaks stored parent cycles without dropping either branch", () => {
    const normalized = normalizeBookmarkRecords([
      bookmark({ id: "a", type: "folder", parentId: "b" }),
      bookmark({ id: "b", type: "folder", parentId: "a" }),
    ]);

    expect(normalized.map((item) => [item.id, item.parentId])).toEqual([
      ["a", null],
      ["b", "a"],
    ]);
  });

  it("moves children of duplicate stored ids onto deterministic unique ids", () => {
    const normalized = normalizeBookmarkRecords([
      bookmark({ id: "folder", type: "folder" }),
      bookmark({ id: "folder", type: "folder", order: 1 }),
      bookmark({ id: "child", parentId: "folder" }),
    ]);

    expect(normalized.map((item) => item.id)).toEqual([
      "folder",
      "folder-duplicate-2",
      "child",
    ]);
    expect(normalized.find((item) => item.id === "child")?.parentId).toBe("folder");
  });
});

import { describe, expect, it } from "vitest";
import type { RailBookmark } from "./floor-rail-model";
import {
  buildSafeBookmarkTree,
  moveBookmarkByKeyboard,
  moveBookmarkRecord,
  normalizeBookmarkRecords,
} from "./floor-rail-bookmark-reorder";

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
    const tree = buildSafeBookmarkTree(normalized);

    expect(normalized).toHaveLength(2);
    expect(tree.get(null)?.map((item) => item.id)).toEqual(["a"]);
    expect(tree.get("a")?.map((item) => item.id)).toEqual(["b"]);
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

describe("moveBookmarkRecord", () => {
  it("moves a bookmark across parents and normalizes both sibling lists", () => {
    const next = moveBookmarkRecord(
      [
        bookmark({ id: "folder-a", type: "folder", order: 0 }),
        bookmark({ id: "a-1", parentId: "folder-a", order: 0 }),
        bookmark({ id: "a-2", parentId: "folder-a", order: 1 }),
        bookmark({ id: "folder-b", type: "folder", order: 1 }),
        bookmark({ id: "b-1", parentId: "folder-b", order: 0 }),
      ],
      "a-1",
      "b-1",
      "after",
    );

    expect(next.find((item) => item.id === "a-2")).toMatchObject({
      parentId: "folder-a",
      order: 0,
    });
    expect(
      next
        .filter((item) => item.parentId === "folder-b")
        .sort((a, b) => a.order - b.order)
        .map((item) => [item.id, item.order]),
    ).toEqual([
      ["b-1", 0],
      ["a-1", 1],
    ]);
  });

  it("rejects moving a folder into its own descendant", () => {
    const records = [
      bookmark({ id: "folder", type: "folder" }),
      bookmark({ id: "nested", type: "folder", parentId: "folder" }),
      bookmark({ id: "leaf", parentId: "nested" }),
    ];

    expect(moveBookmarkRecord(records, "folder", "nested", "inside")).toEqual(
      normalizeBookmarkRecords(records),
    );
  });
});

describe("moveBookmarkByKeyboard", () => {
  const records = [
    bookmark({ id: "first", order: 0 }),
    bookmark({ id: "folder", type: "folder", order: 1 }),
    bookmark({ id: "last", order: 2 }),
  ];

  it("moves between siblings with ArrowUp and ArrowDown semantics", () => {
    const up = moveBookmarkByKeyboard(records, "last", "up");
    expect(
      up
        .filter((item) => item.parentId === null)
        .sort((a, b) => a.order - b.order)
        .map((item) => item.id),
    ).toEqual(["first", "last", "folder"]);

    const down = moveBookmarkByKeyboard(up, "last", "down");
    expect(
      down
        .filter((item) => item.parentId === null)
        .sort((a, b) => a.order - b.order)
        .map((item) => item.id),
    ).toEqual(["first", "folder", "last"]);
  });

  it("indents under the preceding folder and outdents after the parent", () => {
    const nested = moveBookmarkByKeyboard(records, "last", "in");
    expect(nested.find((item) => item.id === "last")).toMatchObject({
      parentId: "folder",
      order: 0,
    });

    const outdented = moveBookmarkByKeyboard(nested, "last", "out");
    expect(
      outdented
        .filter((item) => item.parentId === null)
        .sort((a, b) => a.order - b.order)
        .map((item) => item.id),
    ).toEqual(["first", "folder", "last"]);
  });
});

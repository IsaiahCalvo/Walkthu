import { describe, expect, it } from "vitest";
import type { RailBookmark } from "./floor-rail-model";
import {
  BOOKMARK_INDENTATION_WIDTH,
  applyBookmarkTreeProjection,
  arrayMoveBookmarkItems,
  buildBookmarkNodeTree,
  buildSortableBookmarkTree,
  collectDescendantFolderIds,
  flattenBookmarkTreeForSort,
  flattenTreeToBookmarks,
  getAutoExpandTargetFolder,
  getBookmarkProjection,
  getDragDepth,
  removeChildrenOf,
  type BookmarkTreeNode,
} from "./floor-rail-bookmark-reorder";

function record(overrides: Partial<RailBookmark> & Pick<RailBookmark, "id">): RailBookmark {
  return {
    name: overrides.id,
    type: "bookmark",
    parentId: null,
    order: 0,
    ...overrides,
  };
}

function node(
  overrides: Partial<BookmarkTreeNode> & Pick<BookmarkTreeNode, "id">,
): BookmarkTreeNode {
  return {
    ...record(overrides),
    children: overrides.children ?? [],
    collapsed: overrides.collapsed,
  };
}

describe("arrayMoveBookmarkItems", () => {
  it("moves an item forward and backward", () => {
    expect(arrayMoveBookmarkItems(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(arrayMoveBookmarkItems(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });

  it("supports negative indices and ignores out-of-range moves", () => {
    expect(arrayMoveBookmarkItems(["a", "b", "c"], -1, 0)).toEqual(["c", "a", "b"]);
    expect(arrayMoveBookmarkItems(["a", "b", "c"], 5, 0)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the input array", () => {
    const input = ["a", "b"];
    arrayMoveBookmarkItems(input, 0, 1);
    expect(input).toEqual(["a", "b"]);
  });
});

describe("getDragDepth", () => {
  it("rounds pointer offset to indentation steps", () => {
    expect(getDragDepth(0)).toBe(0);
    expect(getDragDepth(BOOKMARK_INDENTATION_WIDTH)).toBe(1);
    expect(getDragDepth(BOOKMARK_INDENTATION_WIDTH * 1.5)).toBe(2);
    expect(getDragDepth(-BOOKMARK_INDENTATION_WIDTH)).toBe(-1);
  });
});

describe("buildBookmarkNodeTree", () => {
  it("builds a sorted tree from flat parentId/order records", () => {
    const tree = buildBookmarkNodeTree([
      record({ id: "b", order: 1 }),
      record({ id: "folder", type: "folder", order: 0 }),
      record({ id: "child-2", parentId: "folder", order: 1 }),
      record({ id: "child-1", parentId: "folder", order: 0 }),
    ]);

    expect(tree.map(({ id }) => id)).toEqual(["folder", "b"]);
    expect(tree[0].children.map(({ id }) => id)).toEqual(["child-1", "child-2"]);
  });

  it("falls orphaned parent references back to root and drops nameless records", () => {
    const tree = buildBookmarkNodeTree([
      record({ id: "orphan", parentId: "missing", order: 0 }),
      record({ id: "empty", name: "  ", order: 1 }),
    ]);
    expect(tree.map(({ id }) => id)).toEqual(["orphan"]);
    expect(tree[0].parentId).toBe("missing");
  });
});

describe("flatten and rebuild", () => {
  const tree = [
    node({
      id: "folder",
      type: "folder",
      children: [node({ id: "child-1", parentId: "folder" })],
    }),
    node({ id: "b" }),
  ];

  it("flattens depth-first with depth, index, and parentId", () => {
    const flattened = flattenBookmarkTreeForSort(tree);
    expect(flattened.map(({ id, depth, index, parentId }) => ({ id, depth, index, parentId }))).toEqual([
      { id: "folder", depth: 0, index: 0, parentId: null },
      { id: "child-1", depth: 1, index: 0, parentId: "folder" },
      { id: "b", depth: 0, index: 1, parentId: null },
    ]);
  });

  it("round-trips through buildSortableBookmarkTree", () => {
    const rebuilt = buildSortableBookmarkTree(flattenBookmarkTreeForSort(tree));
    expect(rebuilt.map(({ id }) => id)).toEqual(["folder", "b"]);
    expect(rebuilt[0].children.map(({ id }) => id)).toEqual(["child-1"]);
    expect(rebuilt[0].children[0].parentId).toBe("folder");
  });

  it("removeChildrenOf drops descendants of the listed ids", () => {
    const flattened = flattenBookmarkTreeForSort(tree);
    const filtered = removeChildrenOf(flattened, ["folder"]);
    expect(filtered.map(({ id }) => id)).toEqual(["folder", "b"]);
  });

  it("removeChildrenOf drops nested descendants transitively", () => {
    const nested = [
      node({
        id: "outer",
        type: "folder",
        children: [
          node({
            id: "inner",
            type: "folder",
            parentId: "outer",
            children: [node({ id: "leaf", parentId: "inner" })],
          }),
        ],
      }),
    ];
    const filtered = removeChildrenOf(flattenBookmarkTreeForSort(nested), ["outer"]);
    expect(filtered.map(({ id }) => id)).toEqual(["outer"]);
  });
});

describe("getBookmarkProjection", () => {
  const items = flattenBookmarkTreeForSort([
    node({
      id: "folder",
      type: "folder",
      children: [node({ id: "child-1", parentId: "folder" })],
    }),
    node({ id: "b" }),
  ]);

  it("nests beside the previous leaf when dragged one indent right", () => {
    const projection = getBookmarkProjection(items, "b", "b", BOOKMARK_INDENTATION_WIDTH);
    expect(projection).toEqual({
      depth: 1,
      maxDepth: 1,
      minDepth: 0,
      parentId: "folder",
    });
  });

  it("clamps depth to the previous row when dragged far right", () => {
    const projection = getBookmarkProjection(
      items,
      "b",
      "b",
      BOOKMARK_INDENTATION_WIDTH * 6,
    );
    expect(projection?.depth).toBe(1);
    expect(projection?.parentId).toBe("folder");
  });

  it("allows one extra depth when the previous row is a folder", () => {
    const collapsedChildItems = items.filter(({ id }) => id !== "child-1");
    const projection = getBookmarkProjection(
      collapsedChildItems,
      "b",
      "b",
      BOOKMARK_INDENTATION_WIDTH * 6,
    );
    expect(projection?.depth).toBe(1);
    expect(projection?.parentId).toBe("folder");
  });

  it("clamps depth to the next row when dragged left between siblings", () => {
    const projection = getBookmarkProjection(
      items,
      "child-1",
      "child-1",
      -BOOKMARK_INDENTATION_WIDTH * 4,
    );
    expect(projection?.depth).toBe(0);
    expect(projection?.parentId).toBeNull();
  });

  it("returns null when either id is missing", () => {
    expect(getBookmarkProjection(items, "missing", "b", 0)).toBeNull();
    expect(getBookmarkProjection(items, "b", "missing", 0)).toBeNull();
  });
});

describe("getAutoExpandTargetFolder", () => {
  const items = flattenBookmarkTreeForSort([
    node({
      id: "folder",
      type: "folder",
      collapsed: true,
      children: [node({ id: "child-1", parentId: "folder" })],
    }),
    node({ id: "b" }),
  ]).filter(({ id }) => id !== "child-1");

  it("requires the pointer to be indented past the threshold", () => {
    expect(getAutoExpandTargetFolder(items, "b", "folder", 4)).toBeNull();
  });

  it("finds a hovered collapsed folder with children", () => {
    const target = getAutoExpandTargetFolder(items, "b", "folder", 24);
    expect(target?.id).toBe("folder");
  });

  it("never targets the dragged row itself", () => {
    expect(getAutoExpandTargetFolder(items, "folder", "b", 24)).toBeNull();
  });
});

describe("applyBookmarkTreeProjection", () => {
  it("reparents the active row into the projected folder", () => {
    const tree = [
      node({
        id: "folder",
        type: "folder",
        children: [node({ id: "child-1", parentId: "folder" })],
      }),
      node({ id: "b" }),
    ];
    const projection = getBookmarkProjection(
      flattenBookmarkTreeForSort(tree),
      "b",
      "b",
      BOOKMARK_INDENTATION_WIDTH,
    );

    const nextTree = applyBookmarkTreeProjection(tree, "b", "b", projection);
    expect(nextTree.map(({ id }) => id)).toEqual(["folder"]);
    expect(nextTree[0].children.map(({ id }) => id)).toEqual(["child-1", "b"]);
  });

  it("returns the original tree when the projection is missing", () => {
    const tree = [node({ id: "a" })];
    expect(applyBookmarkTreeProjection(tree, "a", null, null)).toBe(tree);
  });
});

describe("flattenTreeToBookmarks", () => {
  it("writes sibling order and parent ids for the whole tree", () => {
    const flat = flattenTreeToBookmarks([
      node({
        id: "folder",
        type: "folder",
        order: 9,
        children: [
          node({ id: "child-2", parentId: "folder", order: 7 }),
          node({ id: "child-1", parentId: "folder", order: 5 }),
        ],
      }),
      node({ id: "b", order: 3, sheetNumber: 4, sheetKey: "floor-1:3" }),
    ]);

    expect(flat).toEqual([
      expect.objectContaining({ id: "folder", parentId: null, order: 0 }),
      expect.objectContaining({ id: "child-2", parentId: "folder", order: 0 }),
      expect.objectContaining({ id: "child-1", parentId: "folder", order: 1 }),
      expect.objectContaining({ id: "b", parentId: null, order: 1, sheetNumber: 4, sheetKey: "floor-1:3" }),
    ]);
  });
});

describe("collectDescendantFolderIds", () => {
  it("collects nested folders below the target only", () => {
    const tree = [
      node({
        id: "outer",
        type: "folder",
        children: [
          node({
            id: "inner",
            type: "folder",
            parentId: "outer",
            children: [node({ id: "leaf", parentId: "inner" })],
          }),
        ],
      }),
      node({ id: "sibling-folder", type: "folder" }),
    ];
    expect(collectDescendantFolderIds(tree, "outer")).toEqual(["inner"]);
    expect(collectDescendantFolderIds(tree, "missing")).toEqual([]);
  });
});

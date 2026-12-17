import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
vi.mock("@/components/ui", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({}) }));

const { makeStroke, markPoint } = await import("./marks");
const { buildMarkRows, filterMarkRows, groupMarkRows, markSummary } = await import("./markList");

const at = [markPoint(0.1, 0.1), markPoint(0.4, 0.5)];
const mark = (id: string, stroke: ReturnType<typeof makeStroke>, page_index = 0, extra = {}) =>
  ({ id, walkthrough_id: "w", floor_id: "f", page_index, version: 1, deleted_at: null, stroke, ...extra });

describe("the Annotations list", () => {
  const marks = [
    mark("a", makeStroke("arrow", at), 2),
    mark("b", makeStroke("callout", at, "Check ceiling", 600), 0),
    mark("c", makeStroke("pen", at), 0),
    mark("d", makeStroke("rectangle", at), 5),
    mark("gone", makeStroke("pen", at), 0, { deleted_at: "2026-01-01" }),
    mark("other", makeStroke("pen", at), 0, { floor_id: "g" }),
  ];
  // Page index 5 is not shown (a hidden sheet), so its mark is not listed.
  const pages = [{ pageIndex: 0 }, { pageIndex: 2 }];
  const rows = buildMarkRows(marks, "f", pages);

  it("lists the floor's live marks on shown pages, numbered as the pages show", () => {
    expect(rows.map(row => [row.id, row.pageNumber, row.kindLabel])).toEqual([
      ["b", 1, "Callout"], ["c", 1, "Pen"], ["a", 2, "Arrow"]]);
    expect(rows[0]!.text).toBe("Check ceiling");
  });
  it("searches kind, words and page, and narrows to chosen kinds", () => {
    expect(filterMarkRows(rows, "ceiling", new Set()).map(row => row.id)).toEqual(["b"]);
    expect(filterMarkRows(rows, "p2", new Set()).map(row => row.id)).toEqual(["a"]);
    expect(filterMarkRows(rows, "pen p1", new Set()).map(row => row.id)).toEqual(["c"]);
    expect(filterMarkRows(rows, "", new Set(["arrow", "pen"])).map(row => row.id)).toEqual(["c", "a"]);
  });
  it("groups by kind in a steady order and counts in the summary", () => {
    expect(groupMarkRows(rows).map(group => [group.label, group.rows.length])).toEqual([["Pen", 1], ["Arrow", 1], ["Callout", 1]]);
    expect(markSummary(3, 3, false)).toBe("3 annotations");
    expect(markSummary(3, 1, true)).toBe("1 of 3 annotations");
    expect(markSummary(0, 0, false)).toMatch(/^No annotations yet/);
  });
});

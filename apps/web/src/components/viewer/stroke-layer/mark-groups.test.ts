import { describe, expect, it } from "vitest";
import {
  expandGroupSelection,
  groupChanges,
  groupMates,
  groupMenuPlan,
  isOneGroup,
  regroupedCopies,
} from "./mark-groups";

const G = "0b7f3c1e-1234-4abc-8def-0123456789ab";
const byPage = {
  "f:0": [
    { id: "a", stroke: { groupId: G } },
    { id: "b", stroke: { groupId: G } },
    { id: "c", stroke: {} },
  ],
  // The same id on another page is another group.
  "f:1": [{ id: "d", stroke: { groupId: G } }],
};

describe("mark groups", () => {
  it("picks the whole group on the member's page only", () => {
    expect(expandGroupSelection(["a"], byPage).sort()).toEqual(["a", "b"]);
    expect(expandGroupSelection(["c"], byPage)).toEqual(["c"]);
    expect(groupMates(byPage["f:0"][1]!, byPage["f:0"]).map((m) => m.id)).toEqual(["a"]);
  });

  it("offers Group and Ungroup when they would change something", () => {
    expect(groupMenuPlan([{}, {}])).toEqual({ canGroup: true, canUngroup: false });
    expect(groupMenuPlan([{ groupId: G }, { groupId: G }])).toEqual({ canGroup: false, canUngroup: true });
    expect(groupMenuPlan([{ groupId: G }, {}])).toEqual({ canGroup: true, canUngroup: true });
    expect(groupMenuPlan([{ locked: true }, {}])).toEqual({ canGroup: false, canUngroup: false });
    expect(isOneGroup([{ groupId: G, locked: true }, { groupId: G }])).toBe(true);
    expect(isOneGroup([{ groupId: G }, {}])).toBe(false);
  });

  it("gives each page's picked marks one new id, and Ungroup clears it", () => {
    const marks: Array<{ id: string; page: string; stroke: { groupId?: string; locked?: boolean } }> = [
      { id: "a", page: "p1", stroke: {} },
      { id: "b", page: "p1", stroke: {} },
      { id: "c", page: "p2", stroke: {} },
      { id: "d", page: "p1", stroke: { locked: true } },
    ];
    let n = 0;
    const grouped = groupChanges(marks, "group", (m) => m.page, () => `g${++n}`);
    expect(grouped.map((c) => [c.annotation.id, c.stroke.groupId])).toEqual([
      ["a", "g1"],
      ["b", "g1"],
    ]);
    const ungrouped = groupChanges(
      [{ id: "a", stroke: { groupId: "g1" } }, { id: "c", stroke: {} }],
      "ungroup",
      () => "p",
      () => "x",
    );
    expect(ungrouped).toEqual([{ annotation: { id: "a", stroke: { groupId: "g1" } }, stroke: {} }]);
  });

  it("gives copied groups new ids and drops a lone member's", () => {
    let n = 0;
    const copies = regroupedCopies(
      [
        { pageKey: "p", stroke: { groupId: G } },
        { pageKey: "p", stroke: { groupId: G } },
        { pageKey: "p", stroke: { groupId: "other" } },
        { pageKey: "p", stroke: {} },
      ],
      () => `new${++n}`,
    );
    expect(copies.map((c) => c.stroke.groupId)).toEqual(["new1", "new1", undefined, undefined]);
  });
});

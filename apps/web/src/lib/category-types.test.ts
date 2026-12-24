import { describe, expect, it } from "vitest";
import { categoryTypeProblem, categoryTypesOf, checkCategoryTypes, isMissingTypesColumn, MAX_CATEGORY_TYPES } from "./category-types";

const types = [{ id: "a", name: "Dome" }, { id: "b", name: "PTZ" }];

describe("Category Types (KAL-1001)", () => {
  it("reads only whole rows", () => {
    expect(categoryTypesOf([...types, { id: "", name: "x" }, { id: "c", name: " " }, null, "PTZ"])).toEqual(types);
    expect(categoryTypesOf(null)).toEqual([]);
  });

  it("says why a name can't be used, and lets a Type keep its own", () => {
    expect(categoryTypeProblem(types, "  ")).toBe("Type a name first.");
    expect(categoryTypeProblem(types, " ptz ")).toBe('"ptz" is already a Type of this Category.');
    expect(categoryTypeProblem(types, "ptz", "b")).toBeNull();
    expect(categoryTypeProblem(types, "x".repeat(121))).toBe("Use 120 letters or fewer.");
  });

  it("checks a whole list before it is saved", () => {
    expect(checkCategoryTypes([{ id: "a", name: "  Mini   dome " }])).toEqual({ ok: true, types: [{ id: "a", name: "Mini dome" }] });
    expect(checkCategoryTypes([...types, { id: "c", name: "dome" }]).ok).toBe(false);
    expect(checkCategoryTypes(Array.from({ length: MAX_CATEGORY_TYPES + 1 }, (_, at) => ({ id: `${at}`, name: `T${at}` }))).ok).toBe(false);
  });

  it("knows the error of a database without the column, and no other", () => {
    expect(isMissingTypesColumn({ code: "42703", message: "column node_types.category_types does not exist" })).toBe(true);
    expect(isMissingTypesColumn({ code: "42703", message: "column other does not exist" })).toBe(false);
    expect(isMissingTypesColumn(null)).toBe(false);
  });
});

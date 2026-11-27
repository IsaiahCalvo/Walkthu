import { describe, expect, it } from "vitest";
import { isRevisionConflictCode } from "./postgres-conflict";

describe("isRevisionConflictCode", () => {
  it("treats PT409 and the older 40001 as a revision conflict", () => {
    expect(isRevisionConflictCode("PT409")).toBe(true);
    expect(isRevisionConflictCode("40001")).toBe(true);
  });

  it("leaves other codes alone", () => {
    for (const code of ["42501", "P0002", "22023", "57014", "", undefined, null, 409]) {
      expect(isRevisionConflictCode(code)).toBe(false);
    }
  });
});

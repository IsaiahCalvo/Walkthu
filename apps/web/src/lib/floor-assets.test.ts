
import { describe as describeSafe, expect as expectSafe, it as itSafe } from "vitest";
import { storageFileName } from "./floor-assets";

describeSafe("storageFileName (KAL-772)", () => {
  itSafe("turns spaces and marks into dashes and keeps the ending", () => {
    expectSafe(storageFileName("qa-test-plan-revB (annotated) 1.pdf")).toBe("qa-test-plan-revB-annotated-1.pdf");
    expectSafe(storageFileName("Café plan #2.PDF")).toBe("Cafe-plan-2.pdf");
    expectSafe(storageFileName("floor.pdf")).toBe("floor.pdf");
  });

  itSafe("never leaves an empty name", () => {
    expectSafe(storageFileName("(((.pdf")).toBe("plan.pdf");
    expectSafe(storageFileName("平面図.png")).toBe("plan.png");
    expectSafe(storageFileName("no-ending")).toBe("no-ending");
  });

  itSafe("never needs encoding in a path", () => {
    for (const name of ["a b.pdf", "x%20y.pdf", "a/b.pdf", "  .pdf", "über  große.jpg"]) {
      expectSafe(encodeURIComponent(storageFileName(name))).toBe(storageFileName(name));
    }
  });
});

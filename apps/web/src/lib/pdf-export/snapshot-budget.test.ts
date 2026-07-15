import { describe, expect, it } from "vitest";
import { assertCombinedPdfExportSnapshotBounds } from "./snapshot-budget";
import { PDF_EXPORT_LIMITS } from "./limits";

describe("assertCombinedPdfExportSnapshotBounds", () => {
  it("accepts a small combined payload and rejects one beyond the shared byte cap", () => {
    expect(() =>
      assertCombinedPdfExportSnapshotBounds(
        {
          1: [
            {
              type: "highlight",
              id: "small",
              leftPct: 0,
              topPct: 0,
              widthPct: 0.1,
              heightPct: 0.1,
              color: "#ffff00",
              opacity: 0.4,
            },
          ],
        },
        [],
      ),
    ).not.toThrow();

    expect(() =>
      assertCombinedPdfExportSnapshotBounds(
        {
          1: [
            {
              type: "highlight",
              id: "x".repeat(PDF_EXPORT_LIMITS.maxSnapshotJsonBytes),
              leftPct: 0,
              topPct: 0,
              widthPct: 0.1,
              heightPct: 0.1,
              color: "#ffff00",
              opacity: 0.4,
            },
          ],
        },
        [],
      ),
    ).toThrow(/snapshot data is too large/i);
  });
});

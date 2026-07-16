import { describe, expect, it } from "vitest";
import {
  assertCombinedPdfExportSnapshotBounds,
  createPdfExportSnapshotByteBudget,
} from "./snapshot-budget";
import { PDF_EXPORT_LIMITS } from "./limits";

describe("assertCombinedPdfExportSnapshotBounds", () => {
  it("rejects two individually valid near-cap loader payloads on one shared budget", () => {
    const budget = createPdfExportSnapshotByteBudget();
    const first = "a".repeat(
      PDF_EXPORT_LIMITS.maxSnapshotJsonBytes / 2 - 16,
    );
    const second = "b".repeat(
      PDF_EXPORT_LIMITS.maxSnapshotJsonBytes / 2 + 16,
    );

    expect(() => budget.consumeJson(first)).not.toThrow();
    expect(() => budget.consumeJson(second)).toThrow(
      /snapshot data is too large/i,
    );
  });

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

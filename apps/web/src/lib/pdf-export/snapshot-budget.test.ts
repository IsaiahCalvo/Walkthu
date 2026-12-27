import { describe, expect, it } from "vitest";
import {
  assertCombinedPdfExportSnapshotBounds,
  createPdfExportSnapshotByteBudget,
} from "./snapshot-budget";
import { PDF_EXPORT_LIMITS } from "./limits";

describe("assertCombinedPdfExportSnapshotBounds", () => {
  it("takes a plan with thousands of Nodes and stops past the cap", () => {
    const annotation = {
      type: "highlight" as const,
      id: "saved",
      leftPct: 0,
      topPct: 0,
      widthPct: 0.1,
      heightPct: 0.1,
      color: "#ffff00",
      opacity: 0.4,
    };

    expect(() =>
      assertCombinedPdfExportSnapshotBounds(
        { 1: Array.from({ length: PDF_EXPORT_LIMITS.maxAnnotations + 1 }, (_, index) => ({ ...annotation, id: `saved-${index}` })) },
        [],
      ),
    ).toThrow(/annotation records and is too large/i);
    expect(() =>
      assertCombinedPdfExportSnapshotBounds(
        { 1: Array.from({ length: PDF_EXPORT_LIMITS.maxAnnotations }, (_, index) => ({ ...annotation, id: `saved-${index}` })) },
        [],
      ),
    ).not.toThrow();
  });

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

  it("rejects a stream chunk before it exceeds the remaining shared bytes", () => {
    const budget = createPdfExportSnapshotByteBudget();

    budget.consumeBytes(PDF_EXPORT_LIMITS.maxSnapshotJsonBytes - 1);
    expect(budget.remainingBytes).toBe(1);
    expect(() => budget.consumeBytes(2)).toThrow(
      /snapshot data is too large/i,
    );
    expect(budget.remainingBytes).toBe(1);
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

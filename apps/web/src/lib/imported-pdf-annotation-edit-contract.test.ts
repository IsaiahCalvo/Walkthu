import { describe, expect, it } from "vitest";
import {
  encodedImportedPdfAnnotationEditBytes,
  parsePersistedImportedPdfAnnotationEdit,
  rotatedImportedPdfAnnotationEditCorners,
  validateImportedPdfAnnotationEditProposal,
} from "./imported-pdf-annotation-edit-contract";

const proposal = {
  sourceId: "source-1",
  box: { leftPct: 0.1, topPct: 0.1, widthPct: 0.2, heightPct: 0.2 },
  rotationDeg: 0,
  hidden: false,
  expectedRevision: 0,
};

describe("imported PDF annotation edit contract", () => {
  it("accepts a finite normalized proposal and exact page corners", () => {
    expect(validateImportedPdfAnnotationEditProposal(proposal)).toBeNull();
    expect(rotatedImportedPdfAnnotationEditCorners(proposal.box, 0)).toEqual([
      { x: 0.1, y: 0.1 },
      { x: 0.30000000000000004, y: 0.1 },
      { x: 0.30000000000000004, y: 0.30000000000000004 },
      { x: 0.1, y: 0.30000000000000004 },
    ]);
  });

  it("rejects non-finite, fractional revision, oversized id, and rotated overflow", () => {
    expect(
      validateImportedPdfAnnotationEditProposal({ ...proposal, extra: true }),
    ).toBe("Invalid edit payload.");
    expect(
      validateImportedPdfAnnotationEditProposal({
        ...proposal,
        box: { ...proposal.box, extra: true },
      }),
    ).toBe("Invalid edit box.");
    expect(
      validateImportedPdfAnnotationEditProposal({
        ...proposal,
        box: { ...proposal.box, leftPct: Number.NaN },
      }),
    ).toBe("Invalid edit box value.");
    expect(
      validateImportedPdfAnnotationEditProposal({
        ...proposal,
        expectedRevision: 0.5,
      }),
    ).toBe("Invalid edit revision.");
    expect(
      validateImportedPdfAnnotationEditProposal({
        ...proposal,
        sourceId: "x".repeat(257),
      }),
    ).toBe("Invalid edit source id.");
    expect(
      validateImportedPdfAnnotationEditProposal({
        ...proposal,
        box: { leftPct: 0, topPct: 0, widthPct: 1, heightPct: 1 },
        rotationDeg: 45,
      }),
    ).toBe("Rotated edit exceeds page bounds.");
  });

  it("parses only complete persisted rows with real timestamps", () => {
    expect(
      parsePersistedImportedPdfAnnotationEdit({
        ...proposal,
        expectedRevision: undefined,
        revision: 3,
        updatedAt: "2026-07-14T12:00:00.000Z",
      }),
    ).toEqual({
      sourceId: "source-1",
      box: proposal.box,
      rotationDeg: 0,
      hidden: false,
      revision: 3,
      updatedAt: "2026-07-14T12:00:00.000Z",
    });
    expect(
      parsePersistedImportedPdfAnnotationEdit({
        ...proposal,
        revision: 3,
        updatedAt: "not-a-date",
      }),
    ).toBeNull();
  });

  it("measures encoded payload bytes and fails closed for cycles", () => {
    expect(encodedImportedPdfAnnotationEditBytes({ value: "✓" })).toBe(15);
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(encodedImportedPdfAnnotationEditBytes(cycle)).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});

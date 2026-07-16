import { describe, expect, it } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  applyImportedPdfAnnotationEdit,
  importedPdfAnnotationProposal,
  normalizeImportedPdfAnnotationRotation,
} from "./pdf-imported-annotation-edits";
import { validateImportedPdfAnnotationEditProposal } from "@/lib/imported-pdf-annotation-edit-contract";

function annotation(
  overrides: Partial<PdfImportedAnnotation> = {},
): PdfImportedAnnotation {
  return {
    id: "source-1",
    subtype: "Ink",
    label: "Ink mark",
    contents: "Ink mark",
    left: 20,
    top: 10,
    width: 40,
    height: 20,
    rotation: 0,
    sourceBox: { left: 20, top: 10, width: 40, height: 20 },
    editRevision: 4,
    originalRect: [20, 10, 60, 30],
    metadata: {},
    ...overrides,
  };
}

describe("persisted imported PDF annotation edits", () => {
  it("builds a finite percent proposal with the loaded revision as its CAS", () => {
    expect(importedPdfAnnotationProposal(annotation(), 200, 100)).toEqual({
      sourceId: "source-1",
      box: {
        leftPct: 0.1,
        topPct: 0.1,
        widthPct: 0.2,
        heightPct: 0.2,
      },
      rotationDeg: 0,
      hidden: false,
      expectedRevision: 4,
    });
  });

  it("renormalizes a rounded rotation boundary below 360 degrees", () => {
    expect(normalizeImportedPdfAnnotationRotation(359.99999)).toBe(0);
    const proposal = importedPdfAnnotationProposal(
      annotation({ rotation: 359.99999 }),
      200,
      100,
    );
    expect(proposal.rotationDeg).toBe(0);
    expect(validateImportedPdfAnnotationEditProposal(proposal)).toBeNull();
  });

  it("hydrates only a matching authoritative source and carries its revision", () => {
    const edit = {
      sourceId: "source-1",
      box: {
        leftPct: 0.25,
        topPct: 0.2,
        widthPct: 0.3,
        heightPct: 0.4,
      },
      rotationDeg: 15,
      hidden: true,
      revision: 7,
      updatedAt: "2026-07-15T12:00:00.000Z",
    };

    expect(
      applyImportedPdfAnnotationEdit(annotation(), edit, 200, 100),
    ).toMatchObject({
      left: 50,
      top: 20,
      width: 60,
      height: 40,
      rotation: 15,
      hidden: true,
      editRevision: 7,
    });
    expect(
      applyImportedPdfAnnotationEdit(
        annotation({ id: "different-source" }),
        edit,
        200,
        100,
      ),
    ).toEqual(annotation({ id: "different-source" }));
  });

  it("round-trips rotated geometry on a non-square page without shifting it", () => {
    const before = annotation({
      left: 10,
      top: 30,
      width: 20,
      height: 40,
      rotation: 90,
    });
    const proposal = importedPdfAnnotationProposal(before, 200, 100);

    expect(proposal.box).toEqual({
      leftPct: 0.05,
      topPct: 0.3,
      widthPct: 0.1,
      heightPct: 0.4,
    });
    expect(validateImportedPdfAnnotationEditProposal(proposal)).toBeNull();
    expect(
      applyImportedPdfAnnotationEdit(
        before,
        {
          sourceId: proposal.sourceId,
          box: proposal.box,
          rotationDeg: proposal.rotationDeg,
          hidden: proposal.hidden,
          revision: 5,
          updatedAt: "2026-07-15T12:01:00.000Z",
        },
        200,
        100,
      ),
    ).toMatchObject({
      left: 10,
      top: 30,
      width: 20,
      height: 40,
      rotation: 90,
    });
  });

  it("round-trips rotated geometry on a portrait page without shifting it", () => {
    const before = annotation({
      left: 30,
      top: 10,
      width: 40,
      height: 20,
      rotation: 90,
    });
    const proposal = importedPdfAnnotationProposal(before, 100, 200);

    expect(proposal.box).toEqual({
      leftPct: 0.3,
      topPct: 0.05,
      widthPct: 0.4,
      heightPct: 0.1,
    });
    expect(validateImportedPdfAnnotationEditProposal(proposal)).toBeNull();
    expect(
      applyImportedPdfAnnotationEdit(
        before,
        {
          sourceId: proposal.sourceId,
          box: proposal.box,
          rotationDeg: proposal.rotationDeg,
          hidden: proposal.hidden,
          revision: 5,
          updatedAt: "2026-07-15T12:02:00.000Z",
        },
        100,
        200,
      ),
    ).toMatchObject({
      left: 30,
      top: 10,
      width: 40,
      height: 20,
      rotation: 90,
    });
  });
});

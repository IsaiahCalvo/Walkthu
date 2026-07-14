import { describe, expect, it } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  applyImportedPdfAnnotationEdit,
  clampImportedPdfAnnotationGeometry,
  importedPdfAnnotationProposal,
  parsePersistedImportedPdfAnnotationEdit,
  rotatedGeometryCorners,
  validateImportedPdfAnnotationEditProposal,
} from "./pdf-imported-annotation-edits";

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
    editRevision: 0,
    originalRect: [20, 10, 60, 30],
    metadata: {},
    ...overrides,
  };
}

describe("persisted imported PDF annotation edits", () => {
  it("builds a finite percent proposal with the loaded revision as its CAS", () => {
    expect(
      importedPdfAnnotationProposal(annotation({ editRevision: 4 }), 200, 100),
    ).toEqual({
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

  it("shrinks and shifts rotated geometry until every corner is on the page", () => {
    const geometry = clampImportedPdfAnnotationGeometry(
      {
        leftPct: -0.2,
        topPct: 0.4,
        widthPct: 0.9,
        heightPct: 0.8,
      },
      45,
    );

    for (const point of rotatedGeometryCorners(geometry, 45)) {
      expect(point.x).toBeGreaterThanOrEqual(-0.000001);
      expect(point.x).toBeLessThanOrEqual(1.000001);
      expect(point.y).toBeGreaterThanOrEqual(-0.000001);
      expect(point.y).toBeLessThanOrEqual(1.000001);
    }
    expect(geometry.widthPct).toBeLessThan(0.9);
    expect(geometry.heightPct).toBeLessThan(0.8);
  });

  it("rejects non-finite, out-of-bounds, and rotated-overflow proposals", () => {
    const base = importedPdfAnnotationProposal(annotation(), 200, 100);

    expect(
      validateImportedPdfAnnotationEditProposal({
        ...base,
        box: { ...base.box, leftPct: Number.NaN },
      }),
    ).toBe("Invalid edit box value.");
    expect(
      validateImportedPdfAnnotationEditProposal({
        ...base,
        box: { ...base.box, leftPct: 0.9, widthPct: 0.2 },
      }),
    ).toBe("Edit box exceeds page bounds.");
    expect(
      validateImportedPdfAnnotationEditProposal({
        ...base,
        box: { leftPct: 0, topPct: 0, widthPct: 1, heightPct: 1 },
        rotationDeg: 45,
      }),
    ).toBe("Rotated edit exceeds page bounds.");
  });

  it("applies only matching, valid persisted edits and carries the new revision", () => {
    const persisted = parsePersistedImportedPdfAnnotationEdit({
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
      updatedAt: "2026-07-14T12:00:00.000Z",
    });
    expect(persisted).not.toBeNull();

    expect(
      applyImportedPdfAnnotationEdit(
        annotation({
          geometryPaths: [
            [
              { x: 0, y: 0 },
              { x: 40, y: 20 },
            ],
          ],
        }),
        persisted!,
        200,
        100,
      ),
    ).toMatchObject({
      id: "source-1",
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
        persisted!,
        200,
        100,
      ),
    ).toEqual(annotation({ id: "different-source" }));
  });

  it("keeps unsupported appearance-stream geometry at its source while honoring hide", () => {
    const persisted = parsePersistedImportedPdfAnnotationEdit({
      sourceId: "source-1",
      box: {
        leftPct: 0.25,
        topPct: 0.2,
        widthPct: 0.3,
        heightPct: 0.4,
      },
      rotationDeg: 15,
      hidden: true,
      revision: 2,
      updatedAt: "2026-07-14T12:00:00.000Z",
    });

    expect(
      applyImportedPdfAnnotationEdit(
        annotation({ subtype: "Stamp", geometryPaths: undefined }),
        persisted!,
        200,
        100,
      ),
    ).toMatchObject({
      left: 20,
      top: 10,
      width: 40,
      height: 20,
      rotation: 0,
      hidden: true,
      editRevision: 2,
    });
  });

  it("fails closed when deserializing malformed stored rows", () => {
    expect(
      parsePersistedImportedPdfAnnotationEdit({
        sourceId: "source-1",
        box: { leftPct: 0, topPct: 0, widthPct: 1, heightPct: 1 },
        rotationDeg: 45,
        hidden: false,
        revision: 1,
        updatedAt: "2026-07-14T12:00:00.000Z",
      }),
    ).toBeNull();
    expect(
      parsePersistedImportedPdfAnnotationEdit({
        sourceId: "source-1",
        box: { leftPct: 0, topPct: 0, widthPct: 0.2, heightPct: 0.2 },
        rotationDeg: 0,
        hidden: "false",
        revision: 1,
        updatedAt: "2026-07-14T12:00:00.000Z",
      }),
    ).toBeNull();
  });
});

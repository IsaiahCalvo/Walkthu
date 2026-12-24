import { describe, expect, it } from "vitest";
import { copyOrigin } from "@/lib/imported-copy-origin";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  applyImportedPdfAnnotationEdit,
  applyImportedPdfAnnotationEdits,
  importedPdfAnnotationProposal,
  keepNewerImportedMarks,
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
  it("reads a page again without losing words typed since the save, or a copy not saved yet", () => {
    const typed = annotation({ editRevision: 1, style: { subject: "Fire door" } });
    const copy = annotation({ id: "copy:1", copySourceId: "source-1", editRevision: 0 });
    const answered = annotation({ editRevision: 1, style: {} });
    expect(keepNewerImportedMarks([typed, copy], [answered])).toEqual([typed, copy]);
    const newer = annotation({ editRevision: 2, style: { subject: "Exit" } });
    expect(keepNewerImportedMarks([typed], [newer])).toEqual([newer]);
  });

  it("reloads copies only from their own sheet, even if the other sheet has an identical square", () => {
    const original = annotation({ id: "8R", subtype: "Square" });
    const other = annotation({ ...original, id: "9R" });
    const copy = {
      sourceId: "copy:55555555-5555-4555-8555-555555555555", copySourceId: original.id,
      box: { leftPct: 0.25, topPct: 0.2, widthPct: 0.15, heightPct: 0.1 },
      rotationDeg: 0, hidden: false, revision: 1, updatedAt: "2026-07-15T12:00:00.000Z",
    };
    expect(applyImportedPdfAnnotationEdits([], [copy], 600, 300)).toEqual([]);
    expect(applyImportedPdfAnnotationEdits([other], [copy], 600, 300)).toEqual([other]);
    expect(applyImportedPdfAnnotationEdits([original], [copy], 200, 400)).toEqual([
      original, expect.objectContaining({ id: copy.sourceId, left: 50, top: 80, width: 30, height: 40 }),
    ]);
  });

  it("restores a cross-sheet copy without a local PDF reference and validates its immutable origin", () => {
    const id = "55555555-5555-4555-8555-555555555555";
    const original = annotation({ id: "8R", subtype: "Square" });
    const origin = copyOrigin({ walkthroughId: id, assetId: id, floorId: id, sourceAssetId: id, pageIndex: 0 }, original)!;
    const copy = {
      sourceId: "copy:" + id, copySourceId: original.id, copyOrigin: origin,
      box: { leftPct: 0.25, topPct: 0.2, widthPct: 0.05, heightPct: 0.1 }, style: { color: "#aa0000" },
      rotationDeg: 0, hidden: false, revision: 3, updatedAt: "2026-07-15T12:00:00.000Z",
    };
    const [reloaded] = applyImportedPdfAnnotationEdits([], [copy], 600, 300);
    expect(reloaded).toMatchObject({ id: copy.sourceId, left: 150, top: 60, width: 30, height: 30, style: copy.style });
    const proposal = importedPdfAnnotationProposal(reloaded!, 600, 300);
    expect(proposal).toMatchObject({ copyOrigin: origin, expectedRevision: 3 });
    expect(validateImportedPdfAnnotationEditProposal(proposal)).toBeNull();
    for (const invalid of [{ ...origin, sourcePageIndex: -1 }, { ...origin, annotation: { ...original, id: "7R" } }]) {
      expect(applyImportedPdfAnnotationEdits([], [{ ...copy, copyOrigin: invalid }], 600, 300)).toEqual([]);
    }
  });

  it("builds a finite percent proposal with the loaded revision as its CAS", () => {
    expect(importedPdfAnnotationProposal(annotation(), 200, 100)).toEqual({
      sourceId: "source-1",
      box: {
        leftPct: 0.1,
        topPct: 0.1,
        widthPct: 0.2,
        heightPct: 0.2,
      },
      style: {},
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

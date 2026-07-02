import { describe, expect, it } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  applyImportedAnnotationEdit,
  applyImportedAnnotationEdits,
  clampImportedBoxToPage,
  currentImportedAnnotationEdit,
  importedAnnotationEditForGeometry,
  isImportedAnnotationEdited,
  liveTransformToPageSpace,
  transformedImportedAnnotationGeometry,
  validateImportedAnnotationEdit,
  type ImportedAnnotationEdit,
} from "./pdf-imported-annotation-edits";

const PAGE_W = 800;
const PAGE_H = 600;

function annotation(
  overrides: Partial<PdfImportedAnnotation> = {},
): PdfImportedAnnotation {
  return {
    id: "src-1",
    subtype: "Ink",
    label: "Ink",
    contents: "Ink",
    left: 100,
    top: 60,
    width: 200,
    height: 120,
    rotation: 0,
    sourceBox: { left: 100, top: 60, width: 200, height: 120 },
    originalRect: [0, 0, 1, 1],
    metadata: {},
    ...overrides,
  };
}

function edit(overrides: Partial<ImportedAnnotationEdit> = {}): ImportedAnnotationEdit {
  return {
    sourceId: "src-1",
    box: { leftPct: 0.25, topPct: 0.5, widthPct: 0.25, heightPct: 0.2 },
    rotationDeg: 0,
    hidden: false,
    ...overrides,
  };
}

describe("isImportedAnnotationEdited", () => {
  it("is false for pristine geometry", () => {
    expect(isImportedAnnotationEdited(annotation())).toBe(false);
  });

  it("detects moves, resizes, rotation, and hides", () => {
    expect(isImportedAnnotationEdited(annotation({ left: 110 }))).toBe(true);
    expect(isImportedAnnotationEdited(annotation({ width: 190 }))).toBe(true);
    expect(isImportedAnnotationEdited(annotation({ rotation: 15 }))).toBe(true);
    expect(isImportedAnnotationEdited(annotation({ hidden: true }))).toBe(true);
  });

  it("treats 360°-wrapped rotation as pristine", () => {
    expect(isImportedAnnotationEdited(annotation({ rotation: 360 }))).toBe(false);
    expect(isImportedAnnotationEdited(annotation({ rotation: 359.995 }))).toBe(
      false,
    );
  });
});

describe("edit round trip", () => {
  it("current edit re-applies to the same geometry", () => {
    const moved = annotation({ left: 240, top: 90, rotation: 30 });
    const snapshot = currentImportedAnnotationEdit(moved, PAGE_W, PAGE_H);
    const restored = applyImportedAnnotationEdit(
      annotation(),
      snapshot,
      PAGE_W,
      PAGE_H,
    );
    expect(restored.left).toBeCloseTo(240, 4);
    expect(restored.top).toBeCloseTo(90, 4);
    expect(restored.width).toBeCloseTo(200, 4);
    expect(restored.height).toBeCloseTo(120, 4);
    expect(restored.rotation).toBeCloseTo(30, 4);
    expect(restored.hidden).toBe(false);
    // sourceBox never changes — the mask stays over the baked copy.
    expect(restored.sourceBox).toEqual(annotation().sourceBox);
  });

  it("applies hidden tombstones and skips mismatched source ids", () => {
    const result = applyImportedAnnotationEdits(
      [annotation(), annotation({ id: "src-2" })],
      [edit({ hidden: true })],
      PAGE_W,
      PAGE_H,
    );
    expect(result[0]!.hidden).toBe(true);
    expect(result[1]!.hidden).toBeUndefined();
  });
});

describe("clampImportedBoxToPage", () => {
  it("shifts an out-of-bounds box back inside the page", () => {
    expect(
      clampImportedBoxToPage(
        { left: -20, top: 550, width: 100, height: 100 },
        PAGE_W,
        PAGE_H,
      ),
    ).toEqual({ left: 0, top: 500, width: 100, height: 100 });
  });

  it("shrinks a box larger than the page", () => {
    const clamped = clampImportedBoxToPage(
      { left: 0, top: 0, width: 2000, height: 90 },
      PAGE_W,
      PAGE_H,
    );
    expect(clamped.width).toBe(PAGE_W);
    expect(clamped.left).toBe(0);
  });
});

describe("liveTransformToPageSpace", () => {
  it("divides translations and pivots by userScale, keeps scale factors", () => {
    expect(liveTransformToPageSpace({ kind: "move", dx: 30, dy: -12 }, 2)).toEqual(
      { kind: "move", dx: 15, dy: -6 },
    );
    const resize = liveTransformToPageSpace(
      {
        kind: "resize",
        scaleX: 1.5,
        scaleY: 0.5,
        anchorX: 100,
        anchorY: 60,
        angleDeg: 0,
        centerX: 200,
        centerY: 120,
      },
      2,
    );
    expect(resize).toMatchObject({
      scaleX: 1.5,
      scaleY: 0.5,
      anchorX: 50,
      anchorY: 30,
      centerX: 100,
      centerY: 60,
    });
    const rotate = liveTransformToPageSpace(
      { kind: "rotate", angleDeg: 45, cx: 100, cy: 50 },
      2,
    );
    expect(rotate).toMatchObject({ angleDeg: 45, cx: 50, cy: 25 });
  });
});

describe("transformedImportedAnnotationGeometry", () => {
  it("moves the box without touching rotation", () => {
    const { box, rotationDeg } = transformedImportedAnnotationGeometry(
      annotation({ rotation: 20 }),
      { kind: "move", dx: 40, dy: -10 },
    );
    expect(box).toEqual({ left: 140, top: 50, width: 200, height: 120 });
    expect(rotationDeg).toBe(20);
  });

  it("scales the box about the anchor", () => {
    const { box } = transformedImportedAnnotationGeometry(annotation(), {
      kind: "resize",
      scaleX: 2,
      scaleY: 0.5,
      anchorX: 100,
      anchorY: 60,
      angleDeg: 0,
      centerX: 200,
      centerY: 120,
    });
    expect(box).toEqual({ left: 100, top: 60, width: 400, height: 60 });
  });

  it("rotates the center around the pivot and accumulates the angle", () => {
    // Center is (200, 120); pivot (200, 220); screen-space (y-down) +90°
    // sends the center clockwise to (300, 220).
    const { box, rotationDeg } = transformedImportedAnnotationGeometry(
      annotation({ rotation: 10 }),
      { kind: "rotate", angleDeg: 90, cx: 200, cy: 220 },
    );
    expect(box.left + box.width / 2).toBeCloseTo(300, 6);
    expect(box.top + box.height / 2).toBeCloseTo(220, 6);
    expect(box.width).toBe(200);
    expect(rotationDeg).toBeCloseTo(100, 6);
  });
});

describe("importedAnnotationEditForGeometry", () => {
  it("normalizes to percent-of-page and clamps into bounds", () => {
    const built = importedAnnotationEditForGeometry({
      sourceId: "src-1",
      box: { left: -10, top: 60, width: 200, height: 120 },
      rotationDeg: 725,
      hidden: false,
      pageW: PAGE_W,
      pageH: PAGE_H,
    });
    expect(built.box.leftPct).toBe(0);
    expect(built.box.widthPct).toBeCloseTo(0.25, 6);
    expect(built.box.heightPct).toBeCloseTo(0.2, 6);
    expect(built.rotationDeg).toBeCloseTo(5, 6);
    expect(validateImportedAnnotationEdit(built)).toBeNull();
  });
});

describe("validateImportedAnnotationEdit", () => {
  it("accepts a valid edit", () => {
    expect(validateImportedAnnotationEdit(edit())).toBeNull();
  });

  it("rejects malformed payloads", () => {
    expect(validateImportedAnnotationEdit(null)).toBeTruthy();
    expect(validateImportedAnnotationEdit({})).toBeTruthy();
    expect(
      validateImportedAnnotationEdit(edit({ sourceId: "" })),
    ).toBeTruthy();
    expect(
      validateImportedAnnotationEdit(edit({ sourceId: "x".repeat(300) })),
    ).toBeTruthy();
    expect(
      validateImportedAnnotationEdit(
        edit({ box: { leftPct: -0.1, topPct: 0, widthPct: 0.5, heightPct: 0.5 } }),
      ),
    ).toBeTruthy();
    expect(
      validateImportedAnnotationEdit(
        edit({ box: { leftPct: 0.8, topPct: 0, widthPct: 0.5, heightPct: 0.5 } }),
      ),
    ).toBe("Edit box exceeds page bounds.");
    expect(
      validateImportedAnnotationEdit(
        edit({ box: { leftPct: 0, topPct: 0, widthPct: 0, heightPct: 0.5 } }),
      ),
    ).toBe("Invalid edit box size.");
    expect(
      validateImportedAnnotationEdit(edit({ rotationDeg: 360 })),
    ).toBe("Invalid edit rotation.");
    expect(
      validateImportedAnnotationEdit(edit({ rotationDeg: Number.NaN })),
    ).toBeTruthy();
    expect(
      validateImportedAnnotationEdit(
        edit({ hidden: "yes" as unknown as boolean }),
      ),
    ).toBe("Invalid edit hidden flag.");
  });
});

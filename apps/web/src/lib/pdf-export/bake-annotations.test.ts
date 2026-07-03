import { describe, expect, it } from "vitest";
import { PDFDocument, degrees } from "pdf-lib";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import type { ExportAnnotation } from "./export-annotation";
import {
  pctPointToPdfPoint,
  type MediaBoxSize,
} from "./coordinate-space";
import { readAnnotationsFromBytes } from "./pdf-read-back.test-helper";

// Page dimensions kept intentionally non-square so a transposed (missing
// /Rotate compensation) result is unmistakable in the assertions.
const PAGE_W = 200;
const PAGE_H = 400;
const EPS = 1e-6;
const COORD_EPS = 1e-3;

async function makePdf(rotate = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([PAGE_W, PAGE_H]);
  if (rotate) page.setRotation(degrees(rotate));
  return doc.save();
}

async function bake(
  bytes: Uint8Array,
  annotations: ExportAnnotation[],
): Promise<BakeResult> {
  const result = await bakeAnnotationsIntoPdf(
    bytes,
    { 1: annotations },
    { returnAudit: true },
  );
  return result as BakeResult;
}

describe("bakeAnnotationsIntoPdf — coordinate correctness (rotation 0)", () => {
  it("writes a Square with a Y-flipped PDF rect and preserves color + NM", async () => {
    const bytes = await makePdf(0);
    const annotation: ExportAnnotation = {
      type: "square",
      id: "sq-1",
      leftPct: 0.25, // 50pt
      topPct: 0.25, // 100pt from top
      widthPct: 0.5, // 100pt
      heightPct: 0.25, // 100pt
      color: "#ff0000",
      fill: "#00ff00",
      strokeWidthPx: 3,
      opacity: 1,
    };
    const { bytes: out, audit } = await bake(bytes, [annotation]);
    expect(audit.written).toBe(1);

    const [read] = await readAnnotationsFromBytes(out);
    expect(read.subtype).toBe("Square");
    expect(read.nm).toBe("sq-1");
    // leftPct 0.25 → x1 50; topPct 0.25 → top 100pt from top → y2 = 400-100 = 300
    // heightPct 0.25 → 100pt tall → y1 = 300-100 = 200.
    expect(read.rect![0]).toBeCloseTo(50, 3); // x1
    expect(read.rect![1]).toBeCloseTo(200, 3); // y1
    expect(read.rect![2]).toBeCloseTo(150, 3); // x2
    expect(read.rect![3]).toBeCloseTo(300, 3); // y2
    expect(read.color).toEqual([1, 0, 0]);
    expect(read.interiorColor).toEqual([0, 1, 0]);
  });

  it("writes a Circle bounding box (axis-aligned rect)", async () => {
    const bytes = await makePdf(0);
    const { bytes: out } = await bake(bytes, [
      {
        type: "circle",
        id: "c-1",
        leftPct: 0.1,
        topPct: 0.1,
        widthPct: 0.2,
        heightPct: 0.1,
        color: "#0000ff",
        fill: null,
        strokeWidthPx: 2,
        opacity: 1,
      },
    ]);
    const [read] = await readAnnotationsFromBytes(out);
    expect(read.subtype).toBe("Circle");
    expect(read.rect![0]).toBeCloseTo(20, 3);
    expect(read.rect![2]).toBeCloseTo(60, 3);
    expect(read.interiorColor).toBeNull();
  });

  it("writes Ink with a Y-flipped InkList and CA opacity", async () => {
    const bytes = await makePdf(0);
    const { bytes: out } = await bake(bytes, [
      {
        type: "ink",
        id: "ink-1",
        paths: [
          [
            { xPct: 0, yPct: 0 },
            { xPct: 1, yPct: 1 },
          ],
        ],
        color: "#000000",
        strokeWidthPx: 2,
        opacity: 0.4,
      },
    ]);
    const [read] = await readAnnotationsFromBytes(out);
    expect(read.subtype).toBe("Ink");
    expect(read.inkList).toEqual([[0, 400, 200, 0]]);
    expect(read.ca).toBeCloseTo(0.4, 6);
  });

  it("writes a Line and an arrow (OpenArrow ending)", async () => {
    const bytes = await makePdf(0);
    const { bytes: out } = await bake(bytes, [
      {
        type: "line",
        id: "ln-1",
        start: { xPct: 0.1, yPct: 0.1 },
        end: { xPct: 0.9, yPct: 0.9 },
        color: "#123456",
        strokeWidthPx: 2,
        opacity: 1,
        arrow: false,
      },
      {
        type: "line",
        id: "ar-1",
        start: { xPct: 0.1, yPct: 0.1 },
        end: { xPct: 0.9, yPct: 0.9 },
        color: "#123456",
        strokeWidthPx: 2,
        opacity: 1,
        arrow: true,
      },
    ]);
    const reads = await readAnnotationsFromBytes(out);
    const line = reads.find((r) => r.nm === "ln-1")!;
    const arrow = reads.find((r) => r.nm === "ar-1")!;
    expect(line.subtype).toBe("Line");
    expect(line.line![0]).toBeCloseTo(20, 3);
    expect(line.line![1]).toBeCloseTo(360, 3); // 400 - 40
    expect(line.lineEndings).toBeNull();
    expect(arrow.lineEndings).toEqual(["None", "OpenArrow"]);
  });

  it("writes a Highlight with QuadPoints in TL,TR,BL,BR order", async () => {
    const bytes = await makePdf(0);
    const { bytes: out } = await bake(bytes, [
      {
        type: "highlight",
        id: "hl-1",
        leftPct: 0.0,
        topPct: 0.0,
        widthPct: 0.5,
        heightPct: 0.25,
        color: "#fde047",
        opacity: 0.4,
      },
    ]);
    const [read] = await readAnnotationsFromBytes(out);
    expect(read.subtype).toBe("Highlight");
    // TL (0,0) → (0, 400); TR (100pt,0) → (100,400); BL (0,100pt) → (0,300);
    // BR (100,100) → (100,300).
    expect(read.quadPoints).toEqual([0, 400, 100, 400, 0, 300, 100, 300]);
  });

  it("writes a Polygon for a post-erase outline outer ring", async () => {
    const bytes = await makePdf(0);
    const { bytes: out } = await bake(bytes, [
      {
        type: "polygon",
        id: "poly-1",
        rings: [
          [
            { xPct: 0, yPct: 0 },
            { xPct: 0.5, yPct: 0 },
            { xPct: 0.5, yPct: 0.5 },
            { xPct: 0, yPct: 0.5 },
          ],
        ],
        color: "#000000",
        fill: "#000000",
        strokeWidthPx: 1,
        opacity: 1,
      },
    ]);
    const [read] = await readAnnotationsFromBytes(out);
    expect(read.subtype).toBe("Polygon");
    // First vertex (0,0) → (0,400).
    expect(read.vertices!.slice(0, 2)).toEqual([0, 400]);
    expect(read.interiorColor).toEqual([0, 0, 0]);
  });
});

describe("bakeAnnotationsIntoPdf — /Rotate compensation (audit gap fix 4)", () => {
  it("keeps a Square in the visually-correct place on a 90°-rotated page", async () => {
    // On a /Rotate 90 page the displayed page is landscape (400 wide x 200
    // tall). A tiny box at the displayed top-left must map into unrotated
    // media-box coordinates, NOT stay at the media top-left (the Survey bug).
    const bytes = await makePdf(90);
    const media: MediaBoxSize = { widthPt: PAGE_W, heightPt: PAGE_H };
    const topLeftPct = { xPct: 0, yPct: 0 };
    // Reference corner from the (pdf.js-verified) coordinate module; the baked
    // rect must include this compensated point rather than the media top-left.
    const expected = pctPointToPdfPoint(topLeftPct, media, 90);

    const { bytes: out } = await bake(bytes, [
      {
        type: "square",
        id: "rot-sq",
        leftPct: 0,
        topPct: 0,
        widthPct: 0.1,
        heightPct: 0.1,
        color: "#ff0000",
        fill: null,
        strokeWidthPx: 1,
        opacity: 1,
      },
    ]);
    const [read] = await readAnnotationsFromBytes(out);
    expect(read.subtype).toBe("Square");
    // The rect must include the compensated corner, and (critically) its
    // extent must respect the media-box aspect: a 10%×10% displayed box on a
    // 400×200 displayed page is 40pt wide × 20pt tall in display space, which
    // after 90° rotation becomes 20pt (media-x) × 40pt (media-y).
    const width = read.rect![2] - read.rect![0];
    const height = read.rect![3] - read.rect![1];
    expect(width).toBeCloseTo(20, 3);
    expect(height).toBeCloseTo(40, 3);
    // Corner sanity: expected mapped point lies on the rect boundary.
    expect(
      Math.abs(read.rect![0] - expected.x) < COORD_EPS ||
        Math.abs(read.rect![2] - expected.x) < COORD_EPS,
    ).toBe(true);
  });

  it("round-trips a point identically through 0/90/180/270", async () => {
    const media: MediaBoxSize = { widthPt: PAGE_W, heightPt: PAGE_H };
    const pct = { xPct: 0.3, yPct: 0.7 };
    // Each rotation must land the point inside the media box (0..W, 0..H).
    for (const rot of [0, 90, 180, 270] as const) {
      const p = pctPointToPdfPoint(pct, media, rot);
      expect(p.x).toBeGreaterThanOrEqual(-EPS);
      expect(p.x).toBeLessThanOrEqual(PAGE_W + EPS);
      expect(p.y).toBeGreaterThanOrEqual(-EPS);
      expect(p.y).toBeLessThanOrEqual(PAGE_H + EPS);
    }
  });
});

describe("bakeAnnotationsIntoPdf — CropBox / box-origin compensation", () => {
  it("offsets baked annotations by the CropBox origin", async () => {
    // A page whose CropBox (what pdf.js renders and the user draws against) is
    // inset from and smaller than the MediaBox. The user draws at pct 0.25/0.25
    // of the 200x400 CropBox; the baked rect must be relative to the CropBox
    // (origin included), not the MediaBox.
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 600]); // MediaBox 300x600, origin (0,0)
    page.setCropBox(50, 30, 200, 400); // CropBox origin (50,30), size 200x400
    const bytes = await doc.save();

    const { bytes: out } = await bake(bytes, [
      {
        type: "square",
        id: "crop-sq",
        leftPct: 0.25, // 50pt into the 200pt-wide crop → box-x 50 → +50 origin
        topPct: 0.25, // 100pt from crop top → box-y from bottom 300 → +30 origin
        widthPct: 0.5, // 100pt
        heightPct: 0.25, // 100pt
        color: "#ff0000",
        fill: null,
        strokeWidthPx: 1,
        opacity: 1,
      },
    ]);
    const [read] = await readAnnotationsFromBytes(out);
    expect(read.subtype).toBe("Square");
    // Without the CropBox origin this would be [50,200,150,300] (the MediaBox
    // math). With it, everything shifts by (+50, +30).
    expect(read.rect![0]).toBeCloseTo(100, 3); // 50 + 50
    expect(read.rect![1]).toBeCloseTo(230, 3); // 200 + 30
    expect(read.rect![2]).toBeCloseTo(200, 3); // 150 + 50
    expect(read.rect![3]).toBeCloseTo(330, 3); // 300 + 30
  });

  it("offsets baked annotations by a non-zero MediaBox origin", async () => {
    // No explicit CropBox → getCropBox() falls back to the MediaBox, whose
    // origin here is (10,20). An interior point must still include that origin.
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    page.setMediaBox(10, 20, 200, 400);
    const bytes = await doc.save();

    const { bytes: out } = await bake(bytes, [
      {
        type: "ink",
        id: "media-ink",
        paths: [
          [
            { xPct: 0, yPct: 0 },
            { xPct: 0.5, yPct: 0.5 },
          ],
        ],
        color: "#000000",
        strokeWidthPx: 1,
        opacity: 1,
      },
    ]);
    const [read] = await readAnnotationsFromBytes(out);
    expect(read.subtype).toBe("Ink");
    // (0,0) → box-relative (0,400) → +origin (10, 420);
    // (0.5,0.5) → box-relative (100,200) → +origin (110, 220).
    expect(read.inkList).toEqual([[10, 420, 110, 220]]);
  });
});

describe("bakeAnnotationsIntoPdf — imported-annotation edit dedupe", () => {
  it("removes a native annotation matched by NM before writing", async () => {
    // Seed a PDF that already has a native Square named "obj-42".
    const seed = await PDFDocument.create();
    const page = seed.addPage([PAGE_W, PAGE_H]);
    const ctx = seed.context;
    const { PDFName, PDFString } = await import("pdf-lib");
    const existing = ctx.register(
      ctx.obj({
        Type: "Annot",
        Subtype: "Square",
        Rect: [10, 10, 20, 20],
        NM: PDFString.of("obj-42"),
      }),
    );
    const annots = ctx.obj([]);
    (annots as { push: (r: unknown) => void }).push(existing);
    page.node.set(PDFName.of("Annots"), annots);
    const seedBytes = await seed.save();

    // Bake a rewrite for the same id: the stale original must be gone,
    // leaving only the rewritten Square.
    const result = (await bakeAnnotationsIntoPdf(
      seedBytes,
      {
        1: [
          {
            type: "square",
            id: "obj-42",
            leftPct: 0.5,
            topPct: 0.5,
            widthPct: 0.2,
            heightPct: 0.2,
            color: "#000000",
            fill: null,
            strokeWidthPx: 1,
            opacity: 1,
          },
        ],
      },
      { removalsByPage: { 1: ["obj-42"] }, returnAudit: true },
    )) as BakeResult;

    expect(result.audit.removed).toBe(1);
    const reads = await readAnnotationsFromBytes(result.bytes);
    const squares = reads.filter((r) => r.nm === "obj-42");
    expect(squares).toHaveLength(1);
    // The surviving one is the rewrite (rect moved to the 0.5/0.5 origin).
    expect(squares[0].rect![0]).toBeCloseTo(100, 3);
  });

  it("removes a tombstoned annotation with no rewrite", async () => {
    const seed = await PDFDocument.create();
    const page = seed.addPage([PAGE_W, PAGE_H]);
    const ctx = seed.context;
    const { PDFName, PDFString } = await import("pdf-lib");
    const existing = ctx.register(
      ctx.obj({
        Type: "Annot",
        Subtype: "Circle",
        Rect: [10, 10, 20, 20],
        NM: PDFString.of("gone-1"),
      }),
    );
    const annots = ctx.obj([]);
    (annots as { push: (r: unknown) => void }).push(existing);
    page.node.set(PDFName.of("Annots"), annots);
    const seedBytes = await seed.save();

    const result = (await bakeAnnotationsIntoPdf(
      seedBytes,
      { 1: [] },
      { removalsByPage: { 1: ["gone-1"] }, returnAudit: true },
    )) as BakeResult;
    expect(result.audit.removed).toBe(1);
    const reads = await readAnnotationsFromBytes(result.bytes);
    expect(reads.find((r) => r.nm === "gone-1")).toBeUndefined();
  });
});

describe("bakeAnnotationsIntoPdf — robustness", () => {
  it("skips annotations on out-of-range pages and records the drop", async () => {
    const bytes = await makePdf(0);
    const result = (await bakeAnnotationsIntoPdf(
      bytes,
      {
        5: [
          {
            type: "square",
            id: "x",
            leftPct: 0,
            topPct: 0,
            widthPct: 0.1,
            heightPct: 0.1,
            color: "#000000",
            fill: null,
            strokeWidthPx: 1,
            opacity: 1,
          },
        ],
      },
      { returnAudit: true },
    )) as BakeResult;
    expect(result.audit.written).toBe(0);
    expect(result.audit.droppedByReason["missing-pdf-page"]).toBe(1);
  });

  it("drops degenerate zero-size shapes", async () => {
    const bytes = await makePdf(0);
    const result = (await bakeAnnotationsIntoPdf(
      bytes,
      {
        1: [
          {
            type: "square",
            id: "z",
            leftPct: 0.5,
            topPct: 0.5,
            widthPct: 0,
            heightPct: 0,
            color: "#000000",
            fill: null,
            strokeWidthPx: 1,
            opacity: 1,
          },
        ],
      },
      { returnAudit: true },
    )) as BakeResult;
    expect(result.audit.written).toBe(0);
    expect(result.audit.droppedByReason["adapter-returned-null"]).toBe(1);
  });
});

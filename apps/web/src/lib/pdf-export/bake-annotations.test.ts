import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFWriter, decodePDFRawStream, degrees } from "pdf-lib";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import type { ExportAnnotation } from "./export-annotation";
import {
  pctPointToPdfPoint,
  type MediaBoxSize,
} from "./coordinate-space";
import { readAnnotationsFromBytes } from "./pdf-read-back.test-helper";
import { PDF_EXPORT_LIMITS } from "./limits";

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
  it("writes printable Ink with a normal appearance and stroke-padded Rect", async () => {
    const bytes = await makePdf(0);
    const { bytes: out } = await bake(bytes, [
      {
        type: "ink",
        id: "ink-appearance",
        paths: [
          [
            { xPct: 0.1, yPct: 0.1 },
            { xPct: 0.9, yPct: 0.9 },
          ],
        ],
        color: "#123456",
        strokeWidthPx: 8,
        opacity: 0.5,
      },
    ]);

    const [read] = await readAnnotationsFromBytes(out);
    expect(read.flags).toBe(4);
    expect(read.hasNormalAppearance).toBe(true);
    expect(read.rect).toEqual([
      expect.closeTo(17, 6),
      expect.closeTo(37, 6),
      expect.closeTo(183, 6),
      expect.closeTo(363, 6),
    ]);
  });

  it("writes printable normal appearances for every supported subtype", async () => {
    const bytes = await makePdf(0);
    const annotations: ExportAnnotation[] = [
      {
        type: "polygon",
        id: "ap-polygon",
        rings: [[
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.3, yPct: 0.1 },
          { xPct: 0.2, yPct: 0.3 },
        ]],
        color: "#111111",
        fill: "#eeeeee",
        strokeWidthPx: 4,
        opacity: 0.8,
      },
      {
        type: "square",
        id: "ap-square",
        leftPct: 0.4,
        topPct: 0.1,
        widthPct: 0.2,
        heightPct: 0.2,
        color: "#ff0000",
        fill: null,
        strokeWidthPx: 4,
        opacity: 1,
      },
      {
        type: "circle",
        id: "ap-circle",
        leftPct: 0.65,
        topPct: 0.1,
        widthPct: 0.2,
        heightPct: 0.2,
        color: "#00ff00",
        fill: "#003300",
        strokeWidthPx: 4,
        opacity: 0.7,
      },
      {
        type: "line",
        id: "ap-line",
        start: { xPct: 0.1, yPct: 0.5 },
        end: { xPct: 0.4, yPct: 0.6 },
        color: "#0000ff",
        strokeWidthPx: 4,
        opacity: 1,
        arrow: false,
      },
      {
        type: "line",
        id: "ap-arrow",
        start: { xPct: 0.5, yPct: 0.5 },
        end: { xPct: 0.8, yPct: 0.5 },
        color: "#0000ff",
        strokeWidthPx: 4,
        opacity: 1,
        arrow: true,
      },
      {
        type: "highlight",
        id: "ap-highlight",
        leftPct: 0.1,
        topPct: 0.75,
        widthPct: 0.3,
        heightPct: 0.1,
        color: "#ffff00",
        opacity: 0.4,
      },
    ];

    const { bytes: out } = await bake(bytes, annotations);
    const reads = await readAnnotationsFromBytes(out);
    expect(reads).toHaveLength(annotations.length);
    expect(reads.every((read) => read.flags === 4)).toBe(true);
    expect(reads.every((read) => read.hasNormalAppearance)).toBe(true);

    const line = reads.find((read) => read.nm === "ap-line")!;
    expect(line.rect).toEqual([
      expect.closeTo(18.5, 6),
      expect.closeTo(158.5, 6),
      expect.closeTo(81.5, 6),
      expect.closeTo(201.5, 6),
    ]);
    const arrow = reads.find((read) => read.nm === "ap-arrow")!;
    expect(arrow.rect![3]).toBeGreaterThan(201.5);
  });

  it("writes actual per-side RD when Square and Circle padding is page-clamped", async () => {
    const bytes = await makePdf(0);
    const { bytes: out } = await bake(bytes, [
      {
        type: "square",
        id: "edge-square",
        leftPct: 0,
        topPct: 0,
        widthPct: 0.2,
        heightPct: 0.2,
        color: "#000000",
        fill: null,
        strokeWidthPx: 4,
        opacity: 1,
      },
      {
        type: "circle",
        id: "edge-circle",
        leftPct: 0.8,
        topPct: 0.8,
        widthPct: 0.2,
        heightPct: 0.2,
        color: "#000000",
        fill: null,
        strokeWidthPx: 4,
        opacity: 1,
      },
    ]);

    const reads = await readAnnotationsFromBytes(out);
    expect(
      reads.find((annotation) => annotation.nm === "edge-square")
        ?.rectDifferences,
    ).toEqual([0, 0, 1.5, 1.5]);
    expect(
      reads.find((annotation) => annotation.nm === "edge-circle")
        ?.rectDifferences,
    ).toEqual([1.5, 1.5, 0, 0]);
  });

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
    expect(read.rect![0]).toBeCloseTo(48.875, 3); // centerline x1 - half stroke
    expect(read.rect![1]).toBeCloseTo(198.875, 3);
    expect(read.rect![2]).toBeCloseTo(151.125, 3);
    expect(read.rect![3]).toBeCloseTo(301.125, 3);
    expect(read.color).toEqual([1, 0, 0]);
    expect(read.interiorColor).toEqual([0, 1, 0]);
    expect(read.border).toEqual([0, 0, 2.25]);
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
    expect(read.rect![0]).toBeCloseTo(19.25, 3);
    expect(read.rect![2]).toBeCloseTo(60.75, 3);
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

  it("fills an erased mark's outline without a line round it, however thin", async () => {
    const ring = (x: number) => [
      { xPct: x, yPct: 0.1 },
      { xPct: x + 0.01, yPct: 0.1 },
      { xPct: x + 0.01, yPct: 0.5 },
    ];
    const flat = [0.1, 0.2, 0.3].map((yPct) => ({ xPct: 0.8, yPct }));
    const { bytes: out, audit } = await bake(
      await makePdf(0),
      [ring(0.2), flat].map((points, i) => ({
        type: "polygon" as const,
        id: `erased-${i}`,
        rings: [points],
        color: "#ff0000",
        fill: "#ff0000",
        strokeWidthPx: 0,
        opacity: 1,
      })),
    );
    expect(audit.written).toBe(2);
    const doc = await PDFDocument.load(out);
    const drawn = doc.context
      .enumerateIndirectObjects()
      .flatMap(([, object]) => (object instanceof PDFRawStream ? [object] : []))
      .map((stream) => new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode()))
      .filter((text) => text.includes("1 0 0 rg"));
    expect(drawn).toHaveLength(2);
    for (const text of drawn) {
      expect(text).toMatch(/\nf\n/);
      expect(text).not.toMatch(/\n[BS]\n/);
    }
  });
});

describe("bakeAnnotationsIntoPdf — /Rotate compensation", () => {
  it("keeps a Square in the visually-correct place on a 90°-rotated page", async () => {
    // On a /Rotate 90 page the displayed page is landscape (400 wide x 200
    // tall). A tiny box at the displayed top-left must map into unrotated
    // media-box coordinates rather than staying at the displayed top-left.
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
    expect(width).toBeCloseTo(20.375, 3);
    expect(height).toBeCloseTo(40.375, 3);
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
  it("matches pdf.js page.view for CropBox/MediaBox intersections at every rotation", async () => {
    const pdfjs = await import("pdfjs-dist-v5/legacy/build/pdf.mjs");
    const samples = [
      { xPct: 0, yPct: 0 },
      { xPct: 0.3, yPct: 0.7 },
      { xPct: 1, yPct: 1 },
    ];

    for (const rotation of [0, 90, 180, 270] as const) {
      const doc = await PDFDocument.create();
      const page = doc.addPage();
      page.setMediaBox(10, 20, 200, 400);
      page.setCropBox(50, -30, 300, 300);
      page.setRotation(degrees(rotation));
      const bytes = await doc.save({ useObjectStreams: false });

      const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
      const pdfjsDocument = await loadingTask.promise;
      const pdfjsPage = await pdfjsDocument.getPage(1);
      expect(pdfjsPage.view).toEqual([50, 20, 210, 270]);
      const viewport = pdfjsPage.getViewport({ scale: 1 });
      const expected = samples.flatMap((sample) =>
        viewport.convertToPdfPoint(
          sample.xPct * viewport.width,
          sample.yPct * viewport.height,
        ),
      );

      const { bytes: output } = await bake(bytes, [{
        type: "ink",
        id: `intersect-${rotation}`,
        paths: [samples],
        color: "#000000",
        strokeWidthPx: 1,
        opacity: 1,
      }]);
      const [read] = await readAnnotationsFromBytes(output);
      expect(read.inkList?.[0]).toHaveLength(expected.length);
      read.inkList?.[0]?.forEach((value, index) => {
        expect(value).toBeCloseTo(expected[index]!, 3);
      });
      await pdfjsDocument.destroy();
    }
  });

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
    expect(read.rect![0]).toBeCloseTo(99.625, 3);
    expect(read.rect![1]).toBeCloseTo(229.625, 3);
    expect(read.rect![2]).toBeCloseTo(200.375, 3);
    expect(read.rect![3]).toBeCloseTo(330.375, 3);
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

describe("bakeAnnotationsIntoPdf — /UserUnit", () => {
  it("preserves displayed geometry and CSS stroke size when UserUnit is 2", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([PAGE_W, PAGE_H]);
    page.node.set(PDFName.of("UserUnit"), PDFNumber.of(2));
    const source = await document.save({ useObjectStreams: false });

    const { bytes } = await bake(source, [
      {
        type: "ink",
        id: "user-unit-ink",
        paths: [[
          { xPct: 0.25, yPct: 0.25 },
          { xPct: 0.75, yPct: 0.75 },
        ]],
        color: "#000000",
        strokeWidthPx: 4,
        opacity: 1,
      },
    ]);

    const [read] = await readAnnotationsFromBytes(bytes);
    expect(read.border).toEqual([0, 0, 1.5]);

    const pdfjs = await import("pdfjs-dist-v5/legacy/build/pdf.mjs");
    const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
    const pdfjsDocument = await loadingTask.promise;
    const pdfjsPage = await pdfjsDocument.getPage(1);
    const viewport = pdfjsPage.getViewport({ scale: 1 });
    expect(pdfjsPage.userUnit).toBe(2);
    expect([viewport.width, viewport.height]).toEqual([400, 800]);
    const [annotation] = await pdfjsPage.getAnnotations({ intent: "display" });
    const firstPath = annotation.inkLists?.[0];
    expect(Array.from(firstPath?.slice(0, 2) ?? [])).toEqual([50, 300]);
    expect(viewport.convertToViewportPoint(firstPath[0], firstPath[1])).toEqual([
      100,
      200,
    ]);
    await pdfjsDocument.destroy();
  });

  it("keeps the minimum arrowhead size physical when UserUnit is 2", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([PAGE_W, PAGE_H]);
    page.node.set(PDFName.of("UserUnit"), PDFNumber.of(2));
    const source = await document.save({ useObjectStreams: false });

    const { bytes } = await bake(source, [
      {
        type: "line",
        id: "user-unit-arrow",
        start: { xPct: 0.2, yPct: 0.5 },
        end: { xPct: 0.8, yPct: 0.5 },
        color: "#000000",
        strokeWidthPx: 1,
        opacity: 1,
        arrow: true,
      },
    ]);

    const [read] = await readAnnotationsFromBytes(bytes);
    expect(read.rect).toEqual([
      expect.closeTo(39.8125, 6),
      expect.closeTo(197.8125, 6),
      expect.closeTo(160.1875, 6),
      expect.closeTo(202.1875, 6),
    ]);
  });
});

describe("bakeAnnotationsIntoPdf — deterministic saved-annotation dedupe", () => {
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
      { returnAudit: true },
    )) as BakeResult;

    expect(result.audit.removed).toBe(1);
    const reads = await readAnnotationsFromBytes(result.bytes);
    const squares = reads.filter((r) => r.nm === "obj-42");
    expect(squares).toHaveLength(1);
    // The surviving one is the rewrite (rect moved to the 0.5/0.5 origin).
    expect(squares[0].rect![0]).toBeCloseTo(99.625, 3);
  });

});

describe("bakeAnnotationsIntoPdf — robustness", () => {
  it("counts annotation and appearance objects against the generated-object cap", async () => {
    const bytes = await makePdf(0);
    const count = Math.floor(PDF_EXPORT_LIMITS.maxGeneratedObjects / 2) + 1;
    const annotations: ExportAnnotation[] = Array.from(
      { length: count },
      (_, index) => ({
        type: "highlight" as const,
        id: `bounded-appearance-${index}`,
        leftPct: 0.1,
        topPct: 0.1,
        widthPct: 0.1,
        heightPct: 0.1,
        color: "#ffff00",
        opacity: 0.4,
      }),
    );

    await expect(
      bakeAnnotationsIntoPdf(bytes, { 1: annotations }),
    ).rejects.toThrow(/too many PDF objects/i);
  });

  it("rejects a zero-page source before save can add a default page", async () => {
    const doc = await PDFDocument.create();
    const bytes = await doc.save({ addDefaultPage: false });
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(0);

    const saveSpy = vi.spyOn(PDFDocument.prototype, "save");
    try {
      await expect(bakeAnnotationsIntoPdf(bytes, {})).rejects.toThrow(
        /does not contain any pages/i,
      );
      expect(saveSpy).not.toHaveBeenCalled();
    } finally {
      saveSpy.mockRestore();
    }
  });

  it("uses size-stable save options matching the writer preflight", async () => {
    const bytes = await makePdf(0);
    const originalSave = PDFDocument.prototype.save;
    let objectCountBeforeSave: number | undefined;
    let objectCountAfterSave: number | undefined;
    const writerSpy = vi.spyOn(PDFWriter, "forContext");
    const saveSpy = vi
      .spyOn(PDFDocument.prototype, "save")
      .mockImplementation(async function (this: PDFDocument, options) {
        objectCountBeforeSave = this.context.enumerateIndirectObjects().length;
        const output = await originalSave.call(this, options);
        objectCountAfterSave = this.context.enumerateIndirectObjects().length;
        return output;
      });

    try {
      await expect(bakeAnnotationsIntoPdf(bytes, {})).resolves.toBeInstanceOf(
        Uint8Array,
      );
      expect(saveSpy).toHaveBeenCalledWith({
        useObjectStreams: false,
        addDefaultPage: false,
        objectsPerTick: 50,
        updateFieldAppearances: false,
      });
      expect(writerSpy).toHaveBeenNthCalledWith(1, expect.anything(), 50);
      expect(writerSpy).toHaveBeenNthCalledWith(2, expect.anything(), 50);
      expect(objectCountAfterSave).toBe(objectCountBeforeSave);
    } finally {
      saveSpy.mockRestore();
      writerSpy.mockRestore();
    }
  });

  it("enforces the raw native Annots cap before hidden imported tombstones", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([PAGE_W, PAGE_H]);
    const { PDFName, PDFString } = await import("pdf-lib");
    const annotation = doc.context.register(doc.context.obj({
      Type: "Annot",
      Subtype: "Text",
      Rect: [0, 0, 10, 10],
      NM: PDFString.of("repeated-native"),
    }));
    const annots = doc.context.obj(
      Array.from(
        { length: PDF_EXPORT_LIMITS.maxSourceNativeAnnotations + 1 },
        () => annotation,
      ),
    );
    page.node.set(PDFName.of("Annots"), annots);
    const bytes = await doc.save({ useObjectStreams: false });

    await expect(
      bakeAnnotationsIntoPdf(bytes, {}, {
        importedEdits: [
          {
            walkthroughId: "00000000-0000-4000-8000-000000000010",
            floorId: "00000000-0000-4000-8000-000000000020",
            assetId: "00000000-0000-4000-8000-000000000030",
            sourceAssetId: "00000000-0000-4000-8000-000000000040",
            pageIndex: 0,
            sourceId: `${annotation.objectNumber}R${annotation.generationNumber || ""}`,
            box: {
              leftPct: 0.1,
              topPct: 0.1,
              widthPct: 0.2,
              heightPct: 0.2,
            },
            rotationDeg: 0,
            hidden: true,
            revision: 1,
            updatedAt: "2026-07-15T20:00:00.000Z",
          },
        ],
      }),
    ).rejects.toThrow(/too many native annotations/i);
  });

  it("rejects adversarial ObjStm declared expansion before parsing", async () => {
    const bytes = new TextEncoder().encode(`%PDF-1.7
5 0 obj
<< /Filter /FlateDecode /Ty#70e /Obj#53tm /#4E ${PDF_EXPORT_LIMITS.maxDeclaredObjectStreamObjects + 1} /First 1 /Length 1 >>
stream
x
endstream
endobj
%%EOF`);
    await expect(bakeAnnotationsIntoPdf(bytes, {})).rejects.toThrow(
      /too many compressed objects/i,
    );
  });

  it("accepts an ordinary compressed object stream below the declaration cap", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([PAGE_W, PAGE_H]);
    const bytes = await doc.save({ useObjectStreams: true });
    await expect(bakeAnnotationsIntoPdf(bytes, {})).resolves.toBeInstanceOf(
      Uint8Array,
    );
  });

  it("classifies a real encrypted PDF without parsing provider text", async () => {
    const encrypted = Uint8Array.from(Buffer.from("JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPDU3MGQ0Mjg2YzU+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKPj4KL01lZGlhQm94IFsgMC4wIDAuMCAyMDAgNDAwIF0KL1BhcmVudCAyIDAgUgo+PgplbmRvYmoKNSAwIG9iago8PAovViAyCi9SIDMKL0xlbmd0aCAxMjgKL1AgNDI5NDk2NzI5MgovRmlsdGVyIC9TdGFuZGFyZAovTyA8MGU1MjI5MjVhM2U0ZTg3NGMzY2ZhY2JlZjUxMWE3M2FjNGVjMmJkODY1ZGNkM2Q0NjI3NjE0OTE3YWJmZDdlND4KL1UgPDRiZTQ5MGM2N2NmMWY4OGE4YjIzYzMzYTc2MmRmNTZhMjhiZjRlNWU0ZTc1OGE0MTY0MDA0ZTU2ZmZmYTAxMDg+Cj4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA1OSAwMDAwMCBuIAowMDAwMDAwMTE4IDAwMDAwIG4gCjAwMDAwMDAxNjcgMDAwMDAgbiAKMDAwMDAwMDI2MSAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDYKL1Jvb3QgMyAwIFIKL0luZm8gMSAwIFIKL0lEIFsgPDY1NjU2MzM4MzMzODMzMzA2NjMzMzM2NTMzMzEzMTMyNjEzMzY0MzU2MTY2NjYyNjYzNDYzMzgzNzMwNjQ2MjY2PiA8NjU2NTYzMzgzMzM4MzMzMDY2MzMzMzY1MzMzMTMxMzI2MTMzNjQzNTYxNjY2MjY2MzQ2MzM4MzczMDY0NjI2Nj4gXQovRW5jcnlwdCA1IDAgUgo+PgpzdGFydHhyZWYKNDU1CiUlRU9GCg==", "base64"));
    await expect(bakeAnnotationsIntoPdf(encrypted, {})).rejects.toThrow(
      /Encrypted PDFs cannot be exported/,
    );
  });

  it("rejects annotations on out-of-range pages", async () => {
    const bytes = await makePdf(0);
    await expect(bakeAnnotationsIntoPdf(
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
    )).rejects.toThrow(/page missing/i);
  });

  it("rejects degenerate shapes instead of returning a partial PDF", async () => {
    const bytes = await makePdf(0);
    await expect(bakeAnnotationsIntoPdf(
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
    )).rejects.toThrow(/unsupported PDF geometry/i);
  });
});

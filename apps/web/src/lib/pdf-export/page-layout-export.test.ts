import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFHexString, PDFDocument, PDFName, PDFRawStream, type PDFRef, StandardFonts, degrees } from "pdf-lib";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import type { ExportAnnotationsByPage } from "./export-annotation";

const floorId = "00000000-0000-4000-8000-000000000020";
const assetId = "00000000-0000-4000-8000-000000000021";

async function threePagePdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of ["ALPHA", "BRAVO", "CHARLIE"]) {
    const page = doc.addPage([200 + label.length, 300]);
    page.drawText(label, { x: 20, y: 150, size: 12, font });
  }
  return doc.save({ useObjectStreams: false });
}

async function pageWidths(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => page.getWidth());
}

describe("page order in exported PDFs", () => {
  it("puts pages in display order and leaves deleted pages out, content and all", async () => {
    const source = await threePagePdf();
    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      pageLayout: {
        floorId,
        assetId,
        order: [
          { floorId, assetId, pageIndex: 2 },
          { floorId, assetId, pageIndex: 0 },
          { floorId, assetId, pageIndex: 1, hidden: true },
        ],
      },
    })) as BakeResult;
    // Widths identify the pages: ALPHA 205, BRAVO 205, CHARLIE 207.
    expect(await pageWidths(result.bytes)).toEqual([207, 205]);
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPage(0).node.get(PDFName.of("Parent"))).toBeDefined();
    // The deleted page and its drawing are gone from the file, not just unlinked.
    const before = await PDFDocument.load(source);
    const bravo = before.getPage(1);
    const contentRefs = (index: number) =>
      (before.getPage(index).node.lookup(PDFName.of("Contents"), PDFArray).asArray() as PDFRef[]);
    expect(contentRefs(1).length).toBeGreaterThan(0);
    expect(doc.context.lookup(bravo.ref)).toBeUndefined();
    for (const ref of contentRefs(1)) expect(doc.context.lookup(ref)).toBeUndefined();
    for (const ref of contentRefs(2)) expect(doc.context.lookup(ref)).toBeDefined();
  });

  it("leaves out a deleted page's scan, and keeps the others' (KAL-1017)", async () => {
    const doc = await PDFDocument.create();
    const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    for (let index = 0; index < 3; index += 1) {
      const scan = await doc.embedPng(pixel);
      doc.addPage([300, 200]).drawImage(scan, { x: 0, y: 0, width: 300, height: 200 });
    }
    const source = await doc.save();
    const { bytes } = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      pageLayout: {
        floorId,
        assetId,
        order: [0, 1, 2].map((pageIndex) => ({ floorId, assetId, pageIndex, ...(pageIndex === 1 ? { hidden: true } : {}) })),
      },
    })) as BakeResult;
    const scans = async (pdf: Uint8Array) => (await PDFDocument.load(pdf)).context.enumerateIndirectObjects().filter(([, object]) =>
      object instanceof PDFRawStream && object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")).length;
    expect(await scans(bytes)).toBe(((await scans(source)) / 3) * 2);
  });

  it("takes out the bookmarks and links that open a left-out page (KAL-1017)", async () => {
    const doc = await PDFDocument.create();
    const pages = [doc.addPage(), doc.addPage()];
    const root = doc.context.nextRef();
    const items = pages.map((page, index) => doc.context.register(doc.context.obj({
      Title: PDFHexString.fromText(`Level ${index + 1}`), Parent: root, Dest: [page.ref, "Fit"],
    })));
    doc.context.lookup(items[0], PDFDict).set(PDFName.of("Next"), items[1]!);
    doc.context.lookup(items[1], PDFDict).set(PDFName.of("Prev"), items[0]!);
    doc.context.assign(root, doc.context.obj({ Type: "Outlines", First: items[0], Last: items[1], Count: 2 }));
    doc.catalog.set(PDFName.of("Outlines"), root);
    pages[1]!.node.set(PDFName.of("Annots"), doc.context.obj([doc.context.register(doc.context.obj({
      Type: "Annot", Subtype: "Link", Rect: [0, 0, 10, 10], Dest: [pages[0]!.ref, "Fit"],
    }))]));
    const bytes = (await bakeAnnotationsIntoPdf(await doc.save(), {}, {
      pageLayout: {
        floorId,
        assetId,
        order: [{ floorId, assetId, pageIndex: 0, hidden: true }, { floorId, assetId, pageIndex: 1 }],
      },
    })) as Uint8Array;
    const out = await PDFDocument.load(bytes);
    const outlines = out.catalog.lookup(PDFName.of("Outlines"), PDFDict);
    const first = outlines.lookup(PDFName.of("First"), PDFDict);
    expect(first.lookup(PDFName.of("Title"), PDFHexString).decodeText()).toBe("Level 2");
    expect(first.has(PDFName.of("Next"))).toBe(false);
    expect(first.lookup(PDFName.of("Dest"), PDFArray).get(0)).toBe(out.getPage(0).ref);
    expect(out.getPage(0).node.Annots()?.size() ?? 0).toBe(0);
  });

  it("keeps the file as it is when nothing moved", async () => {
    const source = await threePagePdf();
    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      pageLayout: { floorId, assetId, order: [] },
    })) as BakeResult;
    expect(await pageWidths(result.bytes)).toEqual([205, 205, 207]);
  });

  it("skips marks on deleted pages", async () => {
    const source = await threePagePdf();
    const annotationsByPage: ExportAnnotationsByPage = {
      "2": [
        {
          id: "00000000-0000-4000-8000-000000000099",
          kind: "ink",
          pageIndex: 1,
          color: { r: 1, g: 0, b: 0 },
          opacity: 1,
          widthPt: 2,
          paths: [[{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.5, yPct: 0.5 }]],
        } as never,
      ],
    };
    const result = (await bakeAnnotationsIntoPdf(source, annotationsByPage, {
      returnAudit: true,
      pageLayout: {
        floorId,
        assetId,
        order: [{ floorId, assetId, pageIndex: 1, hidden: true }],
      },
    })) as BakeResult;
    expect(result.audit.written).toBe(0);
    expect(await pageWidths(result.bytes)).toEqual([205, 207]);
  });

  it("refuses to export a file whose pages are all deleted", async () => {
    const source = await threePagePdf();
    await expect(
      bakeAnnotationsIntoPdf(source, {}, {
        pageLayout: {
          floorId,
          assetId,
          order: [0, 1, 2].map((pageIndex) => ({ floorId, assetId, pageIndex, hidden: true as const })),
        },
      }),
    ).rejects.toThrow("Every page of this file is deleted");
  });

  it("adds the view turn to each turned page, on top of its own /Rotate", async () => {
    const doc = await PDFDocument.load(await threePagePdf());
    doc.getPage(2).setRotation(degrees(90));
    const source = await doc.save({ useObjectStreams: false });
    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      pageLayout: {
        floorId,
        assetId,
        order: [
          { floorId, assetId, pageIndex: 0, rotation: 90 },
          { floorId, assetId, pageIndex: 2, rotation: 270 },
          { floorId, assetId, pageIndex: 1 },
        ],
      },
    })) as BakeResult;
    const out = await PDFDocument.load(result.bytes);
    expect(out.getPages().map((page) => [page.getWidth(), page.getRotation().angle])).toEqual([
      [205, 90],
      [207, 0],
      [205, 0],
    ]);
  });

  it("adds blank pages at their spot, sized like their source page, with their marks", async () => {
    const source = await threePagePdf();
    const ink = (id: string) => ({
      type: "ink" as const,
      id,
      color: "#ff0000",
      opacity: 1,
      strokeWidthPx: 2,
      paths: [[{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.5, yPct: 0.5 }]],
    });
    const annotations: ExportAnnotationsByPage = {
      1000002: [ink("00000000-0000-4000-8000-0000000000b1")],
      1000003: [ink("00000000-0000-4000-8000-0000000000b2")],
    };
    const result = (await bakeAnnotationsIntoPdf(source, annotations, {
      returnAudit: true,
      pageLayout: {
        floorId,
        assetId,
        order: [
          { floorId, assetId, pageIndex: 0 },
          { floorId, assetId, pageIndex: 1000001, sourcePageIndex: 2, blank: true },
          { floorId, assetId, pageIndex: 1 },
          { floorId, assetId, pageIndex: 2 },
          { floorId, assetId, pageIndex: 1000002, sourcePageIndex: 2, blank: true, hidden: true },
        ],
      },
    })) as BakeResult;
    expect(await pageWidths(result.bytes)).toEqual([205, 207, 205, 207]);
    const doc = await PDFDocument.load(result.bytes);
    // The mark on the shown blank page lands on it; the deleted blank page and its mark are left out.
    expect(result.audit.written).toBe(1);
    const annotated = doc.getPages().map((page) => {
      const annots = page.node.lookup(PDFName.of("Annots"));
      return annots instanceof PDFArray ? annots.size() : 0;
    });
    expect(annotated).toEqual([0, 1, 0, 0]);
  });

  it("gives a blank page its picked size", async () => {
    const result = (await bakeAnnotationsIntoPdf(await threePagePdf(), {}, {
      returnAudit: true,
      pageLayout: {
        floorId,
        assetId,
        order: [
          { floorId, assetId, pageIndex: 0 },
          { floorId, assetId, pageIndex: 1000001, sourcePageIndex: 2, blank: true, widthPt: 2592, heightPt: 1728 },
          { floorId, assetId, pageIndex: 1 },
          { floorId, assetId, pageIndex: 2 },
        ],
      },
    })) as BakeResult;
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPages().map((page) => [page.getWidth(), page.getHeight()])[1]).toEqual([2592, 1728]);
  });

  it("adds a copy of a page at its spot, with the file's own marks, and points its edits at the copy", async () => {
    const doc = await PDFDocument.load(await threePagePdf());
    const square = (x: number) =>
      doc.context.register(
        doc.context.obj({ Type: "Annot", Subtype: "Square", Rect: [x, 10, x + 20, 30] }),
      );
    const kept = square(10);
    const hiddenOnCopy = square(50);
    doc.getPage(2).node.set(PDFName.of("Annots"), doc.context.obj([kept, hiddenOnCopy]));
    const source = await doc.save({ useObjectStreams: false });
    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      importedEdits: [
        {
          walkthroughId: "00000000-0000-4000-8000-000000000010",
          floorId,
          assetId,
          sourceAssetId: assetId,
          pageIndex: 1000001,
          sourceId: `${hiddenOnCopy.objectNumber}R`,
          box: { leftPct: 0.1, topPct: 0.1, widthPct: 0.2, heightPct: 0.2 },
          rotationDeg: 0,
          hidden: true,
          revision: 1,
          updatedAt: "2026-11-14T00:00:00.000Z",
        },
        {
          walkthroughId: "00000000-0000-4000-8000-000000000010", floorId, assetId, sourceAssetId: assetId,
          pageIndex: 1000001, sourceId: "copy:00000000-0000-4000-8000-000000000098",
          copySourceId: `${hiddenOnCopy.objectNumber}R`,
          box: { leftPct: .4, topPct: .3, widthPct: .1, heightPct: .1 },
          rotationDeg: 0, hidden: false, style: { lineStyle: "dashDot" },
          revision: 1, updatedAt: "2026-11-14T00:00:00.000Z",
        },
      ],
      pageLayout: {
        floorId,
        assetId,
        order: [
          { floorId, assetId, pageIndex: 0 },
          { floorId, assetId, pageIndex: 1000001, sourcePageIndex: 2 },
          { floorId, assetId, pageIndex: 1 },
          { floorId, assetId, pageIndex: 2 },
          { floorId, assetId, pageIndex: 1000002, sourcePageIndex: 1, hidden: true },
        ],
      },
    })) as BakeResult;
    expect(await pageWidths(result.bytes)).toEqual([205, 207, 205, 207]);
    const out = await PDFDocument.load(result.bytes);
    const annotCount = (index: number) => {
      const annots = out.getPage(index).node.lookup(PDFName.of("Annots"));
      return annots instanceof PDFArray ? annots.size() : 0;
    };
    // The duplicate uses the copied page's own object, even when that original was then hidden.
    expect([annotCount(1), annotCount(3)]).toEqual([2, 2]);
    const duplicate = out.getPage(1).node.lookup(PDFName.of("Annots"), PDFArray).lookup(1, PDFDict);
    expect(duplicate.lookup(PDFName.of("NM"), PDFHexString).decodeText()).toBe("copy:00000000-0000-4000-8000-000000000098");
    expect(duplicate.lookup(PDFName.of("BS"), PDFDict).lookup(PDFName.of("D"))?.toString()).toBe("[ 11 4 2 4 ]");
    expect(result.audit.removed).toBe(1);
  });

  it("prints a template page's lines, and leaves a plain blank page empty", async () => {
    const added = (n: number, more: object) => ({ floorId, assetId, pageIndex: 1_000_000 + n, sourcePageIndex: 0, blank: true as const, ...more });
    const bytes = await bakeAnnotationsIntoPdf(await threePagePdf(), {}, {
      pageLayout: { floorId, assetId, order: [{ floorId, assetId, pageIndex: 0 }, added(1, { paper: "notebook" }), added(2, {}), added(3, { paper: "a-paper-from-later" })] },
    });
    const pages = (await PDFDocument.load(bytes as Uint8Array)).getPages();
    expect(pages.map((page) => page.getSize())).toEqual([205, 205, 205, 205, 205, 207].map((width) => ({ width, height: 300 })));
    expect(pages.slice(1, 4).map((page) => Boolean(page.node.Contents()))).toEqual([true, false, false]);
  });
});

describe("Export PDF's pages and Plain (KAL-1001)", () => {
  it("keeps only the picked pages, counted as shown, and takes the PDF's own marks off a plain copy", async () => {
    const doc = await PDFDocument.load(await threePagePdf());
    const mark = (Subtype: string) => doc.context.register(doc.context.obj({ Type: "Annot", Subtype, Rect: [0, 0, 9, 9] }));
    for (const page of doc.getPages()) page.node.set(PDFName.of("Annots"), doc.context.obj([mark("Square"), mark("Link")]));
    const source = await doc.save({ useObjectStreams: false });
    const layout = {
      floorId,
      assetId,
      // Shown: CHARLIE, ALPHA. Page 1 is CHARLIE.
      order: [
        { floorId, assetId, pageIndex: 2 },
        { floorId, assetId, pageIndex: 0 },
        { floorId, assetId, pageIndex: 1, hidden: true as const },
      ],
      pages: [1],
    };
    const subtypes = async (plain: boolean) => {
      const result = (await bakeAnnotationsIntoPdf(source, {}, { returnAudit: true, pageLayout: { ...layout, plain } })) as BakeResult;
      expect(await pageWidths(result.bytes)).toEqual([207]);
      const annots = (await PDFDocument.load(result.bytes)).getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
      return Array.from({ length: annots.size() }, (_, i) => annots.lookup(i, PDFDict).get(PDFName.of("Subtype"))?.toString());
    };
    expect(await subtypes(false)).toEqual(["/Square", "/Link"]);
    expect(await subtypes(true)).toEqual(["/Link"]);
  });
});

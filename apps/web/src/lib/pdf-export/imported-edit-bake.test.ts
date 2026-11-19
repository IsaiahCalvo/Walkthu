import { describe, expect, it } from "vitest";
import {
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
} from "pdf-lib";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import { IMPORTED_SHAPE_FRAME_TAG, readImportedShapeFrame } from "../imported-shape-frame";
import { PDF_EXPORT_LIMITS } from "./limits";

function pdfjsId(ref: { objectNumber: number; generationNumber: number }) {
  return `${ref.objectNumber}R${ref.generationNumber || ""}`;
}

function edit(
  sourceId: string,
  overrides: Partial<ConfirmedImportedPdfAnnotationEdit> = {},
): ConfirmedImportedPdfAnnotationEdit {
  return {
    walkthroughId: "00000000-0000-4000-8000-000000000010",
    floorId: "00000000-0000-4000-8000-000000000020",
    assetId: "00000000-0000-4000-8000-000000000030",
    sourceAssetId: "00000000-0000-4000-8000-000000000040",
    pageIndex: 0,
    sourceId,
    box: { leftPct: 0.1, topPct: 0.1, widthPct: 0.2, heightPct: 0.2 },
    rotationDeg: 0,
    hidden: true,
    revision: 1,
    updatedAt: "2026-07-15T20:00:00.000Z",
    ...overrides,
  };
}

describe("bakeAnnotationsIntoPdf — imported PDF edits", () => {
  it("removes a hidden annotation by exact PDF.js ref and preserves similar refs/names", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([200, 400]);
    const target = document.context.register(
      document.context.obj({
        Type: "Annot",
        Subtype: "Square",
        Rect: [10, 10, 30, 30],
        NM: PDFString.of("not-the-source-id"),
      }),
    );
    const preserved = document.context.register(
      document.context.obj({
        Type: "Annot",
        Subtype: "Square",
        Rect: [40, 40, 60, 60],
        NM: PDFString.of(pdfjsId(target)),
      }),
    );
    page.node.set(PDFName.of("Annots"), document.context.obj([target, preserved]));
    const source = await document.save({ useObjectStreams: false });

    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      importedEdits: [edit(pdfjsId(target))],
    })) as BakeResult;

    expect(result.audit.removed).toBe(1);
    const output = await PDFDocument.load(result.bytes);
    const annots = output.getPage(0).node.lookup(PDFName.of("Annots"));
    expect(annots).toBeInstanceOf(PDFArray);
    const refs = (annots as PDFArray).asArray();
    expect(refs).toHaveLength(1);
    const remaining = output.context.lookup(refs[0]!) as PDFDict;
    expect(
      remaining.lookup(PDFName.of("NM"))?.toString(),
    ).toContain(pdfjsId(target));
  });

  it("treats an already-absent hidden annotation as an idempotent no-op", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([200, 400]);
    const unrelated = document.context.register(
      document.context.obj({
        Type: "Annot",
        Subtype: "Square",
        Rect: [40, 40, 60, 60],
      }),
    );
    page.node.set(PDFName.of("Annots"), document.context.obj([unrelated]));
    const source = await document.save({ useObjectStreams: false });

    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      importedEdits: [edit("999R")],
    })) as BakeResult;

    expect(result.audit).toMatchObject({ removed: 0, updated: 0 });
    const output = await PDFDocument.load(result.bytes);
    const annots = output.getPage(0).node.lookup(PDFName.of("Annots"));
    expect((annots as PDFArray).size()).toBe(1);
  });

  it("treats a hidden edit on a page with no Annots array as already removed", async () => {
    const document = await PDFDocument.create();
    document.addPage([200, 400]);
    const source = await document.save({ useObjectStreams: false });

    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      importedEdits: [edit("999R")],
    })) as BakeResult;

    expect(result.audit).toMatchObject({ removed: 0, updated: 0 });
  });

  it("fails closed when a hidden source ref appears more than once", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([200, 400]);
    const target = document.context.register(
      document.context.obj({
        Type: "Annot",
        Subtype: "Square",
        Rect: [10, 10, 30, 30],
      }),
    );
    page.node.set(PDFName.of("Annots"), document.context.obj([target, target]));
    const source = await document.save({ useObjectStreams: false });

    await expect(
      bakeAnnotationsIntoPdf(source, {}, {
        importedEdits: [edit(pdfjsId(target))],
      }),
    ).rejects.toThrow(/no longer matches the source PDF/i);
  });

  it("updates a visible native Square in place without duplicating it", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([200, 400]);
    const appearance = document.context.register(
      document.context.flateStream("1 0 0 rg 0 0 20 20 re f", {
        Type: "XObject",
        Subtype: "Form",
        FormType: 1,
        BBox: [0, 0, 20, 20],
        Matrix: [1, 0, 0, 1, 0, 0],
        Resources: {},
      }),
    );
    const target = document.context.register(
      document.context.obj({
        Type: "Annot",
        Subtype: "Square",
        Rect: [10, 10, 30, 30],
        RD: [1, 2, 3, 4],
        F: 0,
        AP: { N: appearance },
      }),
    );
    page.node.set(PDFName.of("Annots"), document.context.obj([target]));
    const source = await document.save({ useObjectStreams: false });

    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      importedEdits: [
        edit(pdfjsId(target), {
          hidden: false,
          box: {
            leftPct: 0.1,
            topPct: 0.2,
            widthPct: 0.3,
            heightPct: 0.4,
          },
        }),
      ],
    })) as BakeResult;

    expect(result.audit.removed).toBe(0);
    expect(result.audit.updated).toBe(1);
    const output = await PDFDocument.load(result.bytes);
    const annots = output.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray;
    expect(annots.size()).toBe(1);
    const updated = output.context.lookup(annots.get(0)) as PDFDict;
    const rect = updated.lookup(PDFName.of("Rect")) as PDFArray;
    expect(
      rect.asArray().map((value) => (value as PDFNumber).asNumber()),
    ).toEqual([
      expect.closeTo(20, 6),
      expect.closeTo(160, 6),
      expect.closeTo(80, 6),
      expect.closeTo(320, 6),
    ]);
    expect(
      (updated.lookup(PDFName.of("F")) as PDFNumber).asNumber(),
    ).toBe(4);
    expect(updated.has(PDFName.of("RD"))).toBe(false);

    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loadingTask = pdfjs.getDocument({ data: result.bytes.slice() });
    const pdfjsDocument = await loadingTask.promise;
    const pdfjsPage = await pdfjsDocument.getPage(1);
    const [annotation] = await pdfjsPage.getAnnotations({ intent: "display" });
    expect(annotation).toMatchObject({
      id: pdfjsId(target),
      hasAppearance: true,
      annotationFlags: 4,
    });
    expect(annotation.rect).toEqual([
      expect.closeTo(20, 6),
      expect.closeTo(160, 6),
      expect.closeTo(80, 6),
      expect.closeTo(320, 6),
    ]);
    const operatorList = await pdfjsPage.getOperatorList({
      intent: "display",
      annotationMode: pdfjs.AnnotationMode.ENABLE,
    });
    const beginIndex = operatorList.fnArray.indexOf(pdfjs.OPS.beginAnnotation);
    expect(beginIndex).toBeGreaterThanOrEqual(0);
    expect(operatorList.argsArray[beginIndex]?.[2]).toEqual([
      expect.closeTo(3, 6),
      0,
      0,
      expect.closeTo(8, 6),
      expect.closeTo(20, 6),
      expect.closeTo(160, 6),
    ]);
    await pdfjsDocument.destroy();
  });

  it("updates a visible native Circle in place with its appearance intact", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([200, 400]);
    const appearance = document.context.register(
      document.context.flateStream(
        [
          "1 0 0 rg",
          "20 10 m",
          "20 15.522847 15.522847 20 10 20 c",
          "4.477153 20 0 15.522847 0 10 c",
          "0 4.477153 4.477153 0 10 0 c",
          "15.522847 0 20 4.477153 20 10 c",
          "h",
          "f",
        ].join("\n"),
        {
          Type: "XObject",
          Subtype: "Form",
          FormType: 1,
          BBox: [0, 0, 20, 20],
          Resources: {},
        },
      ),
    );
    const target = document.context.register(
      document.context.obj({
        Type: "Annot",
        Subtype: "Circle",
        Rect: [10, 10, 30, 30],
        RD: [1, 2, 3, 4],
        AP: { N: appearance },
      }),
    );
    page.node.set(PDFName.of("Annots"), document.context.obj([target]));
    const source = await document.save({ useObjectStreams: false });

    const result = (await bakeAnnotationsIntoPdf(source, {}, {
      returnAudit: true,
      importedEdits: [
        edit(pdfjsId(target), {
          hidden: false,
          box: {
            leftPct: 0.2,
            topPct: 0.25,
            widthPct: 0.4,
            heightPct: 0.5,
          },
        }),
      ],
    })) as BakeResult;

    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loadingTask = pdfjs.getDocument({ data: result.bytes.slice() });
    const pdfjsDocument = await loadingTask.promise;
    const pdfjsPage = await pdfjsDocument.getPage(1);
    const annotations = await pdfjsPage.getAnnotations({ intent: "display" });
    expect(annotations).toHaveLength(1);
    expect(annotations[0]).toMatchObject({
      id: pdfjsId(target),
      subtype: "Circle",
      hasAppearance: true,
      annotationFlags: 4,
    });
    expect(annotations[0]!.rect).toEqual([
      expect.closeTo(40, 6),
      expect.closeTo(100, 6),
      expect.closeTo(120, 6),
      expect.closeTo(300, 6),
    ]);
    const output = await PDFDocument.load(result.bytes);
    const outputAnnots = output
      .getPage(0)
      .node.lookup(PDFName.of("Annots")) as PDFArray;
    const updated = output.context.lookup(outputAnnots.get(0)) as PDFDict;
    expect(updated.has(PDFName.of("RD"))).toBe(false);
    const operatorList = await pdfjsPage.getOperatorList({
      intent: "display",
      annotationMode: pdfjs.AnnotationMode.ENABLE,
    });
    expect(operatorList.fnArray).toContain(pdfjs.OPS.beginAnnotation);
    const pathIndex = operatorList.fnArray.indexOf(pdfjs.OPS.constructPath);
    expect(pathIndex).toBeGreaterThanOrEqual(0);
    const pathArguments = operatorList.argsArray[pathIndex]!;
    expect(pathArguments[0]).toBe(pdfjs.OPS.fill);
    const pathBuffer = pathArguments[1][0] as Float32Array;
    expect(pathBuffer).toHaveLength(32);
    expect(
      Array.from(pathBuffer).filter((token) => token === 2),
    ).toHaveLength(4);
    await pdfjsDocument.destroy();
  });

  it.each([0, 90])("renders an imported 37° rectangle around its center on a %i° page", async (pageAngle) => {
    const document = await PDFDocument.create();
    const page = document.addPage([200, 200]);
    page.setRotation(degrees(pageAngle));
    const form = document.context.register(document.context.flateStream(
      "/Ink cs 1 0 0 sc 5 10 22 11 re f",
      {
        Type: "XObject", Subtype: "Form", BBox: [5, 10, 27, 21], Matrix: [2, 0, 0, 3, 7, 11],
        Resources: { ColorSpace: { Ink: PDFName.of("DeviceRGB") } },
      },
    ));
    const target = document.context.register(document.context.obj({
      Type: "Annot", Subtype: "Square", Rect: [10, 10, 32, 21],
      Contents: PDFString.of("Keep the survey note"), AP: { N: form, R: form },
    }));
    page.node.set(PDFName.of("Annots"), document.context.obj([target]));
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    let bytes: Uint8Array = await document.save();
    for (const angle of [37, 68, 0]) {
      const result = (await bakeAnnotationsIntoPdf(bytes, {}, {
        returnAudit: true,
        importedEdits: [edit(pdfjsId(target), {
          hidden: false, rotationDeg: angle,
          box: { leftPct: .2, topPct: .4, widthPct: .6, heightPct: .2 },
        })],
      })) as BakeResult;
      bytes = result.bytes;
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      try {
        const exported = await doc.getPage(1);
        const [annotation] = await exported.getAnnotations();
        expect(annotation).toMatchObject({ id: pdfjsId(target), hasAppearance: true, subtype: "Square" });
        expect(annotation.contentsObj.str).toBe("Keep the survey note");
        const viewport = exported.getViewport({ scale: 1 });
        const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect);
        const ops = await exported.getOperatorList();
        const frame = readImportedShapeFrame(ops, ops.fnArray.indexOf(pdfjs.OPS.beginAnnotation), {
          left: Math.min(x1!, x2!), top: Math.min(y1!, y2!), width: Math.abs(x2! - x1!), height: Math.abs(y2! - y1!),
        }, viewport.rotation);
        expect(frame).toEqual({
          left: expect.closeTo(40), top: expect.closeTo(80), width: expect.closeTo(120),
          height: expect.closeTo(40), rotation: expect.closeTo(angle),
        });
        const factory = doc.canvasFactory as {
          create(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
        };
        const { canvas, context } = factory.create(viewport.width, viewport.height);
        await exported.render({ canvas, viewport, annotationMode: pdfjs.AnnotationMode.ENABLE }).promise;
        const rgb = (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data).slice(0, 3);
        const dx = 45 * Math.cos(angle * Math.PI / 180);
        const dy = 45 * Math.sin(angle * Math.PI / 180);
        expect(rgb(100, 100)).toEqual([255, 0, 0]);
        expect(rgb(100 + dx, 100 + dy)).toEqual([255, 0, 0]);
        expect(rgb(100 - dx, 100 - dy)).toEqual([255, 0, 0]);
        expect(rgb(100 + dy, 100 - dx)).toEqual([255, 255, 255]);
        expect(rgb(100 - dy, 100 + dx)).toEqual([255, 255, 255]);
      } finally {
        await doc.destroy();
      }
    }
  });

  it.each([
    { tag: "ForeignArt", matrix: [1, 0, 0, 1, 0, 0], height: 10 },
    { tag: IMPORTED_SHAPE_FRAME_TAG, matrix: [-1, 0, 0, 1, 0, 0], height: 10 },
    { tag: IMPORTED_SHAPE_FRAME_TAG, matrix: [1, 0, 0.5, 1, 0, 0], height: 10 },
    { tag: IMPORTED_SHAPE_FRAME_TAG, matrix: [1, 0, 0, 1, 0, 0], height: 15 },
  ])("preserves conventional selection for unrecognized appearance geometry ($tag, $matrix, $height)", ({ tag, matrix, height }) => {
    const ops = {
      fnArray: [80, 70, 10, 12],
      argsArray: [["4R", null, null, matrix], [tag], [], [20, 0, 0, 10, 0, 0]],
    };
    expect(readImportedShapeFrame(ops, 0, { left: 2, top: 5, width: 20, height }, 0)).toBeUndefined();
  });

  it("removes hidden edits for every controlled subtype", async () => {
    for (const subtype of [
      "Circle",
      "FreeText",
      "Highlight",
      "Ink",
      "Line",
      "Polygon",
      "PolyLine",
      "Redact",
      "Square",
      "Squiggly",
      "Stamp",
      "StrikeOut",
      "Underline",
    ]) {
      const document = await PDFDocument.create();
      const page = document.addPage([200, 400]);
      const target = document.context.register(
        document.context.obj({
          Type: "Annot",
          Subtype: subtype,
          Rect: [10, 10, 30, 30],
        }),
      );
      page.node.set(PDFName.of("Annots"), document.context.obj([target]));
      const source = await document.save({ useObjectStreams: false });

      const result = (await bakeAnnotationsIntoPdf(source, {}, {
        returnAudit: true,
        importedEdits: [edit(pdfjsId(target))],
      })) as BakeResult;

      expect(result.audit.removed, subtype).toBe(1);
      const output = await PDFDocument.load(result.bytes);
      const annots = output.getPage(0).node.lookup(PDFName.of("Annots"));
      expect((annots as PDFArray).size(), subtype).toBe(0);
    }
  });

  it("fails visible edits for every unsupported subtype, rotation, or appearance", async () => {
    const cases = [
      ...[
        "FreeText",
        "Highlight",
        "Ink",
        "Line",
        "Polygon",
        "PolyLine",
        "Redact",
        "Squiggly",
        "Stamp",
        "StrikeOut",
        "Underline",
      ].map((subtype) => ({ subtype, rotationDeg: 0, appearance: "stream" })),
      { subtype: "Square", rotationDeg: Number.NaN, appearance: "stream" },
      { subtype: "Square", rotationDeg: 0, appearance: "missing" },
      { subtype: "Circle", rotationDeg: 0, appearance: "stateful" },
    ] as const;

    for (const sample of cases) {
      const document = await PDFDocument.create();
      const page = document.addPage([200, 400]);
      const appearance = document.context.register(
        document.context.flateStream("0 0 20 20 re S", {
          Type: "XObject",
          Subtype: "Form",
          FormType: 1,
          BBox: [0, 0, 20, 20],
          Resources: {},
        }),
      );
      const target = document.context.register(
        document.context.obj({
          Type: "Annot",
          Subtype: sample.subtype,
          Rect: [10, 10, 30, 30],
          AP:
            sample.appearance === "missing"
              ? undefined
              : {
                  N:
                    sample.appearance === "stateful"
                      ? { On: appearance }
                      : appearance,
                },
        }),
      );
      page.node.set(PDFName.of("Annots"), document.context.obj([target]));
      const source = await document.save({ useObjectStreams: false });

      await expect(
        bakeAnnotationsIntoPdf(source, {}, {
          importedEdits: [
            edit(pdfjsId(target), {
              hidden: false,
              rotationDeg: sample.rotationDeg,
            }),
          ],
        }),
        `${sample.subtype}/${sample.rotationDeg}/${sample.appearance}`,
      ).rejects.toThrow(/not supported|no supported normal appearance/i);
    }
  });

  it("rejects a normal appearance that is not a valid Form XObject", async () => {
    const cases = [
      {
        label: "wrong subtype",
        dictionary: {
          Type: "XObject",
          Subtype: "Image",
          BBox: [0, 0, 20, 20],
        },
      },
      {
        label: "missing BBox",
        dictionary: { Type: "XObject", Subtype: "Form" },
      },
      {
        label: "degenerate BBox",
        dictionary: {
          Type: "XObject",
          Subtype: "Form",
          BBox: [0, 0, 0, 20],
        },
      },
    ] as const;

    for (const sample of cases) {
      const document = await PDFDocument.create();
      const page = document.addPage([200, 400]);
      const appearance = document.context.register(
        document.context.flateStream(
          "1 0 0 rg 0 0 20 20 re f",
          sample.dictionary,
        ),
      );
      const target = document.context.register(
        document.context.obj({
          Type: "Annot",
          Subtype: "Square",
          Rect: [10, 10, 30, 30],
          AP: { N: appearance },
        }),
      );
      page.node.set(PDFName.of("Annots"), document.context.obj([target]));
      const source = await document.save({ useObjectStreams: false });

      await expect(
        bakeAnnotationsIntoPdf(source, {}, {
          importedEdits: [
            edit(pdfjsId(target), {
              hidden: false,
            }),
          ],
        }),
        sample.label,
      ).rejects.toThrow(/no supported normal appearance/i);
    }
  });

  it("rejects imported edits beyond the shared annotation-record cap before matching", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([200, 400]);
    const target = document.context.register(
      document.context.obj({
        Type: "Annot",
        Subtype: "Square",
        Rect: [10, 10, 30, 30],
      }),
    );
    page.node.set(PDFName.of("Annots"), document.context.obj([target]));
    const source = await document.save({ useObjectStreams: false });

    await expect(
      bakeAnnotationsIntoPdf(source, {}, {
        importedEdits: Array.from(
          { length: PDF_EXPORT_LIMITS.maxAnnotations + 1 },
          () => edit(pdfjsId(target)),
        ),
      }),
    ).rejects.toThrow(/more than .* annotation records/i);
  });
});

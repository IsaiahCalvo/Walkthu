import { afterEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFString,
  decodePDFRawStream,
  degrees,
} from "pdf-lib";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import type { ExportText } from "./export-annotation";

const sample: ExportText = {
  type: "text",
  id: "formatted-callout",
  leftPct: 0.4,
  topPct: 0.2,
  widthPct: 0.35,
  heightPct: 0.2,
  value: "Inspect wall\nSecond line",
  fontSizePx: 16,
  color: "#123456",
  opacity: 0.8,
  callout: true,
  corners: [
    { xPct: 0.4, yPct: 0.2 },
    { xPct: 0.75, yPct: 0.2 },
    { xPct: 0.75, yPct: 0.4 },
    { xPct: 0.4, yPct: 0.4 },
  ],
  leader: [
    { xPct: 0.4, yPct: 0.3 },
    { xPct: 0.3, yPct: 0.3 },
    { xPct: 0.1, yPct: 0.6 },
  ],
  format: {
    fontFamily: "Times New Roman",
    bold: true,
    italic: true,
    underline: true,
    strike: true,
    textAlign: "center",
    borderColor: "#ff0000",
    borderWidth: 3,
    fillColor: "#ffff00",
    fillOpacity: 0.5,
  },
  lineStyle: "dashed",
};
afterEach(() => vi.unstubAllGlobals());
async function exportAndRead(annotation: ExportText, rotation = 0) {
  const source = await PDFDocument.create();
  const page = source.addPage([792, 612]);
  page.setCropBox(12, 24, 750, 560);
  page.setRotation(degrees(rotation));
  const result = (await bakeAnnotationsIntoPdf(
    await source.save(),
    { 1: [annotation] },
    { returnAudit: true },
  )) as BakeResult;
  const doc = await PDFDocument.load(result.bytes);
  const annotations = doc
    .getPage(0)
    .node.lookup(PDFName.of("Annots"), PDFArray);
  const dict = annotations.lookup(0, PDFDict);
  const ap = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N"));
  if (!(ap instanceof PDFRawStream))
    throw new Error("Missing text appearance stream");
  const contents = dict.lookup(PDFName.of("Contents"));
  return {
    dict,
    ap,
    doc,
    commands: new TextDecoder().decode(decodePDFRawStream(ap).decode()),
    contents:
      contents instanceof PDFHexString || contents instanceof PDFString
        ? contents.decodeText()
        : null,
  };
}
describe("formatted text and callout PDF output", () => {
  it.each([0, 90, 180, 270])(
    "preserves editable text, callout geometry and visible formatted appearance on a cropped page rotated %s",
    async (rotation) => {
      const { dict, ap, commands, contents } = await exportAndRead(
        sample,
        rotation,
      );
      expect(contents).toBe(sample.value);
      expect(dict.lookup(PDFName.of("CL"), PDFArray).size()).toBe(6);
      expect(dict.lookup(PDFName.of("IT"), PDFName).asString()).toBe(
        "/FreeTextCallout",
      );
      expect(dict.lookup(PDFName.of("LE"), PDFName).asString()).toBe(
        "/ClosedArrow",
      );
      expect(commands).toContain("W n");
      expect(commands).toContain("/F1 12 Tf");
      expect(commands.match(/ Tj/g)?.length).toBe(2);
      expect(commands).toContain("[4.5 3] 0 d");
      expect(commands).toContain("/Fill gs");
      const fonts = ap.dict
        .lookup(PDFName.of("Resources"), PDFDict)
        .lookup(PDFName.of("Font"), PDFDict);
      const font = fonts.lookup(PDFName.of("F1"), PDFDict);
      expect(font.lookup(PDFName.of("BaseFont"), PDFName).asString()).toBe(
        "/Times-BoldItalic",
      );
      expect(commands).not.toMatch(/NaN|Infinity|undefined/);
    },
  );
  it("embeds Survey's bundled Unicode fonts and keeps the complete note searchable", async () => {
    const realFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url,
        );
        if (url.protocol === "file:") return new Response(await readFile(url));
        return realFetch(input, init);
      },
    );
    const value = "Roof 屋 ✓ Δ Ж";
    const { contents, ap, commands } = await exportAndRead({
      ...sample,
      value,
    });
    expect(contents).toBe(value);
    expect(
      ap.dict
        .lookup(PDFName.of("Resources"), PDFDict)
        .lookup(PDFName.of("Font"), PDFDict)
        .keys().length,
    ).toBeGreaterThan(1);
    expect(commands).not.toMatch(/NaN|Infinity/);
  });
});

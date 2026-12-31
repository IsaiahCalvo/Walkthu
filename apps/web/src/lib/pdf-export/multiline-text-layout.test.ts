import { describe, expect, it } from "vitest";
import {
  PDFDocument,
  StandardFonts,
  TextAlignment,
  layoutMultilineText,
} from "pdf-lib";
import { layoutMultilineTextFast } from "./multiline-text-layout";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import { readAnnotationsFromBytes } from "./pdf-read-back.test-helper";

const SENTENCE =
  "The ceiling tile above the east stair door is cracked and needs replacing soon. ";

async function fonts() {
  const doc = await PDFDocument.create();
  return {
    doc,
    helvetica: doc.embedStandardFont(StandardFonts.Helvetica),
    bold: doc.embedStandardFont(StandardFonts.HelveticaBold),
    courier: doc.embedStandardFont(StandardFonts.Courier),
  };
}

type Words = { encoded: { toString(): string }; x: number };
type Line = { text: string; width: number; height: number; x: number; y: number } & (Words | { parts: Words[] });

function plain(layout: { lineHeight: number; lines: Line[] }) {
  return {
    lineHeight: layout.lineHeight,
    lines: layout.lines.map((line) => ({
      text: line.text, width: line.width, height: line.height, x: line.x, y: line.y,
      drawn: ("parts" in line ? line.parts : [line]).map((part) => ({ x: part.x, encoded: part.encoded.toString() })),
    })),
  };
}

describe("layoutMultilineTextFast", () => {
  it("breaks lines exactly as pdf-lib's layoutMultilineText does", async () => {
    const { helvetica, bold, courier } = await fonts();
    const samples = [
      "",
      "One",
      "Short note",
      "  leading spaces and trailing spaces  ",
      "Line one\nLine two\r\nLine three\n\nAfter a blank line",
      "AVAVAVAV WAWAWA To Ty Yo kerning pairs that sit right on the edge of the box width",
      "Word followed by many spaces          then more words to wrap across lines",
      "Ends with spaces that should wrap onto a line of their own                                    ",
      SENTENCE.repeat(6),
      "café Ünïcode ñ accents in a WinAnsi string that wraps twice or more in a narrow box",
    ];
    for (const font of [helvetica, bold, courier]) {
      for (const width of [24, 61, 120, 333.3]) {
        for (const alignment of [TextAlignment.Left, TextAlignment.Center, TextAlignment.Right]) {
          for (const text of samples) {
            const options = { font, fontSize: 9.5, alignment, bounds: { x: 2, y: 3, width, height: 400 } };
            const expected = layoutMultilineText(text, options);
            const actual = layoutMultilineTextFast(text, options);
            expect(plain(actual), `${font.name} ${width} ${alignment} ${JSON.stringify(text)}`).toEqual(
              plain(expected),
            );
          }
        }
      }
    }
  });

  it("ends a line after a hyphen, as the page does", async () => {
    const { helvetica } = await fonts();
    const { lines } = layoutMultilineTextFast("New wall-mounted camera", {
      font: helvetica, fontSize: 12, alignment: TextAlignment.Left, bounds: { x: 0, y: 0, width: 60, height: 100 },
    });
    expect(lines.map((line) => line.text)).toEqual(["New wall-", "mounted", "camera"]);
  });

  it("sets a tab on its stop, as the page does, so cells from Excel keep their columns", async () => {
    const { helvetica } = await fonts();
    const { lines } = layoutMultilineTextFast("Tag\tType\tRoom\nC-1\tDome\tLobby", {
      font: helvetica, fontSize: 12, alignment: TextAlignment.Left, bounds: { x: 2, y: 2, width: 400, height: 100 },
    });
    const stop = helvetica.widthOfTextAtSize(" ", 12) * 8;
    // "Type" ends a hair before the second stop, so what follows it goes on to the third.
    for (const line of lines) {
      expect(line.parts.map((part) => part.x)).toEqual([2, 2 + stop, 2 + stop * 3].map((x) => expect.closeTo(x, 5)));
    }
  });

  it("lays out a 4,000-character Text box in well under a second (Walkthru #721)", async () => {
    const { helvetica } = await fonts();
    const text = SENTENCE.repeat(60).slice(0, 4_000);
    const started = performance.now();
    const layout = layoutMultilineTextFast(text, {
      font: helvetica,
      fontSize: 12,
      alignment: TextAlignment.Left,
      bounds: { x: 2, y: 2, width: 200, height: 100_000 },
    });
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(layout.lines.length).toBeGreaterThan(90);
    expect(layout.lines.map((line) => line.text).join(" ").replace(/\s+/g, " ").trim()).toBe(
      text.replace(/\s+/g, " ").trim(),
    );
  });
});

describe("PDF export of a 4,000-character Text box (Walkthru #721)", () => {
  it("bakes the box with all of its words in a few seconds", async () => {
    const source = await PDFDocument.create();
    source.addPage([1224, 792]);
    const text = SENTENCE.repeat(60).slice(0, 4_000);
    const started = performance.now();
    const result = (await bakeAnnotationsIntoPdf(
      await source.save(),
      {
        1: [
          {
            type: "text",
            id: "long-text",
            leftPct: 0.1,
            topPct: 0.1,
            widthPct: 0.3,
            heightPct: 0.1,
            value: text,
            fontSizePx: 13,
            color: "#16324f",
            opacity: 1,
            callout: false,
          },
        ],
      },
      { returnAudit: true },
    )) as BakeResult;
    expect(performance.now() - started).toBeLessThan(5_000);
    expect(result.audit.written).toBe(1);
    const [read] = await readAnnotationsFromBytes(result.bytes);
    expect(read.hasNormalAppearance).toBe(true);
    const rect = read.rect as number[];
    // The box grew to hold every wrapped line rather than cutting the text.
    expect(rect[3]! - rect[1]!).toBeGreaterThan(0.1 * 792);
  });
});

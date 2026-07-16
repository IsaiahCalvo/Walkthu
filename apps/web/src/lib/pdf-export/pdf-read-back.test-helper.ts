// Test-only native annotation reader for round-trip geometry and style checks.

import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import type { PDFDocument } from "pdf-lib";

export type ReadAnnotation = {
  subtype: string;
  nm: string | null;
  rect: number[] | null;
  color: number[] | null;
  interiorColor: number[] | null;
  quadPoints: number[] | null;
  inkList: number[][] | null;
  vertices: number[] | null;
  line: number[] | null;
  lineEndings: string[] | null;
  ca: number | null;
  border: number[] | null;
  rectDifferences: number[] | null;
  flags: number | null;
  hasNormalAppearance: boolean;
};

function numberArray(value: unknown): number[] | null {
  if (!(value instanceof PDFArray)) return null;
  return value.asArray().map((entry) =>
    entry instanceof PDFNumber ? entry.asNumber() : Number.NaN,
  );
}

function nameString(value: unknown): string | null {
  if (value instanceof PDFName) {
    // PDFName.decodeText() strips the leading slash.
    return value.decodeText();
  }
  return null;
}

function textString(value: unknown): string | null {
  const decoded = (value as { decodeText?: () => string } | null)?.decodeText;
  return typeof decoded === "function" ? decoded.call(value) : null;
}

export async function readAnnotationsFromBytes(
  bytes: Uint8Array,
  pageIndex = 0,
): Promise<ReadAnnotation[]> {
  const { PDFDocument } = await import("pdf-lib");
  const doc: PDFDocument = await PDFDocument.load(bytes);
  const page = doc.getPage(pageIndex);
  const annots = page.node.lookup(PDFName.of("Annots"));
  if (!(annots instanceof PDFArray)) return [];

  const out: ReadAnnotation[] = [];
  for (const ref of annots.asArray()) {
    const dict = doc.context.lookup(ref);
    if (!(dict instanceof PDFDict)) continue;

    const subtype = nameString(dict.lookup(PDFName.of("Subtype"))) ?? "Unknown";
    const inkListRaw = dict.lookup(PDFName.of("InkList"));
    let inkList: number[][] | null = null;
    if (inkListRaw instanceof PDFArray) {
      inkList = inkListRaw
        .asArray()
        .map((sub) => numberArray(sub))
        .filter((sub): sub is number[] => sub !== null);
    }
    const lineEndingsRaw = dict.lookup(PDFName.of("LE"));
    let lineEndings: string[] | null = null;
    if (lineEndingsRaw instanceof PDFArray) {
      lineEndings = lineEndingsRaw
        .asArray()
        .map((entry) => nameString(entry))
        .filter((entry): entry is string => entry !== null);
    }
    const caRaw = dict.lookup(PDFName.of("CA"));
    const flagsRaw = dict.lookup(PDFName.of("F"));
    const appearance = dict.lookup(PDFName.of("AP"));
    const normalAppearance =
      appearance instanceof PDFDict
        ? appearance.lookup(PDFName.of("N"))
        : null;

    out.push({
      subtype,
      nm: textString(dict.lookup(PDFName.of("NM"))),
      rect: numberArray(dict.lookup(PDFName.of("Rect"))),
      color: numberArray(dict.lookup(PDFName.of("C"))),
      interiorColor: numberArray(dict.lookup(PDFName.of("IC"))),
      quadPoints: numberArray(dict.lookup(PDFName.of("QuadPoints"))),
      inkList,
      vertices: numberArray(dict.lookup(PDFName.of("Vertices"))),
      line: numberArray(dict.lookup(PDFName.of("L"))),
      lineEndings,
      ca: caRaw instanceof PDFNumber ? caRaw.asNumber() : null,
      border: numberArray(dict.lookup(PDFName.of("Border"))),
      rectDifferences: numberArray(dict.lookup(PDFName.of("RD"))),
      flags: flagsRaw instanceof PDFNumber ? flagsRaw.asNumber() : null,
      hasNormalAppearance: normalAppearance instanceof PDFRawStream,
    });
  }
  return out;
}

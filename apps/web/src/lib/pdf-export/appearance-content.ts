import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import { isMatrix, PathTracer, times, type Matrix, type PaintedPath } from "../appearance-paths";
import type { PdfAnnotationRect } from "./appearance-stream";

const key = PDFName.of;
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
/** Forms inside forms: a real mark nests two or three deep. */
const MAX_DEPTH = 8;
/** A longer picture is artwork, not a pen mark or a line. */
const MAX_CONTENT_CHARS = 8_000_000;

export function pdfNumbers(value: unknown): number[] {
  if (!(value instanceof PDFArray)) return [];
  const values = value.asArray().map((_, i) => value.lookup(i));
  return values.every((entry) => entry instanceof PDFNumber) ? values.map((entry) => entry.asNumber()) : [];
}

/** A /C or /IC array, or a colour operator's numbers, as #rrggbb. None for an empty one. */
export function hexOf(channels: readonly number[]): string | undefined {
  const [a = 0, b = 0, c = 0, d = 0] = channels;
  const rgb = channels.length === 1 ? [a, a, a]
    : channels.length === 3 ? [a, b, c]
      : channels.length === 4 ? [a, b, c].map((ink) => (1 - ink) * (1 - d))
        : null;
  return rgb
    ? `#${rgb.map((value) => Math.max(0, Math.min(255, Math.round(value * 255))).toString(16).padStart(2, "0")).join("")}`
    : undefined;
}

type Token = number | string;
/** Numbers, names (with their slash), operators and brackets. Strings are dropped: no path needs one. */
function* tokens(content: string): Generator<Token> {
  const pattern = /%[^\r\n]*|\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\)|<<|>>|<[0-9a-fA-F\s]*>|[[\]]|\/[^\s()<>[\]{}/%]*|[^\s()<>[\]{}/%]+/g;
  for (const [text] of content.matchAll(pattern)) {
    if (text[0] === "%" || text[0] === "(" || (text[0] === "<" && text !== "<<")) continue;
    const value = /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
    yield Number.isNaN(value) ? text : value;
  }
}

function matrixOf(form: PDFRawStream): Matrix {
  const matrix = pdfNumbers(form.dict.lookup(key("Matrix")));
  return isMatrix(matrix) ? matrix : IDENTITY;
}

function trace(tracer: PathTracer, form: PDFRawStream, inherited: PDFDict | undefined, depth: number): boolean {
  let content: string;
  try {
    const bytes = decodePDFRawStream(form).decode();
    if (bytes.length > MAX_CONTENT_CHARS) return false;
    content = new TextDecoder("latin1").decode(bytes);
  } catch {
    return false;
  }
  const own = form.dict.lookup(key("Resources"));
  const resources = own instanceof PDFDict ? own : inherited;
  const named = (group: string, name: Token | undefined) => {
    const entries = resources?.lookup(key(group));
    return entries instanceof PDFDict && typeof name === "string" ? entries.lookup(key(name.slice(1))) : undefined;
  };
  let operands: Token[] = [];
  const nums = (count: number) => {
    const values = operands.slice(-count).filter((value): value is number => typeof value === "number");
    return values.length === count ? values : null;
  };
  for (const token of tokens(content)) {
    if (typeof token === "number" || token[0] === "/" || token === "[" || token === "]" || token === "<<" || token === ">>") {
      operands.push(token);
      continue;
    }
    if (tracer.tooLong) return false;
    const channels = operands.filter((value): value is number => typeof value === "number");
    switch (token) {
      case "q": tracer.save(); break;
      case "Q": tracer.restore(); break;
      case "cm": { const m = nums(6); if (isMatrix(m)) tracer.transform(m); break; }
      case "w": { const n = nums(1); if (n) tracer.set({ width: n[0]! }); break; }
      case "d": {
        const end = operands.lastIndexOf("]");
        tracer.set({ dash: operands.slice(operands.lastIndexOf("[") + 1, end).filter((run): run is number => typeof run === "number") });
        break;
      }
      case "gs": {
        const state = named("ExtGState", operands.at(-1));
        if (!(state instanceof PDFDict)) break;
        const value = (name: string) => {
          const entry = state.lookup(key(name));
          return entry instanceof PDFNumber ? entry.asNumber() : undefined;
        };
        const strokeOpacity = value("CA"), fillOpacity = value("ca"), width = value("LW");
        tracer.set({
          ...(strokeOpacity === undefined ? {} : { strokeOpacity }),
          ...(fillOpacity === undefined ? {} : { fillOpacity }),
          ...(width === undefined ? {} : { width }),
        });
        break;
      }
      case "G": case "RG": case "K": case "SC": case "SCN": {
        const strokeColor = hexOf(channels);
        if (strokeColor) tracer.set({ strokeColor });
        break;
      }
      case "g": case "rg": case "k": case "sc": case "scn": {
        const fillColor = hexOf(channels);
        if (fillColor) tracer.set({ fillColor });
        break;
      }
      case "m": { const n = nums(2); if (n) tracer.moveTo(n[0]!, n[1]!); break; }
      case "l": { const n = nums(2); if (n) tracer.lineTo(n[0]!, n[1]!); break; }
      case "c": { const n = nums(6); if (n) tracer.curveTo(n[0]!, n[1]!, n[2]!, n[3]!, n[4]!, n[5]!); break; }
      case "v": { const n = nums(4); if (n) tracer.curveFromPen(n[0]!, n[1]!, n[2]!, n[3]!); break; }
      case "y": { const n = nums(4); if (n) tracer.curveTo(n[0]!, n[1]!, n[2]!, n[3]!, n[2]!, n[3]!); break; }
      case "re": { const n = nums(4); if (n) tracer.rect(n[0]!, n[1]!, n[2]!, n[3]!); break; }
      case "h": tracer.close(); break;
      case "S": tracer.paint(true, false); break;
      case "s": tracer.close(); tracer.paint(true, false); break;
      case "f": case "F": case "f*": tracer.paint(false, true); break;
      case "B": case "B*": tracer.paint(true, true); break;
      case "b": case "b*": tracer.close(); tracer.paint(true, true); break;
      case "n": tracer.paint(false, false); break;
      case "Do": {
        const child = named("XObject", operands.at(-1));
        if (!(child instanceof PDFRawStream) || child.dict.lookup(key("Subtype")) !== key("Form")) break;
        if (depth >= MAX_DEPTH) return false;
        tracer.save();
        tracer.transform(matrixOf(child));
        const read = trace(tracer, child, resources, depth + 1);
        tracer.restore();
        if (!read) return false;
        break;
      }
    }
    operands = [];
  }
  return !tracer.tooLong;
}

/**
 * What a normal appearance paints, in the page's own points: the PDF fits the
 * form's turned box into the annotation's Rect. Null when it can't be read.
 */
export function traceAppearance(form: PDFRawStream, rect: PdfAnnotationRect): PaintedPath[] | null {
  const [x1, y1, x2, y2] = pdfNumbers(form.dict.lookup(key("BBox")));
  if (y2 === undefined) return null;
  const matrix = matrixOf(form);
  const [a, b, c, d, e, f] = matrix;
  const corners = [[x1!, y1!], [x2!, y1!], [x1!, y2], [x2!, y2]] as const;
  const xs = corners.map(([x, y]) => a * x + c * y + e);
  const ys = corners.map(([x, y]) => b * x + d * y + f);
  const left = Math.min(...xs), bottom = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - bottom;
  if (!(width > 0) || !(height > 0)) return null;
  const sx = (rect.x2 - rect.x1) / width, sy = (rect.y2 - rect.y1) / height;
  const tracer = new PathTracer(times([sx, 0, 0, sy, rect.x1 - left * sx, rect.y1 - bottom * sy], matrix));
  return trace(tracer, form, undefined, 0) ? tracer.painted : null;
}

import { PDFName, type PDFDocument } from "pdf-lib";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { describedDash } from "@/lib/line-dash";
import type { ExportLineStyle } from "./export-annotation";

/** The tool a mark was drawn with. */
export type NativeShape = "line" | "arrow" | "rect" | "ellipse" | "polyline" | "polygon";

type Point = { x: number; y: number };
type Box = { x1: number; y1: number; x2: number; y2: number };

export const ARROWHEAD_TO_PDF_LINE_ENDING: Record<ArrowheadStyle, string> = {
  none: "None",
  solidTriangle: "ClosedArrow",
  openTriangle: "ClosedArrow",
  openCircle: "Circle",
  vShape: "OpenArrow",
  rOpenArrow: "ROpenArrow",
  rClosedArrow: "RClosedArrow",
  horizontalLine: "Butt",
  diamond: "Diamond",
  square: "Square",
  slash: "Slash",
};

/** Points this close (in page points) are the same: saved places are rounded. */
const SAME = 0.05;
const near = (a: number, b: number) => Math.abs(a - b) <= SAME;

function boxOf(points: readonly Point[]): Box {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

const endsMeet = (points: readonly Point[]) =>
  points.length > 1 && near(points[0]!.x, points.at(-1)!.x) && near(points[0]!.y, points.at(-1)!.y);

/** A rectangle that isn't turned: its four corners are its box's. */
function isUprightRect(ring: readonly Point[], box: Box): boolean {
  return ring.length === 4 && ring.every(({ x, y }, index) => {
    const next = ring[(index + 1) % 4]!;
    return (near(x, box.x1) || near(x, box.x2)) && (near(y, box.y1) || near(y, box.y2)) &&
      near(x, next.x) !== near(y, next.y);
  });
}

/** An ellipse that isn't turned: every point lies on the one its box holds. */
function isUprightEllipse(ring: readonly Point[], box: Box): boolean {
  const rx = (box.x2 - box.x1) / 2;
  const ry = (box.y2 - box.y1) / 2;
  if (ring.length < 8 || !(rx > 0) || !(ry > 0)) return false;
  const cx = (box.x1 + box.x2) / 2;
  const cy = (box.y1 + box.y2) / 2;
  return ring.every(({ x, y }) =>
    Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.max(rx, ry) <= Math.max(SAME, 0.01 * Math.max(rx, ry)));
}

/**
 * The PDF kind a drawn shape goes out as, so another PDF app can pick it,
 * change its size and its line as a shape, as Survey's files can. How it looks
 * still comes from the drawing beside it (/AP), the same to the pixel. Null: no
 * kind fits (a turned ellipse, a curved line), and it stays plain ink.
 */
export function nativeShapeEntries({
  pdfDoc,
  shape,
  path,
  closed = false,
  rect,
  color,
  strokeWidth,
  lineStyle,
  cloudIntensity,
  heads,
}: {
  pdfDoc: PDFDocument;
  shape: NativeShape;
  path: readonly Point[];
  /** The path is a ring that leaves its first point out at the end. */
  closed?: boolean;
  /** The mark's /Rect. */
  rect: Box;
  color: readonly number[];
  strokeWidth: number;
  lineStyle?: ExportLineStyle;
  cloudIntensity?: number;
  heads?: { start?: ArrowheadStyle; end?: ArrowheadStyle };
}): Record<string, unknown> | null {
  if (path.length < 2) return null;
  const flat = (points: readonly Point[]) => points.flatMap(({ x, y }) => [x, y]);
  const cloudy = cloudIntensity !== undefined;
  const dash = describedDash(lineStyle, strokeWidth);
  const look = {
    ...(cloudy ? { BE: pdfDoc.context.obj({ S: "C", I: cloudIntensity }) } : {}),
    ...(dash.length > 0 ? { BS: pdfDoc.context.obj({ W: strokeWidth, S: "D", D: dash }) } : {}),
  };

  if (shape === "rect" || shape === "ellipse" || shape === "polygon") {
    // One with a piece rubbed out has open ends, and no kind for it.
    if (!closed && !endsMeet(path)) return null;
    const ring = endsMeet(path) ? path.slice(0, -1) : path;
    if (ring.length < 3) return null;
    const box = boxOf(ring);
    if (shape === "rect" ? isUprightRect(ring, box) : shape === "ellipse" && isUprightEllipse(ring, box)) {
      return {
        Subtype: shape === "rect" ? "Square" : "Circle",
        RD: [box.x1 - rect.x1, rect.y2 - box.y2, rect.x2 - box.x2, box.y1 - rect.y1].map((gap) => Math.max(0, gap)),
        ...look,
      };
    }
    if (shape === "ellipse") return null;
    return { Subtype: "Polygon", Vertices: flat(ring), ...(cloudy ? { IT: "PolygonCloud" } : {}), ...look };
  }

  // A cloud line has round tails, no endings (as Survey's).
  if (cloudy) return shape === "polyline" ? { Subtype: "PolyLine", Vertices: flat(path), ...look } : null;
  const filled = [heads?.start, heads?.end].some((head) => head === "solidTriangle" || head === "rClosedArrow");
  const ends = {
    ...(heads?.start || heads?.end
      ? { LE: [heads.start, heads.end].map((head) => PDFName.of(ARROWHEAD_TO_PDF_LINE_ENDING[head ?? "none"])) }
      : {}),
    ...(filled ? { IC: [...color] } : {}),
  };
  return shape === "polyline"
    ? { Subtype: "PolyLine", Vertices: flat(path), ...ends, ...look }
    : path.length === 2
      ? { Subtype: "Line", L: flat(path), ...ends, ...look }
      : null;
}

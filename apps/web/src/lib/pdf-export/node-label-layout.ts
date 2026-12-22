import type { PDFFont } from "pdf-lib";
import type { PctPoint } from "./coordinate-space";

type Size = { widthPt: number; heightPt: number };
type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };

export function nodePinDiameterPt(display: Size): number {
  const shortSide = Math.min(display.widthPt, display.heightPt);
  return Math.min(22, Math.max(14, shortSide * 0.011));
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function overlap(a: Rect, b: Rect): number {
  const x = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const y = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, x) * Math.max(0, y);
}

export function createNodeLabelLayout(display: Size, anchors: readonly PctPoint[]) {
  // Match the painted marker's radius and edge clamp, then leave a little air.
  const pad = nodePinDiameterPt(display) / 2 + 1.5;
  const clearance = pad + 4;
  const pins = anchors.map((anchor): Rect => ({
    x: clamp(anchor.xPct * display.widthPt, pad, display.widthPt - pad) - pad - 1,
    y: clamp(anchor.yPct * display.heightPt, pad, display.heightPt - pad) - pad - 1,
    width: 2 * pad + 2,
    height: 2 * pad + 2,
  }));
  const labels: Rect[] = [];

  /** The box's place, or null when `onlyIfClear` and it would cover a pin or a label. */
  function place(anchor: PctPoint, width: number, height: number): Rect;
  function place(anchor: PctPoint, width: number, height: number, onlyIfClear: boolean): Rect | null;
  function place(anchor: PctPoint, width: number, height: number, onlyIfClear = false): Rect | null {
    const x = clamp(anchor.xPct * display.widthPt, pad, display.widthPt - pad);
    const y = clamp(anchor.yPct * display.heightPt, pad, display.heightPt - pad);
    const margin = Math.min(4, display.widthPt * 0.1, display.heightPt * 0.1);
    const right = x + clearance;
    const left = x - clearance - width;
    const middle = x - width / 2;
    const centeredTop = y - height / 2;
    const candidates: Point[] = [
      { x: right, y: centeredTop },
      { x: left, y: centeredTop },
      { x: middle, y: y + clearance },
      { x: middle, y: y - clearance - height },
    ];
    // A name more than one row from its pin reads as another pin's name.
    for (const row of onlyIfClear ? [1, -1] : [1, -1, 2, -2, 3, -3, 4, -4]) {
      const top = centeredTop + row * (height + 3);
      candidates.push({ x: right, y: top }, { x: left, y: top }, { x: middle, y: top });
    }

    let best: Rect = { ...candidates[0]!, width, height };
    let leastPinOverlap = Infinity;
    let leastLabelOverlap = Infinity;
    for (const point of candidates) {
      const candidate = {
        x: clamp(point.x, margin, display.widthPt - width - margin),
        y: clamp(point.y, margin, display.heightPt - height - margin),
        width,
        height,
      };
      const pinOverlap = pins.reduce((sum, pin) => sum + overlap(candidate, pin), 0);
      const labelOverlap = labels.reduce((sum, label) => sum + overlap(candidate, label), 0);
      if (pinOverlap < leastPinOverlap || (pinOverlap === leastPinOverlap && labelOverlap < leastLabelOverlap)) {
        best = candidate;
        leastPinOverlap = pinOverlap;
        leastLabelOverlap = labelOverlap;
        if (pinOverlap === 0 && labelOverlap === 0) break;
      }
    }
    if (onlyIfClear && (leastPinOverlap > 0 || leastLabelOverlap > 0)) return null;
    labels.push(best);
    return best;
  }
  return place;
}

export function ellipsizeNodeLabel(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string {
  if (measure(text) <= maxWidth) return text;
  const ellipsis = "…";
  if (measure(ellipsis) > maxWidth) return "";
  const parts = typeof Intl.Segmenter === "function"
    ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (part) => part.segment)
    : Array.from(text);
  let low = 0;
  let high = parts.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = parts.slice(0, mid).join("").trimEnd() + ellipsis;
    if (measure(candidate) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return parts.slice(0, low).join("").trimEnd() + ellipsis;
}


// A PDF Tj operator advances by each glyph's width without applying kerning.
// Measuring whole strings with pdf-lib includes kerning and can undercount.
export function measureStandardPdfText(font: PDFFont, size: number) {
  const widths = new Map<string, number>();
  return (text: string) => {
    let width = 0;
    for (const char of text) {
      let advance = widths.get(char);
      if (advance === undefined) {
        advance = font.widthOfTextAtSize(char, size);
        widths.set(char, advance);
      }
      width += advance;
    }
    return width;
  };
}

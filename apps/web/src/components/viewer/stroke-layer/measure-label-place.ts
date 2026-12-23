import { runTotalOffset } from "@/lib/measure/measure-marks";
import type { MeasureKind } from "@/lib/measure/measure-scale";
import { buildRectanglesForMatch, multiplyPdfMatrices, type PageTextData } from "../floor-rail-pdf";
import type { MeasurementLabel } from "./measure-tool";

/** A box in the page's own px. */
export type LabelBox = { x: number; y: number; width: number; height: number };
type PctBox = { x: number; y: number; width: number; height: number };

// Survey's pill (utils/measure/measureScale.js layoutMeasureLabel): 12px words
// at any zoom, 8px clear of a measured line.
const FONT_PX = 12;
const PAD_X_PX = 6;
const PAD_Y_PX = 3;
const GAP_PX = 8;
const CHAR_EM = 0.6;
/** Survey stops growing the pill in page units here, on a far zoomed-out page. */
const MAX_UNITS_PER_PX = 3;

export type PlacedMeasureLabel = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  fontSize: number;
  angle: number;
};

/**
 * Where a measurement's pill sits: above a length's middle, or in the middle
 * of an area. When that covers words printed on the plan, it takes the nearest
 * spot along the same measurement that covers none (#771).
 */
export function placeMeasureLabel({
  label,
  kind,
  unitsPerPx,
  page,
  room,
  words,
}: {
  label: MeasurementLabel;
  kind: MeasureKind;
  unitsPerPx: number;
  page: { w: number; h: number };
  /** A line's own length, or an area's height, in page px. */
  room: number;
  words: ReadonlyArray<PctBox>;
}): PlacedMeasureLabel {
  const u = Math.min(unitsPerPx > 0 ? unitsPerPx : 1, MAX_UNITS_PER_PX);
  const width = (label.text.length * CHAR_EM * FONT_PX + 2 * PAD_X_PX) * u;
  const height = (FONT_PX + 2 * PAD_Y_PX) * u;
  const rad = (label.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const halfW = (Math.abs(width * cos) + Math.abs(height * sin)) / 2;
  const halfH = (Math.abs(width * sin) + Math.abs(height * cos)) / 2;
  const inside = (value: number, half: number, size: number) =>
    size >= 2 * half ? Math.min(Math.max(value, half), size - half) : size / 2;
  // `along` runs with the words, `up` away from the line.
  const at = (along: number, up: number) => ({
    cx: inside(label.xPct * page.w + along * cos + up * sin, halfW, page.w),
    cy: inside(label.yPct * page.h + along * sin - up * cos, halfH, page.h),
  });

  const spots: Array<{ cx: number; cy: number }> = [];
  if (label.above) {
    const { dx, dy } = runTotalOffset(
      { angle: label.above.angle, extra: label.above.extraPct * page.w },
      { width, height },
      GAP_PX * u,
    );
    for (const side of [1, -1]) {
      spots.push({
        cx: inside(label.xPct * page.w + dx * side, halfW, page.w),
        cy: inside(label.yPct * page.h + dy * side, halfH, page.h),
      });
    }
  } else if (kind === "length") {
    const off = height / 2 + GAP_PX * u;
    const slide = room / 2 - width / 2;
    for (const along of slide >= width / 2 ? [0, slide / 2, -slide / 2, slide, -slide] : [0]) {
      spots.push(at(along, off), at(along, -off));
    }
  } else {
    spots.push(at(0, 0));
    if (kind !== "angle") {
      const step = height;
      for (let up = step; up <= room / 2 - height / 2; up += step) {
        if (spots.length > 20) break;
        spots.push(at(0, up), at(0, -up));
      }
    }
  }

  const boxes = words.map((word) => ({
    x: word.x * page.w,
    y: word.y * page.h,
    width: word.width * page.w,
    height: word.height * page.h,
  }));
  const clear = spots.find(
    (spot) => !boxes.some((word) => touches(spot, { width, height, cos, sin, halfW, halfH }, word)),
  );
  return { ...(clear ?? spots[0]!), width, height, fontSize: FONT_PX * u, angle: label.angle };
}

function touches(
  spot: { cx: number; cy: number },
  pill: { width: number; height: number; cos: number; sin: number; halfW: number; halfH: number },
  word: LabelBox,
) {
  const dx = word.x + word.width / 2 - spot.cx;
  const dy = word.y + word.height / 2 - spot.cy;
  if (Math.abs(dx) >= pill.halfW + word.width / 2 || Math.abs(dy) >= pill.halfH + word.height / 2) return false;
  // A turned pill: the same test along its own two sides.
  const along = Math.abs(dx * pill.cos + dy * pill.sin);
  const across = Math.abs(dy * pill.cos - dx * pill.sin);
  const cos = Math.abs(pill.cos);
  const sin = Math.abs(pill.sin);
  return (
    along < (pill.width + word.width * cos + word.height * sin) / 2 &&
    across < (pill.height + word.width * sin + word.height * cos) / 2
  );
}

const wordsByPage = new WeakMap<PageTextData, PctBox[]>();

/** Every run of words printed on the page, as fractions of it. */
export function pageWordBoxes(data: PageTextData): PctBox[] {
  const known = wordsByPage.get(data);
  if (known) return known;
  const size = data.viewportSize;
  const boxes: PctBox[] = [];
  if (size && size.width > 0 && size.height > 0) {
    for (const range of data.ranges) {
      if (!data.text.slice(range.start, range.end).trim()) continue;
      for (const box of buildRectanglesForMatch(data, range.start, range.end - range.start, multiplyPdfMatrices)) {
        boxes.push({
          x: box.x / size.width,
          y: box.y / size.height,
          width: box.width / size.width,
          height: box.height / size.height,
        });
      }
    }
  }
  wordsByPage.set(data, boxes);
  return boxes;
}

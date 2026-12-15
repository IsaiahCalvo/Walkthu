import { mergeLineRects, quadFromRect, TEXT_MARKUP_MAX_TEXT } from "./text-markup";

// PDF.js rotates the whole paper. Store quads in unrotated page coordinates.
export function sheetTextPick(text: string, runs: DOMRect[], page: DOMRect, angle: number) {
  if (!text.trim() || text.length > TEXT_MARKUP_MAX_TEXT || !runs.length || runs.length > 512 ||
      page.width <= 0 || page.height <= 0 || angle % 90 !== 0) return null;
  const rects = mergeLineRects(runs.map(run => {
    const left = (run.left - page.left) / page.width, right = (run.right - page.left) / page.width;
    const top = (run.top - page.top) / page.height, bottom = (run.bottom - page.top) / page.height;
    switch ((angle % 360 + 360) % 360) {
      case 90: return { left: top, right: bottom, top: 1 - right, bottom: 1 - left };
      case 180: return { left: 1 - right, right: 1 - left, top: 1 - bottom, bottom: 1 - top };
      case 270: return { left: 1 - bottom, right: 1 - top, top: left, bottom: right };
      default: return { left, right, top, bottom };
    }
  })).filter(r => r.right > r.left && r.bottom > r.top);
  return rects.length ? { text: text.trim(), quads: rects.map(quadFromRect) } : null;
}

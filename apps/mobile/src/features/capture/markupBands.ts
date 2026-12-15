import { markupLinePlacement, normalizeTextMarkup, squigglyPoints } from "../../../../web/src/lib/text-markup";
import type { MarkPoint } from "./marks";

// The five outer points saved by web describe the selection bounds only.
// Draw and hit-test individual runs, including gaps between columns.
export function markupBands(value: unknown, width: number, height: number) {
  const markup = normalizeTextMarkup(value);
  if (!markup || width <= 0 || height <= 0) return [];
  const line = markupLinePlacement(markup.kind);
  return markup.quads.map(([tl, tr, bl, br]) => {
    if (!line) return { points: [tl, tr, br, bl, tl], thickness: 0 };
    const h = (bl.yPct - tl.yPct) * height;
    const y = tl.yPct * height + h * line.at;
    const a = { x: tl.xPct * width, y };
    const b = { x: tr.xPct * width, y };
    const path = markup.kind === "squiggly"
      ? squigglyPoints(a, b, { x: 0, y: Math.max(2, h * 0.12) }, Math.max(2, h * 0.18))
      : [a, b];
    return {
      points: path.map(({ x, y }): MarkPoint => ({ xPct: x / width, yPct: y / height })),
      thickness: Math.max(1, h * line.thickness),
    };
  });
}

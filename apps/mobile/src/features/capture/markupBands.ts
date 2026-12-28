import { normalizeTextMarkup, textMarkupBoxes, textMarkupDrawing, textTurnOf } from "../../../../web/src/lib/text-markup";
import type { MarkPoint } from "./marks";

/** The width of a Letter page in points, for a page whose size isn't known. */
const LETTER_WIDTH_PT = 612;

// The five outer points saved by web describe the selection bounds only.
// Draw and hit-test individual runs, including gaps between columns.
export function markupBands(stroke: { textMarkup?: unknown; rotationDeg?: number }, width: number, height: number, unit = width / LETTER_WIDTH_PT) {
  const markup = normalizeTextMarkup(stroke.textMarkup);
  if (!markup || width <= 0 || height <= 0) return [];
  const { runs, lineWidth, closed } = textMarkupDrawing(markup.kind, textMarkupBoxes(markup.quads, width, height), unit, textTurnOf(stroke));
  return runs.map((run) => {
    const points = run.map(({ x, y }): MarkPoint => ({ xPct: x / width, yPct: y / height }));
    return { points: closed ? [...points, points[0]!] : points, thickness: lineWidth ?? 0 };
  });
}

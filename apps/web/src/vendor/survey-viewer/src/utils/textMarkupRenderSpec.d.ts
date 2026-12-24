// Walkthru's types for Survey's textMarkupRenderSpec.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Quad = { x1: number; y1: number; x2: number; y2: number; x3: number; y3: number; x4: number; y4: number };
/** What to draw for a text mark, in the units of its quads (points on the page). */
export function buildTextMarkupRenderSpec(mark: {
  opacity?: number;
  data: { type: "text-markup"; markupType: string; quads: Quad[]; applied?: boolean };
}): {
  mode: "fill" | "stroke";
  runs: [number, number][][];
  closed: boolean;
  stroke: string | null;
  strokeWidth: number | null;
  opacity: number;
} | null;
export function screenHighlightOpacity(opacity: number): number;

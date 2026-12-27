// ============================================================================
// Phase 03.5-07 (D-13, D-16b, D-17) — Drawing canvas tool configuration.
//
// Pure tool-logic helpers separated from the React NodeView so the per-tool
// canvas state (lineWidth / strokeStyle / globalAlpha / globalCompositeOperation)
// can be unit-tested without spinning up jsdom + ProseMirror + ReactNodeView.
//
// Tool semantics (locked by D-13 + D-17):
//   - "pen":         hairline (2px), solid, source-over, ignores opacity slider.
//   - "highlighter": fat (12px), source-over, alpha = clamp(opacityPct/100, 0.1, 1);
//                    at the 40% default this reads as a real-world highlighter.
//   - "eraser":      destination-out (clears prior strokes), 16px nib, alpha=1.
//
// The NodeView calls `configureContext(ctx, tool, color, opacity)` once per
// pointerdown — every subsequent pointermove only does `ctx.lineTo + stroke`.
// The eraser ignores `color` because destination-out doesn't blend; we still
// require the param for a uniform signature so the NodeView can call it
// unconditionally.
// ============================================================================

import { annotationDefaults } from "@walkthrough/shared";

export type DrawTool = "pen" | "highlighter" | "eraser";

export type ToolConfig = {
  lineWidth: number;
  strokeStyle: string;
  globalAlpha: number;
  globalCompositeOperation: "source-over" | "destination-out";
};

/** Pen line thickness (px). 2 reads as a fine inking pen at 480x240 canvas size. */
export const PEN_LINE_WIDTH = 2;
/** Highlighter line thickness (px). 12 mirrors the wide chisel-tip highlighter feel. */
export const HIGHLIGHTER_LINE_WIDTH = 12;
/** Eraser nib (px). 16 keeps eraser larger than the highlighter so quick wipes work. */
export const ERASER_LINE_WIDTH = 16;

/** Floor for the highlighter alpha slider — below this it visually disappears. */
export const HIGHLIGHTER_MIN_ALPHA = 0.1;
/** The pen starts in the plan pen's own color. */
export const PEN_DEFAULT_COLOR = annotationDefaults.pen.color;
/** Default highlighter color (D-17): yellow #fde047. */
export const HIGHLIGHTER_DEFAULT_COLOR = "#fde047";
/** Default highlighter opacity percentage (D-17): 40 → real-world highlighter feel. */
export const HIGHLIGHTER_DEFAULT_OPACITY_PCT = 40;

/**
 * Apply per-tool stroke configuration to the 2D context. Idempotent: calling
 * this multiple times in the same pointerdown produces the same context
 * state, so the NodeView can re-call it after a tool/color/opacity change
 * without further bookkeeping.
 *
 * `color` is ignored for the eraser (destination-out doesn't blend); we still
 * accept it for a uniform call signature.
 */
export function configureContext(
  ctx: CanvasRenderingContext2D,
  tool: DrawTool,
  color: string,
  opacityPct: number,
): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (tool === "pen") {
    ctx.lineWidth = PEN_LINE_WIDTH;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    return;
  }

  if (tool === "highlighter") {
    ctx.lineWidth = HIGHLIGHTER_LINE_WIDTH;
    ctx.strokeStyle = color;
    const clamped = Math.max(HIGHLIGHTER_MIN_ALPHA, Math.min(1, opacityPct / 100));
    ctx.globalAlpha = clamped;
    ctx.globalCompositeOperation = "source-over";
    return;
  }

  // Eraser
  ctx.lineWidth = ERASER_LINE_WIDTH;
  ctx.strokeStyle = "#000"; // ignored under destination-out
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-out";
}

/**
 * Begin a new stroke at (x, y). The NodeView calls this on pointerdown
 * AFTER `configureContext`, so the path inherits the freshly-configured
 * lineWidth / strokeStyle / globalAlpha / compositeOp.
 */
export function beginStrokeAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
}

/**
 * Extend the active stroke to (x, y) and paint it. Called on pointermove —
 * cheap; no allocation, no toDataURL (Pitfall 4).
 */
export function applyStrokeAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
): void {
  ctx.lineTo(x, y);
  ctx.stroke();
}

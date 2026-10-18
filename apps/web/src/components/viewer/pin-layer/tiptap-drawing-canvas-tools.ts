// Notes use Survey's round pen, multiply highlighter and circular eraser.
// Input paints bounded segments; the NodeView composites translucent gestures
// once so crossing or retracing the same stroke never darkens its own ink.

export type DrawTool = "pen" | "highlighter" | "eraser";

export type ToolConfig = {
  lineWidth: number;
  strokeStyle: string;
  globalAlpha: number;
  globalCompositeOperation: "source-over" | "multiply" | "destination-out";
};

/** Pen line thickness (px). 2 reads as a fine inking pen at 480x240 canvas size. */
export const PEN_LINE_WIDTH = 2;
/** Highlighter line thickness (px). 12 mirrors the wide chisel-tip highlighter feel. */
export const HIGHLIGHTER_LINE_WIDTH = 12;
/** Survey's default eraser has a 12px radius. */
export const ERASER_LINE_WIDTH = 24;

/** Floor for the highlighter alpha slider — below this it visually disappears. */
export const HIGHLIGHTER_MIN_ALPHA = 0;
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
  widthPx?: number,
): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (tool === "pen") {
    ctx.lineWidth = Math.max(1, Math.min(200, widthPx ?? PEN_LINE_WIDTH));
    ctx.strokeStyle = color;
    ctx.globalAlpha = Math.max(0, Math.min(1, opacityPct / 100));
    ctx.globalCompositeOperation = "source-over";
    return;
  }

  if (tool === "highlighter") {
    ctx.lineWidth = Math.max(
      1,
      Math.min(200, widthPx ?? HIGHLIGHTER_LINE_WIDTH),
    );
    ctx.strokeStyle = color;
    const clamped = Math.max(
      HIGHLIGHTER_MIN_ALPHA,
      Math.min(1, opacityPct / 100),
    );
    ctx.globalAlpha = clamped;
    ctx.globalCompositeOperation = "multiply";
    return;
  }

  // Eraser
  ctx.lineWidth = Math.max(8, Math.min(128, widthPx ?? ERASER_LINE_WIDTH));
  ctx.strokeStyle = "#000"; // ignored under destination-out
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-out";
}

/**
 * Begin a new stroke at (x, y). The NodeView calls this on pointerdown
 * AFTER `configureContext`, so the path inherits the freshly-configured
 * lineWidth / strokeStyle / globalAlpha / compositeOp.
 */
const lastPoint = new WeakMap<
  CanvasRenderingContext2D,
  { x: number; y: number }
>();

export function beginStrokeAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
): void {
  lastPoint.set(ctx, { x, y });
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 0.001, y);
  ctx.stroke();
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
  const previous = lastPoint.get(ctx) ?? { x, y };
  ctx.beginPath();
  ctx.moveTo(previous.x, previous.y);
  ctx.lineTo(x, y);
  ctx.stroke();
  lastPoint.set(ctx, { x, y });
}

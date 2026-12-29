"use client";

// ============================================================================
// Phase 03.5-07 (D-13, D-16b, D-17) — Custom drawing canvas TipTap NodeView.
//
// Goal (D-13): pen / highlighter / eraser drawing inside the editor with
// strokes persisting through the existing `upsertNodeNotesAction` save path.
// The drawing extension (`radans/tiptap-drawio-extension`) is the OFF-by-default
// flag-on path (D-12); this NodeView is the real ship vehicle.
//
// Persistence model — RASTER BAKE-IN (Phase 03.5 v1):
//
//   On `pointerup` after a 250ms debounce settle (Pitfall 4), `canvas.toDataURL("image/png")`
//   is committed to `node.attrs.dataUrl`. The dataURL flows through the editor's
//   JSON content blob into `notes.text` like every other attr — no new server
//   action, no new column. Vector edit-after-place is explicitly deferred per
//   CONTEXT "Deferred Ideas".
//
// Tool config (D-13):
//   - Pen:         2px, solid, source-over.
//   - Highlighter: 12px, source-over with alpha = clamp(opacityPct/100, 0.1, 1)
//                  → at the 40% default it reads as a real-world highlighter (D-16b/D-17).
//   - Eraser:      16px, destination-out.
//
// Tool UI (D-17): tool buttons + native <input type="color"> + native <input type="range">
// for opacity live INSIDE the NodeView wrapper (per RESEARCH A3 — per-NodeView
// local state is sufficient). The toolbar's Draw loadout reduces to just a
// Done button (Plan 07 supersedes Plan 03's placeholder controls — see
// PLAN-CHECK note 3).
//
// Defaults: tool=pen in the plan pen's color; highlighter #fde047 (yellow) at 40.
//
// DoS gate: `MAX_DATAURL_BYTES = 200_000` (~200KB). A 480x240 raster fits
// comfortably under this cap; pathologically huge bakes get rejected with a
// `[draw:bake-rejected]` warn. Mitigates RESEARCH "Security Domain" → drawing
// canvas dataURL DoS.
//
// Diagnostic seams (Phase 03.5 D-19 / feedback_debug_when_asking_test.md):
//   [draw:tool-changed], [draw:stroke-start], [draw:stroke-end],
//   [draw:bake], [draw:bake-rejected]. Plan 10 strips at phase close.
// ============================================================================

import { Node } from "@tiptap/core";
import {
  ReactNodeViewRenderer,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { Eraser, Highlighter, Pencil } from "lucide";
import { MorphIcon } from "morphicons/react";
import {
  type DrawTool,
  configureContext,
  beginStrokeAt,
  applyStrokeAt,
  HIGHLIGHTER_DEFAULT_COLOR,
  HIGHLIGHTER_DEFAULT_OPACITY_PCT,
  PEN_DEFAULT_COLOR,
} from "./tiptap-drawing-canvas-tools";
import {
  DRAWING_WRAPPER_CLASS,
  DRAWING_TOOLROW_CLASS,
  DRAWING_TOOL_BTN_CLASS,
  DRAWING_TOOL_BTN_ACTIVE_CLASS,
  DRAWING_COLOR_INPUT_CLASS,
  DRAWING_OPACITY_INPUT_CLASS,
  DRAWING_CANVAS_CLASS,
} from "./tiptap-drawing-styles";

/**
 * Hard cap on the raster bake-in payload (PNG dataURL string length).
 * 200_000 chars ≈ 150KB binary; a 480x240 PNG with mixed strokes lands well
 * under this. Pathological dataURLs (image swap, content-type abuse, etc.)
 * get rejected with a `[draw:bake-rejected]` warn instead of being committed.
 */
export const MAX_DATAURL_BYTES = 200_000;

/** Test seam: max number of strokes (pointerdown→pointerup pairs) per canvas. */
export const MAX_STROKE_COUNT = 500;

// React NodeView component. Mounted by ProseMirror via ReactNodeViewRenderer
// (see the Node definition below). `node.attrs` carries the persisted
// dataUrl; `updateAttributes` is supplied by TipTap to commit changes back
// into the editor state.
export function DrawingCanvasView({
  node,
  updateAttributes,
}: NodeViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Per-NodeView local tool state (RESEARCH A3). Defaults locked from D-17.
  const [tool, setTool] = useState<DrawTool>("pen");
  // Each tool keeps its own color: the highlighter's yellow can't be read as a
  // thin pen line on white paper.
  const [penColor, setPenColor] = useState<string>(PEN_DEFAULT_COLOR);
  const [highlighterColor, setHighlighterColor] = useState<string>(HIGHLIGHTER_DEFAULT_COLOR);
  const color = tool === "highlighter" ? highlighterColor : penColor;
  const setColor = tool === "highlighter" ? setHighlighterColor : setPenColor;
  const [opacity, setOpacity] = useState<number>(HIGHLIGHTER_DEFAULT_OPACITY_PCT);
  // Stroke counter for the DoS gate. Doesn't trigger re-render — kept in a
  // ref so it survives effect re-runs without resetting.
  const strokeCountRef = useRef(0);
  // The last picture this canvas saved itself: it is on the canvas already, so
  // painting it again would wipe a stroke begun since.
  const ownDataUrlRef = useRef<string | null>(null);
  const saveRef = useRef(updateAttributes);
  useEffect(() => {
    saveRef.current = updateAttributes;
  }, [updateAttributes]);

  const width = (node.attrs.width as number | null) ?? 480;
  const height = (node.attrs.height as number | null) ?? 240;
  const persistedDataUrl = (node.attrs.dataUrl as string | null) ?? null;

  // Restore persisted strokes on mount + whenever the persisted dataUrl
  // changes (e.g. external content sync from popup ↔ sidebar). The
  // `Image.onload` callback paints the raster onto the freshly-mounted canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (persistedDataUrl && persistedDataUrl === ownDataUrlRef.current) return;
    ownDataUrlRef.current = null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (!persistedDataUrl) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = persistedDataUrl;
  }, [persistedDataUrl]);

  // Pointer event wiring. Re-wires whenever tool/color/opacity changes so the
  // closure captures the freshest config. A save still waiting when that
  // happens, or when the canvas goes, runs at once.
  useEffect(() => {
    const canvasMaybe = canvasRef.current;
    if (!canvasMaybe) return;
    const ctx2d = canvasMaybe.getContext("2d");
    if (!ctx2d) return;
    // Re-bind into non-null `const`s so the closures below don't have to
    // re-narrow ref + getContext on every call (TS narrowing is lost across
    // closure boundaries — function declarations create a fresh closure).
    const canvas: HTMLCanvasElement = canvasMaybe;
    const ctx: CanvasRenderingContext2D = ctx2d;

    let drawing = false;
    let bakeTimer: ReturnType<typeof setTimeout> | null = null;
    let before: ImageData | null = null;

    // The canvas shrinks to fit a narrow panel, its picture doesn't.
    function spot(e: PointerEvent): [number, number] {
      const shown = canvas.clientWidth || canvas.width;
      const scale = canvas.width / shown;
      return [e.offsetX * scale, e.offsetY * scale];
    }

    function bake() {
      bakeTimer = null;
      const dataUrl = canvas.toDataURL("image/png");
      if (dataUrl.length > MAX_DATAURL_BYTES) {
        return;
      }
      ownDataUrlRef.current = dataUrl;
      saveRef.current({ dataUrl });
    }

    function down(e: PointerEvent) {
      if (strokeCountRef.current >= MAX_STROKE_COUNT) {
        return;
      }
      // A save in the middle of a stroke would keep half of it.
      if (bakeTimer) clearTimeout(bakeTimer);
      bakeTimer = null;
      drawing = true;
      configureContext(ctx, tool, color, opacity);
      // The whole path is painted again on every move. See-through ink would
      // pile up to solid, so the highlighter starts each time from the picture
      // before this stroke.
      before = tool === "highlighter" ? ctx.getImageData?.(0, 0, canvas.width, canvas.height) ?? null : null;
      const [x, y] = spot(e);
      beginStrokeAt(ctx, x, y);
      // A tap leaves a dot.
      // A path with no length paints nothing, and a tap has none.
      applyStrokeAt(ctx, x + 0.01, y);
    }

    function move(e: PointerEvent) {
      if (!drawing) return;
      if (before) ctx.putImageData(before, 0, 0);
      applyStrokeAt(ctx, ...spot(e));
    }

    function up(e: PointerEvent) {
      if (!drawing) return;
      // A quick stroke on a slow phone lifts well past its last move.
      if (e.type === "pointerup") move(e);
      drawing = false;
      before = null;
      strokeCountRef.current += 1;
      // Pitfall 4: bake on pointerup AFTER a 250ms idle settle. Pointermove
      // never bakes — it only paints to the visible canvas (cheap).
      bakeTimer = setTimeout(bake, 250);
    }

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    // Pointerleave doubles as pointerup so a stroke ending outside the canvas
    // still settles. Without this, dragging off the edge leaves `drawing=true`
    // and the next pointermove inside the canvas extends the stale path.
    canvas.addEventListener("pointerleave", up);

    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointerleave", up);
      if (bakeTimer) {
        clearTimeout(bakeTimer);
        bake();
      }
    };
  }, [tool, color, opacity]);

  function handleToolChange(next: DrawTool) {
    setTool(next);
  }

  return (
    <NodeViewWrapper
      className={DRAWING_WRAPPER_CLASS}
      data-type="drawing-canvas"
    >
      <div className={DRAWING_TOOLROW_CLASS}>
        <button
          type="button"
          data-tool="pen"
          aria-label="Pen tool"
          aria-pressed={tool === "pen"}
          title="Pen"
          onClick={() => handleToolChange("pen")}
          className={`${DRAWING_TOOL_BTN_CLASS} ${
            tool === "pen" ? DRAWING_TOOL_BTN_ACTIVE_CLASS : ""
          }`}
        >
          <MorphIcon icon={Pencil} size={14} strokeWidth={1.8} reducedMotion="user" />
        </button>
        <button
          type="button"
          data-tool="highlighter"
          aria-label="Highlighter tool"
          aria-pressed={tool === "highlighter"}
          title="Highlighter"
          onClick={() => handleToolChange("highlighter")}
          className={`${DRAWING_TOOL_BTN_CLASS} ${
            tool === "highlighter" ? DRAWING_TOOL_BTN_ACTIVE_CLASS : ""
          }`}
        >
          <MorphIcon icon={Highlighter} size={14} strokeWidth={1.8} reducedMotion="user" />
        </button>
        <button
          type="button"
          data-tool="eraser"
          aria-label="Eraser tool"
          aria-pressed={tool === "eraser"}
          title="Eraser"
          onClick={() => handleToolChange("eraser")}
          className={`${DRAWING_TOOL_BTN_CLASS} ${
            tool === "eraser" ? DRAWING_TOOL_BTN_ACTIVE_CLASS : ""
          }`}
        >
          <MorphIcon icon={Eraser} size={14} strokeWidth={1.8} reducedMotion="user" />
        </button>
        <input
          type="color"
          data-tool-input="color"
          aria-label="Stroke color"
          title="Stroke color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          className={DRAWING_COLOR_INPUT_CLASS}
        />
        {tool === "highlighter" ? (
          <>
            <input
              type="range"
              data-tool-input="opacity"
              aria-label="Stroke opacity"
              title="Stroke opacity (highlighter)"
              min={10}
              max={100}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className={DRAWING_OPACITY_INPUT_CLASS}
            />
            <span className="text-[10px] text-[var(--text-on-surface-quiet)]">
              {opacity}%
            </span>
          </>
        ) : null}
      </div>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className={DRAWING_CANVAS_CLASS}
        data-testid="drawing-canvas"
      />
    </NodeViewWrapper>
  );
}

export const DrawingCanvas = Node.create({
  name: "drawingCanvas",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      dataUrl: { default: null as string | null },
      width: { default: 480 },
      height: { default: 240 },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="drawing-canvas"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-type": "drawing-canvas" }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DrawingCanvasView);
  },
});

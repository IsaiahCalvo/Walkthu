"use client";

// Raster notes drawings retain their existing document format. Pointer input
// paints directly; only completed gestures serialize back into the editor.

import { Node } from "@tiptap/core";
import {
  ReactNodeViewRenderer,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { useIsReadonly } from "../viewer-mode";
import {
  type DrawTool,
  configureContext,
  beginStrokeAt,
  applyStrokeAt,
  HIGHLIGHTER_DEFAULT_COLOR,
  HIGHLIGHTER_DEFAULT_OPACITY_PCT,
  ERASER_LINE_WIDTH,
  PEN_LINE_WIDTH,
  HIGHLIGHTER_LINE_WIDTH,
} from "./tiptap-drawing-canvas-tools";
import {
  DRAWING_WRAPPER_CLASS,
  DRAWING_TOOLROW_CLASS,
  DRAWING_TOOL_BTN_CLASS,
  DRAWING_TOOL_BTN_ACTIVE_CLASS,
  DRAWING_CANVAS_CLASS,
} from "./tiptap-drawing-styles";
import { SurveyIcon } from "../survey/SurveyIcon";
import { SurveyColorControl } from "../survey/survey-color-control";
import { eraserCursor } from "../eraser-cursor";
import { useEraserCursor } from "../use-eraser-cursor";
import AnnotationSizeControl, { ANNOTATION_SIZE_PRESETS } from "../survey/components/AnnotationSizeControl";
import "../survey/survey-dropdown-controls.css";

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
  editor,
}: NodeViewProps) {
  const isReadonly = useIsReadonly();
  const isEditable = !isReadonly && editor?.isEditable !== false;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const highlighterRef = useRef<HTMLCanvasElement>(null);
  // Per-NodeView local tool state (RESEARCH A3). Defaults locked from D-17.
  const [tool, setTool] = useState<DrawTool>("pen");
  const [widthPx, setWidthPx] = useState(PEN_LINE_WIDTH);
  const widthsRef = useRef({ pen: PEN_LINE_WIDTH, highlighter: HIGHLIGHTER_LINE_WIDTH, eraser: ERASER_LINE_WIDTH });
  useEraserCursor(canvasRef, isEditable && tool === "eraser", widthPx / 2);
  const [color, setColor] = useState<string>("#000000");
  const colorsRef = useRef({ pen: "#000000", highlighter: HIGHLIGHTER_DEFAULT_COLOR });
  const [opacity, setOpacity] = useState<number>(100);
  const opacitiesRef = useRef({ pen: 100, highlighter: HIGHLIGHTER_DEFAULT_OPACITY_PCT });
  // Stroke counter for the DoS gate. Doesn't trigger re-render — kept in a
  // ref so it survives effect re-runs without resetting.
  const strokeCountRef = useRef(0);

  const width = (node.attrs.width as number | null) ?? 480;
  const height = (node.attrs.height as number | null) ?? 240;
  const persistedDataUrl = (node.attrs.dataUrl as string | null) ?? null;

  const configRef = useRef({ tool, color, opacity, widthPx });
  const updateRef = useRef(updateAttributes);
  const emittedRef = useRef<string | null>(null);
  const drawingRef = useRef(false);
  const dirtyRef = useRef(false);
  const restoringRef = useRef(false);
  useEffect(() => { configRef.current = { tool, color, opacity, widthPx }; }, [tool, color, opacity, widthPx]);
  useEffect(() => { updateRef.current = updateAttributes; }, [updateAttributes]);

  useEffect(() => {
    if (!isEditable) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (persistedDataUrl === emittedRef.current) {
      emittedRef.current = null;
      return;
    }
    emittedRef.current = null;
    let cancelled = false;
    if (!persistedDataUrl) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const image = new Image();
    restoringRef.current = true;
    image.onload = () => {
      if (!cancelled) restoringRef.current = false;
      // Never replay an older raster over a gesture made during image decode.
      if (cancelled || drawingRef.current || dirtyRef.current) return;
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
    };
    image.onerror = () => { if (!cancelled) restoringRef.current = false; };
    image.src = persistedDataUrl;
    return () => { cancelled = true; restoringRef.current = false; };
  }, [isEditable, persistedDataUrl]);

  useEffect(() => {
    if (!isEditable) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let pointerId: number | null = null;
    let inkContext = ctx;
    let highlightContext: CanvasRenderingContext2D | null = null;
    let bakeTimer: ReturnType<typeof setTimeout> | null = null;
    function bake() {
      if (editor && !editor.isEditable) return;
      if (!dirtyRef.current || drawingRef.current) return;
      const dataUrl = canvas!.toDataURL("image/png");
      if (typeof dataUrl !== "string" || dataUrl.length > MAX_DATAURL_BYTES) return;
      emittedRef.current = dataUrl;
      dirtyRef.current = false;
      updateRef.current({ dataUrl });
    }
    function point(event: PointerEvent) {
      const rect = canvas!.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0
        ? { x: (event.clientX - rect.left) * canvas!.width / rect.width, y: (event.clientY - rect.top) * canvas!.height / rect.height }
        : { x: event.offsetX, y: event.offsetY };
    }
    function down(event: PointerEvent) {
      if (editor && !editor.isEditable) return;
      if (restoringRef.current) return;
      if ((event.button !== undefined && event.button !== 0) || pointerId !== null || strokeCountRef.current >= MAX_STROKE_COUNT) return;
      if (bakeTimer) clearTimeout(bakeTimer);
      pointerId = event.pointerId;
      drawingRef.current = true;
      dirtyRef.current = true;
      event.preventDefault();
      canvas!.setPointerCapture?.(event.pointerId);
      const config = configRef.current;
      configureContext(ctx!, config.tool, config.color, config.opacity, config.widthPx);
      const overlay = highlighterRef.current;
      const overlayContext = overlay?.getContext("2d");
      highlightContext = config.tool !== "eraser" && (config.tool === "highlighter" || config.opacity < 100) && overlayContext !== ctx ? overlayContext ?? null : null;
      inkContext = highlightContext ?? ctx!;
      if (highlightContext && overlay) {
        highlightContext.clearRect(0, 0, overlay.width, overlay.height);
        configureContext(highlightContext, config.tool, config.color, 100, config.widthPx);
        highlightContext.globalCompositeOperation = "source-over";
        overlay.style.opacity = String(ctx!.globalAlpha);
        overlay.style.mixBlendMode = config.tool === "highlighter" ? "multiply" : "normal";
      }
      const p = point(event);
      beginStrokeAt(inkContext, p.x, p.y);
    }
    function move(event: PointerEvent) {
      if (!drawingRef.current || pointerId !== event.pointerId) return;
      const samples = event.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length ? samples : [event]) {
        const p = point(sample);
        applyStrokeAt(inkContext!, p.x, p.y);
      }
    }
    function up(event?: PointerEvent) {
      if (!drawingRef.current || (event && pointerId !== event.pointerId)) return;
      if (event?.type === "pointerup") move(event);
      if (highlightContext && highlighterRef.current) {
        // One alpha composite per gesture prevents darker joints and retraces
        // for translucent pen ink as well as the highlighter.
        ctx!.drawImage(highlighterRef.current, 0, 0);
        highlightContext.clearRect(0, 0, canvas!.width, canvas!.height);
        highlightContext = null;
      }
      drawingRef.current = false;
      const id = pointerId;
      pointerId = null;
      if (id !== null && canvas!.hasPointerCapture?.(id)) canvas!.releasePointerCapture(id);
      strokeCountRef.current++;
      if (bakeTimer) clearTimeout(bakeTimer);
      bakeTimer = setTimeout(bake, 250);
    }
    function blur() { up(); bake(); }
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("lostpointercapture", up);
    window.addEventListener("blur", blur);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("lostpointercapture", up);
      window.removeEventListener("blur", blur);
      up();
      if (bakeTimer) clearTimeout(bakeTimer);
      bake();
    };
  }, [editor, isEditable]);

  function handleToolChange(next: DrawTool) {
    widthsRef.current[tool] = widthPx;
    setWidthPx(widthsRef.current[next]);
    if (tool !== "eraser") { colorsRef.current[tool] = color; opacitiesRef.current[tool] = opacity; }
    setTool(next);
    if (next !== "eraser") { setColor(colorsRef.current[next]); setOpacity(opacitiesRef.current[next]); }
  }

  if (!isEditable) {
    return <NodeViewWrapper className={DRAWING_WRAPPER_CLASS} data-type="drawing-canvas">
      {persistedDataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- Persisted raster data URLs need no image optimization.
        <img src={persistedDataUrl} alt="Saved note drawing" width={width} height={height} draggable={false} style={{ display: "block", maxWidth: "100%", height: "auto" }} />
      ) : <div role="img" aria-label="Empty note drawing" style={{ width, maxWidth: "100%", aspectRatio: `${width} / ${height}` }} />}
    </NodeViewWrapper>;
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
          <SurveyIcon name="pen" size={16} />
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
          <SurveyIcon name="highlighter" size={16} />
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
          <SurveyIcon name="eraser" size={16} />
        </button>
        {tool !== "eraser" ? <SurveyColorControl color={color} opacity={opacity / 100} label="Stroke color"
          onChange={(nextColor, nextOpacity) => { setColor(nextColor); setOpacity(Math.round(nextOpacity * 100)); }} />
        :null}
        <AnnotationSizeControl
          label={tool === "eraser" ? "Eraser size" : "Width"}
          value={tool === "eraser" ? widthPx / 2 : widthPx}
          min={tool === "eraser" ? 4 : 1}
          max={tool === "eraser" ? 64 : 200}
          decimals={tool === "eraser" ? 0 : 1}
          presets={tool === "eraser" ? ANNOTATION_SIZE_PRESETS.eraser : ANNOTATION_SIZE_PRESETS.width}
          onValueCommit={size => setWidthPx(Number(size) * (tool === "eraser" ? 2 : 1))}
          variant="pill" unit="pt" width="var(--chrome-field-w)"
        />
      </div>
      <div style={{ position: "relative", width, maxWidth: "100%" }}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className={DRAWING_CANVAS_CLASS}
        style={{ maxWidth: "100%", height: "auto", cursor: tool === "eraser" ? eraserCursor(widthPx / 2) : "crosshair" }}
        data-testid="drawing-canvas"
      />
      <canvas
        ref={highlighterRef}
        width={width}
        height={height}
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", mixBlendMode: "multiply" }}
      />
      </div>
    </NodeViewWrapper>
  );
}

// TipTap commands extension — declare the `insertDrawingCanvas` command so
// the toolbar can call `editor.chain().focus().insertDrawingCanvas().run()`
// without handcrafting the insertContent payload.
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    drawingCanvas: {
      /** Insert a fresh empty drawing canvas at the current cursor. */
      insertDrawingCanvas: () => ReturnType;
    };
  }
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
  addCommands() {
    return {
      insertDrawingCanvas:
        () =>
        ({ chain }) =>
          chain().focus().insertContent({ type: this.name }).run(),
    };
  },
});

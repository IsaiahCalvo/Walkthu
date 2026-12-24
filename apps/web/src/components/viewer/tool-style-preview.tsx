/**
 * What the armed tool will draw, on the small card above its colour picker:
 * Survey's SheetPreview (Survey src/mobile/MobileToolSheetControls.jsx and
 * src/utils/toolStylePreview.js). Colour, width and line style together, on
 * grey paper as wide as the picker. Text tools have none, as in Survey.
 */
import type { ReactNode } from "react";
import { pagePxToPt } from "./markup-units";

type Point = readonly [number, number];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function dashFor(style: string | undefined, width: number): string | undefined {
  if (style === "dashed") return `${width * 3} ${width * 2}`;
  if (style === "dotted") return `0.01 ${width * 2}`;
  if (style === "longDash") return `${width * 6.5} ${width * 3}`;
  if (style === "dashDot") return `${width * 5.5} ${width * 2} ${width} ${width * 2}`;
  return undefined;
}

/** A scalloped outline through a closed ring, each side cut into bumps about `bump` long. */
export function cloudPreviewPath(points: readonly Point[], bump = 10): string {
  if (points.length < 3) return "";
  const ring = [...points, points[0]!];
  let d = `M${ring[0]![0].toFixed(2)} ${ring[0]![1].toFixed(2)}`;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[i + 1]!;
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length < 0.01) continue;
    const count = Math.max(1, Math.round(length / bump));
    const r = ((length / count) / 2) * 1.08;
    for (let k = 1; k <= count; k += 1) {
      const x = x1 + ((x2 - x1) * k) / count;
      const y = y1 + ((y2 - y1) * k) / count;
      d += ` A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`;
    }
  }
  return `${d} Z`;
}

type ShapeName = "rect" | "ellipse" | "polygon";

const RINGS: Record<ShapeName, readonly Point[]> = {
  rect: [[98, 9], [222, 9], [222, 39], [98, 39]],
  polygon: [[118, 38], [106, 18], [150, 8], [210, 14], [206, 38]],
  ellipse: Array.from({ length: 16 }, (_, i): Point => {
    const angle = (i / 16) * Math.PI * 2;
    return [160 + 62 * Math.cos(angle), 24 + 15 * Math.sin(angle)];
  }),
};

type PreviewKind = "shape" | "line" | "polyline" | "stroke" | "counter";

const KINDS: Record<string, { kind: PreviewKind; shape?: ShapeName; cloud?: boolean }> = {
  pen: { kind: "stroke" },
  highlighter: { kind: "stroke" },
  line: { kind: "line" },
  arrow: { kind: "line" },
  "measure-length": { kind: "line" },
  polyline: { kind: "polyline" },
  rect: { kind: "shape", shape: "rect" },
  rectangle: { kind: "shape", shape: "rect" },
  cloud: { kind: "shape", shape: "rect", cloud: true },
  ellipse: { kind: "shape", shape: "ellipse" },
  circle: { kind: "shape", shape: "ellipse" },
  polygon: { kind: "shape", shape: "polygon" },
  "measure-area": { kind: "shape", shape: "polygon" },
  "measure-perimeter": { kind: "shape", shape: "polygon" },
  "measure-wall-area": { kind: "shape", shape: "polygon" },
  "measure-volume": { kind: "shape", shape: "polygon" },
  "measure-polylength": { kind: "polyline" },
  counter: { kind: "counter" },
};

/** The preview a tool gets; null for the tools Survey draws none for. */
export function toolPreviewKind(tool: string) {
  return KINDS[tool.toLowerCase().replace(/^shape-/, "")] ?? null;
}

export function ToolStylePreview({
  tool,
  color,
  opacity,
  fillColor,
  fillOpacity,
  widthPx = 3,
  lineStyle,
}: {
  tool: string;
  color: string;
  opacity: number;
  fillColor?: string;
  fillOpacity?: number;
  widthPx?: number;
  lineStyle?: string;
}) {
  const preview = toolPreviewKind(tool);
  if (!preview) return null;
  const width = clamp(pagePxToPt(widthPx) || 1, 1, 22);
  const ink = { stroke: color, strokeOpacity: clamp(opacity, 0, 1) };
  let body: ReactNode;
  if (preview.kind === "counter") {
    // The pin's colour is its fill, the number's is its ink.
    const r = clamp((pagePxToPt(widthPx) || 14) / 2, 6, 19);
    body = (
      <>
        <circle cx="160" cy="24" r={r} fill={fillColor ?? "#ffffff"} fillOpacity={clamp(fillOpacity ?? 1, 0, 1)} />
        <text x="160" y="24" textAnchor="middle" dominantBaseline="central" fill={color} style={{ font: `700 ${Math.round(r * 1.1)}px Arial` }}>1</text>
      </>
    );
  } else if (preview.kind === "shape") {
    const filled = Boolean(fillColor && fillColor !== "none");
    const weight = Math.min(width, 8);
    const paint = {
      ...ink,
      fill: filled ? fillColor : "none",
      fillOpacity: filled ? clamp(fillOpacity ?? 1, 0, 1) : 0,
      strokeWidth: weight,
      strokeLinejoin: "round" as const,
      strokeLinecap: lineStyle === "dotted" ? ("round" as const) : ("butt" as const),
      strokeDasharray: dashFor(lineStyle, weight),
    };
    const shape = preview.shape ?? "rect";
    body =
      preview.cloud || lineStyle === "cloud" ? (
        <path d={cloudPreviewPath(RINGS[shape])} data-preview-cloud="true" {...paint} strokeDasharray={undefined} strokeLinecap="round" />
      ) : shape === "ellipse" ? (
        <ellipse cx="160" cy="24" rx="62" ry="15" {...paint} />
      ) : shape === "polygon" ? (
        <path d="M118 38 L106 18 L150 8 L210 14 L206 38 Z" {...paint} />
      ) : (
        <rect x="98" y="9" width="124" height="30" rx="1" {...paint} />
      );
  } else {
    const freehand = preview.kind === "stroke";
    const weight = freehand ? width : Math.min(width, 10);
    const style = freehand || lineStyle === "cloud" ? "solid" : lineStyle;
    const d =
      preview.kind === "line"
        ? "M40 24 H272"
        : preview.kind === "polyline"
          ? "M44 34 L104 12 L164 34 L224 12 L276 30"
          : "M40 30 C 86 4, 118 44, 160 24 S 238 6, 280 22";
    body = (
      <>
        <path
          d={d}
          fill="none"
          {...ink}
          strokeWidth={weight}
          strokeLinecap={style === "dotted" || freehand ? "round" : "butt"}
          strokeLinejoin="round"
          strokeDasharray={dashFor(style, weight)}
        />
        {tool.endsWith("arrow") ? (
          <path
            d={`M${272 + weight * 2.4} 24 L${272 - weight * 1.2} ${24 - weight * 2} L${272 - weight * 1.2} ${24 + weight * 2} Z`}
            fill={color}
            fillOpacity={ink.strokeOpacity}
          />
        ) : null}
      </>
    );
  }
  return (
    <div className="tool-style-preview" data-tool-style-preview={preview.kind} aria-hidden="true">
      <div className="tool-style-preview__paper">
        <svg viewBox="0 0 320 48" preserveAspectRatio="xMidYMid meet">{body}</svg>
      </div>
    </div>
  );
}

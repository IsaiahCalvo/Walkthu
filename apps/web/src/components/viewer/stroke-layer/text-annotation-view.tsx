import {textBoxPaint} from "./text-box-paint";
import {ShapeStrokeView} from "./shape-render";
import {textCloudStroke} from "./text-cloud-stroke";
import type { CSSProperties } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { buildArrowheadRenderSpec } from "../survey/utils/calloutArrowhead";
import { calloutLeader, calloutSegments } from "./callout-geometry";
import { textBoxFromStroke } from "./text-box-geometry";
import { buildPlainTextContentStyle } from "../survey/utils/textContentStyle";

export function textAnnotationStyle(
  stroke: Pick<AnnotationStroke, "text" | "color" | "opacity">,
): CSSProperties {
  const text = stroke.text!,
    format = text.format ?? {};
  return {
    ...buildPlainTextContentStyle({
      innerWidth: "100%",
      innerDisplayHeight: "100%",
      fontSize: text.fontSizePx,
      fontFamily: format.fontFamily ?? "Arial",
      fontWeight: format.bold ? "bold" : "normal",
      fontStyle: format.italic ? "italic" : "normal",
      color: stroke.color,
      textAlign: format.textAlign ?? "left",
      verticalAlign:
        format.verticalAlign ?? (text.kind === "callout" ? "middle" : "top"),
      underline: format.underline,
      linethrough: format.strike,
      lineHeight: text.kind === "callout" ? 1 : 1.16,
    }),
    boxSizing: "border-box",
    padding: text.kind === "callout" ? "0 6px" : "6px",
    opacity: stroke.opacity,
    ...(text.kind === "callout"
      ? {
          fontKerning: "none",
          textRendering: "geometricPrecision",
          fontVariantLigatures: "none",
        }
      : {}),
  };
}

export function TextAnnotationView({
  stroke,
  width,
  height,
  hideText = false,
}: {
  stroke: AnnotationStroke;
  width: number;
  height: number;
  hideText?: boolean;
}) {
  const box = textBoxFromStroke(stroke, width, height);
  if (!box || !stroke.text) return null;
  const format = stroke.text.format ?? {},
    leader = calloutLeader(stroke);
  const segments = calloutSegments(box, leader, width, height);
  const line = segments[1]?.map((p) => ({
    x: p.xPct * width,
    y: p.yPct * height,
  }));
  const color = format.borderColor ?? stroke.color,
    borderWidth = format.borderWidth ?? 2;
  const paint = textBoxPaint(format,stroke.color,stroke.text.kind==="callout",stroke.lineStyle);
  const dash = paint.dash?.join(" ");
  const headStyle = format.arrowheadStyle ?? "solidTriangle";
  const angle = line
    ? Math.atan2(line[2]!.y - line[1]!.y, line[2]!.x - line[1]!.x)
    : 0;
  const head = line
    ? buildArrowheadRenderSpec(
        headStyle,
        line[2]!.x,
        line[2]!.y,
        (angle * 180) / Math.PI,
        color,
        borderWidth,
      )
    : null;
  const drawnLine = line?.map((p) => ({ ...p }));
  if (
    drawnLine &&
    (headStyle === "solidTriangle" || headStyle === "openTriangle")
  ) {
    const inset = Math.max(8, borderWidth * 3) / 3;
    drawnLine[2]!.x -= inset * Math.cos(angle);
    drawnLine[2]!.y -= inset * Math.sin(angle);
  }
  return (
    <>
      {drawnLine ? (
        <g
          data-callout-leader=""
          opacity={format.borderOpacity ?? stroke.opacity}
        >
          <polyline
            points={drawnLine.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke={color}
            strokeWidth={borderWidth}
            strokeLinecap="round"
            strokeDasharray={dash}
          />
          {head?.polygon ? (
            <polygon {...head.polygon} />
          ) : head?.polyline ? (
            <polyline {...head.polyline} />
          ) : head?.circle ? (
            <circle {...head.circle} />
          ) : head?.line ? (
            <line {...head.line} />
          ) : null}
        </g>
      ) : null}
      <g transform={`rotate(${box.angle} ${box.x} ${box.y})`}>
        {stroke.lineStyle === "cloud" ? <ShapeStrokeView stroke={textCloudStroke([{xPct:box.x/width,yPct:box.y/height},{xPct:(box.x+box.width)/width,yPct:box.y/height},{xPct:(box.x+box.width)/width,yPct:(box.y+box.height)/height},{xPct:box.x/width,yPct:(box.y+box.height)/height}],format,stroke.color,stroke.opacity,stroke.text.kind==="callout")} width={width} height={height}/> : paint.fill || paint.borderWidth > 0 ? (
          <rect
            x={box.x}
            y={box.y}
            width={box.width}
            height={box.height}
            rx={0}
            fill={format.fillColor ?? "transparent"}
            fillOpacity={format.fillOpacity ?? 1}
            stroke={paint.borderWidth > 0 ? color : "none"}
            strokeOpacity={format.borderOpacity ?? stroke.opacity}
            strokeWidth={paint.borderWidth}
            strokeDasharray={dash}
          />
        ) : null}
        {!hideText ? (
          <foreignObject
            x={box.x}
            y={box.y}
            width={box.width}
            height={box.height}
          >
            <div data-annotation-text="" style={textAnnotationStyle(stroke)}>
              <span>{stroke.text.value}</span>
            </div>
          </foreignObject>
        ) : null}
      </g>
    </>
  );
}

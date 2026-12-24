import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { COUNTER_FONT, counterDrawing } from "@/lib/counter-marks";

/** One Counter pin, drawn as Survey draws it: a filled drop with its number, no line. */
export function CounterPin({
  stroke,
  width,
  height,
  annotationId,
  glow,
}: {
  stroke: Pick<AnnotationStroke, "points" | "color" | "shape" | "counter">;
  /** The page's size, in the units to draw in. */
  width: number;
  height: number;
  annotationId?: string;
  glow?: boolean;
}) {
  const pin = counterDrawing(stroke, { width, height });
  if (!pin) return null;
  return (
    <g data-counter-pin={annotationId ?? ""} pointerEvents="none">
      <path d={pin.pathD} fill={pin.pinColor} fillOpacity={pin.pinOpacity} stroke="none" />
      {glow ? null : (
        <text
          x={pin.center.x}
          y={pin.center.y}
          textAnchor="middle"
          dominantBaseline="central"
          fill={pin.numberColor}
          fontSize={pin.fontSize}
          fontWeight={700}
          fontFamily={COUNTER_FONT}
          style={{ userSelect: "none", fontVariantNumeric: "tabular-nums" }}
        >
          {pin.label}
        </text>
      )}
    </g>
  );
}

import type { PointerEvent } from "react";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { calloutLeader } from "./callout-geometry";
import type { StrokePoint } from "./stroke-path";

export function CalloutHandles({
  annotation,
  stroke,
  width,
  height,
  scale,
  onStart,
  onMove,
  onEnd,
  onCancel,
}: {
  annotation: AnnotationRecord;
  stroke: AnnotationStroke;
  width: number;
  height: number;
  scale: number;
  onStart: (
    event: PointerEvent<HTMLElement>,
    annotation: AnnotationRecord,
    part: "tip" | "knee",
  ) => void;
  onMove: (event: PointerEvent<HTMLElement>) => void;
  onEnd: (event: PointerEvent<HTMLElement>) => void;
  onCancel: (event: PointerEvent<HTMLElement>) => void;
}) {
  const leader = calloutLeader(stroke);
  if (!leader) return null;
  return (Object.entries(leader) as Array<["tip" | "knee", StrokePoint]>).map(
    ([part, point]) => (
      <button
        key={part}
        type="button"
        aria-label={part === "tip" ? "Move callout arrow" : "Move callout bend"}
        data-callout-handle={part}
        style={{
          position: "absolute",
          left: point.xPct * width - 5.5 * scale,
          top: point.yPct * height - 5.5 * scale,
          width: 11 * scale,
          height: 11 * scale,
          borderRadius: "50%",
          border: "1.5px solid #4a90e2",
          background: "white",
          zIndex: 58,
          pointerEvents: "auto",
          touchAction: "none",
        }}
        onPointerDown={(event) => onStart(event, annotation, part)}
        onPointerMove={onMove}
        onPointerUp={onEnd}
        onPointerCancel={onCancel}
      />
    ),
  );
}

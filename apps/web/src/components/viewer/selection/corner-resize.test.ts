import { describe, expect, it } from "vitest";
import { transformForSession, type TransformSession } from "./stroke-transform-interaction";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";

const rect: AnnotationStroke = {
  points: [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.3, yPct: 0.3 },
  ],
  color: "#ff0000",
  opacity: 1,
  widthPx: 2,
  shape: { kind: "rect" },
};

const session = (stroke: AnnotationStroke): TransformSession => ({
  annotationId: "a",
  initialStroke: stroke,
  start: { x: 200, y: 200 },
  bbox: { left: 100, top: 100, width: 100, height: 100 },
  mode: "resize",
  handle: "br",
  pointerId: 1,
});

describe("corner resize (Survey)", () => {
  it("stretches freely without Shift", () => {
    const t = transformForSession(session(rect), { x: 300, y: 250 }, false);
    expect(t).toMatchObject({ kind: "resize", scaleX: 2, scaleY: 1.5 });
  });

  it("keeps proportions with Shift, following the bigger move", () => {
    const t = transformForSession(session(rect), { x: 300, y: 250 }, true);
    expect(t).toMatchObject({ kind: "resize", scaleX: 2, scaleY: 2 });
  });

  it("stretches a text box freely, so a corner drag can make it tall", () => {
    const box = { ...rect, text: { kind: "textbox", content: "Move this", fontSizePx: 16 } } as unknown as AnnotationStroke;
    expect(transformForSession(session(box), { x: 210, y: 300 }, false)).toMatchObject({ kind: "resize", scaleX: 1.1, scaleY: 2 });
    expect(transformForSession(session(box), { x: 210, y: 300 }, true)).toMatchObject({ kind: "resize", scaleX: 2, scaleY: 2 });
  });

  it("always keeps a picture's proportions", () => {
    const picture = { ...rect, image: { src: "x" } } as unknown as AnnotationStroke;
    const t = transformForSession(session(picture), { x: 300, y: 250 }, false);
    expect(t).toMatchObject({ kind: "resize", scaleX: 2, scaleY: 2 });
  });
});

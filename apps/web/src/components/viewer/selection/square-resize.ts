import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  createSquareSnapGate,
  snapToSquare,
  squareGuide,
  type SquareGate,
  type SquareGuideLine,
} from "@/vendor/survey-viewer/src/utils/squareSnap.js";
import { turnPoint } from "./rotation";
import type { StrokeTransform } from "./stroke-selection-model";
import type { TransformSession } from "./stroke-transform-interaction";

type Resize = Extract<StrokeTransform, { kind: "resize" }>;

/** The marks that settle on a square or circle: a Rectangle or an Ellipse, a cloud border included. */
export function settlesSquare(stroke: AnnotationStroke) {
  const kind = stroke.shape?.kind;
  return (kind === "rect" || kind === "ellipse") && !stroke.text && !stroke.image && !stroke.textMarkup;
}

/**
 * Survey's square snap (squareSnap.js, KAL-1061) for one frame of a resize: a
 * shape whose sides come close settles on a square or circle, at any turn, and
 * lets go as the pull goes on. `held` says which sides already line up with
 * another mark. `gate` lives as long as the drag.
 */
export function settleSquareResize(
  session: TransformSession,
  transform: Resize,
  gate: { current: SquareGate | null },
  options: {
    pageWidth: number;
    pageHeight: number;
    unitsPerPx: number;
    coarse: boolean;
    heldX: boolean;
    heldY: boolean;
  },
): { transform: Resize; square: SquareGuideLine | null } {
  const { bbox } = session;
  const handle = session.handle ?? "br";
  const affectsX = handle !== "mt" && handle !== "mb";
  const affectsY = handle !== "ml" && handle !== "mr";
  const pointer = { unitsPerPx: options.unitsPerPx, coarse: options.coarse };
  gate.current ??= createSquareSnapGate({
    width: bbox.width,
    height: bbox.height,
    corner: affectsX && affectsY,
    ...pointer,
  });
  const angle = transform.frameAngle ?? 0;
  const middle = { x: bbox.left + bbox.width / 2, y: bbox.top + bbox.height / 2 };
  const anchor = turnPoint({ x: transform.anchorX, y: transform.anchorY }, middle, -angle);
  const laid = (from: number, size: number, about: number, scale: number) => {
    const a = about + (from - about) * scale;
    const b = about + (from + size - about) * scale;
    return { low: Math.min(a, b), size: Math.abs(b - a), growsLow: Math.min(a, b) < about - 1e-6, growsHigh: Math.max(a, b) > about + 1e-6 };
  };
  const x = laid(bbox.left, bbox.width, anchor.x, transform.scaleX);
  const y = laid(bbox.top, bbox.height, anchor.y, transform.scaleY);
  // An upright shape stays on the page; a turned one resizes freely.
  const room = (side: typeof x, about: number, page: number) =>
    angle ? Infinity : Math.max(side.size, side.growsLow && side.growsHigh
      ? 2 * Math.min(about, page - about)
      : side.growsLow ? about : page - about);
  const settled = snapToSquare({
    width: x.size,
    height: y.size,
    affectsX,
    affectsY,
    heldX: options.heldX,
    heldY: options.heldY,
    maxWidth: room(x, anchor.x, options.pageWidth),
    maxHeight: room(y, anchor.y, options.pageHeight),
    gate: gate.current,
    ...pointer,
  });
  if (!settled.square) return { transform, square: null };
  const next: Resize = {
    ...transform,
    scaleX: (Math.sign(transform.scaleX) || 1) * (settled.width / bbox.width),
    scaleY: (Math.sign(transform.scaleY) || 1) * (settled.height / bbox.height),
  };
  const nx = laid(bbox.left, bbox.width, anchor.x, next.scaleX);
  const ny = laid(bbox.top, bbox.height, anchor.y, next.scaleY);
  const line = squareGuide({ left: nx.low, top: ny.low, width: nx.size, height: ny.size }, handle, (next.scaleX < 0) !== (next.scaleY < 0));
  // The line turns with the shape, about the middle it had as the drag began.
  const a = turnPoint({ x: line.x1, y: line.y1 }, middle, angle);
  const b = turnPoint({ x: line.x2, y: line.y2 }, middle, angle);
  return { transform: next, square: { x1: a.x, y1: a.y, x2: b.x, y2: b.y } };
}

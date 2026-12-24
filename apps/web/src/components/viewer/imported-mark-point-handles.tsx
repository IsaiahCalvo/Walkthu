import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { resolveMidpointHandlePosition } from "@/vendor/survey-viewer/src/utils/lineDragMath";
import type { XY } from "@/lib/appearance-paths";
import type { PointKind } from "@/lib/imported-mark-points";
import type { ImportedAnnotationBox } from "./pdf-imported-annotation-overlay-model";
import { PolyVertexHandles } from "./selection/poly-vertex-handles";
import { suiteHandleScale } from "./selection/selection-handle-look";
import { StrokePointHandles } from "./selection/stroke-resize-handles";
import type { EditablePoly } from "./stroke-layer/poly-edit";
import type { VertexPick } from "./selection/use-vertex-pick";
import { VertexMenu } from "./selection/vertex-menu";

type Press = ReactPointerEvent<HTMLButtonElement>;

export type MarkPointEdits = {
  shape: { kind: PointKind; points: XY[] };
  pick: VertexPick;
  /** Page px in one PDF point. */
  unitsPerPt: number;
  /** A line's grabber: 0 and 1 are its ends, 2 bends it. A corner's index on the others. */
  onDrag: (event: Press, index: number) => void;
  /** Adds a point in the middle of a side, and takes hold of it. */
  onAdd: (event: Press, side: number) => void;
  /** Lets go of the point unmoved: a long press opened its menu. */
  onLetGo: () => void;
};

/**
 * The dots of a PDF's own line, polyline or polygon, as on your own marks:
 * drag a point, bend a line, add a point with "+", take one away. They sit
 * inside the mark's selection box, so they undo its turn.
 */
export function ImportedMarkPointHandles({
  edits: { shape, pick, unitsPerPt, onDrag, onAdd, onLetGo },
  markId,
  box,
  rotation,
  userScale,
  inverseScale,
  dragging,
  ...events
}: {
  edits: MarkPointEdits;
  markId: string;
  /** The mark's box on the layer. */
  box: ImportedAnnotationBox;
  rotation: number;
  userScale: number;
  /** Layer units in one screen px. */
  inverseScale: number;
  dragging: boolean;
  onPointerMove: (event: Press) => void;
  onPointerUp: (event: Press) => void;
  onPointerCancel: (event: Press) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scale = suiteHandleScale(inverseScale, unitsPerPt * userScale);
  const points = shape.points.map((point) => ({
    x: point.x * userScale - box.left,
    y: point.y * userScale - box.top,
  }));
  let dots;
  if (shape.kind === "line") {
    const start = points[0]!;
    const end = points.at(-1)!;
    const span = Math.hypot(end.x - start.x, end.y - start.y);
    dots = (
      <StrokePointHandles
        kind="line"
        points={[start, end, resolveMidpointHandlePosition(start, end, points.length === 3 ? points[1]! : null)]}
        scale={scale}
        look={{ suite: true, spacingPx: span > 0 ? span / 2 / scale : undefined }}
        hidden={dragging}
        onStart={onDrag}
        {...events}
      />
    );
  } else {
    const poly: EditablePoly = { kind: shape.kind, points };
    const { focused, menu } = pick;
    dots = (
      <>
        <PolyVertexHandles
          poly={poly}
          dragging={dragging}
          scale={scale}
          suite
          focusedIndex={focused?.index ?? null}
          onCornerDown={(event, index) => {
            if (event.button !== 0) return;
            pick.setMenu(null);
            if (event.altKey) {
              event.preventDefault();
              event.stopPropagation();
              pick.deleteVertex(markId, index);
              return;
            }
            pick.setFocused({ annotationId: markId, index });
            onDrag(event, index);
          }}
          onCornerMenu={(point, index) => {
            onLetGo();
            pick.setFocused({ annotationId: markId, index });
            pick.setMenu({ annotationId: markId, index, ...point });
          }}
          onAddDown={(event, side) => {
            if (event.button !== 0) return;
            pick.setMenu(null);
            pick.setFocused({ annotationId: markId, index: side + 1 });
            onAdd(event, side);
          }}
          {...events}
        />
        {menu ? (
          <VertexMenu poly={poly} pick={pick} selectionTarget={() => ref.current} />
        ) : null}
      </>
    );
  }
  return (
    <div
      ref={ref}
      data-pdf-imported-annotation-points-editor
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        transform: rotation ? `rotate(${-rotation}deg)` : undefined,
        transformOrigin: "50% 50%",
      }}
    >
      {dots}
    </div>
  );
}

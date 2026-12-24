import { CanvasContextMenu } from "../canvas-context-menu";
import { canRemovePolyPoint, type EditablePoly } from "../stroke-layer/poly-edit";
import type { VertexPick } from "./use-vertex-pick";

/** "Delete point" on a corner, "Add point here" on a side (Survey). */
export function VertexMenu({ poly, pick, selectionTarget }: {
  poly: EditablePoly;
  pick: VertexPick;
  selectionTarget: () => Element | null;
}) {
  const { menu } = pick;
  if (!menu) return null;
  const { annotationId, index, spot } = menu;
  return (
    <CanvasContextMenu
      x={menu.x} y={menu.y} touch={!!menu.touch} vertexMenu
      label="Vertex actions" selectionTarget={selectionTarget}
      items={[spot
        ? { label: "Add point here", onSelect: () => pick.addVertex(annotationId, spot) }
        : { label: "Delete point", disabled: !canRemovePolyPoint(poly), onSelect: () => pick.deleteVertex(annotationId, index) }]}
      onClose={() => pick.setMenu(null)}
    />
  );
}

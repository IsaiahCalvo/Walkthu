import { useCallback, useEffect, useRef, useState } from "react";
import { insertPolyPoint, removePolyPoint, type EditablePoly } from "../stroke-layer/poly-edit";
import { isSameMark } from "../stroke-layer/stroke-layer-model";

type Vertex = { annotationId: string; index: number };
/** A spot on a side: from corner `side` to the next, `t` of the way. */
export type PolySideSpot = { side: number; t: number };
type VertexMenu = {
  annotationId: string;
  x: number;
  y: number;
  /** A finger or pen opened it: finger-sized row. */
  touch?: boolean;
} & ({ index: number; spot?: undefined } | { index?: undefined; spot: PolySideSpot });

/**
 * A polygon's or polyline's corner picked for Delete, and the right-click menu
 * of its corners and sides, as in Survey. Both belong to the one selected
 * shape, `shapeId`, only. The stroke layer and the PDF's own marks share it.
 */
export function useVertexPick(
  shapeId: string | null,
  /** Saves the shape with this change; it does nothing when the change gives null. */
  onChange: (annotationId: string, change: (poly: EditablePoly) => EditablePoly | null) => void,
) {
  const [focused, setFocused] = useState<Vertex | null>(null);
  const [menu, setMenu] = useState<VertexMenu | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  const deleteVertex = useCallback((annotationId: string, index: number) => {
    onChangeRef.current(annotationId, (poly) => removePolyPoint(poly, index));
    setFocused(null);
    setMenu(null);
  }, []);
  const addVertex = useCallback((annotationId: string, { side, t }: PolySideSpot) => {
    onChangeRef.current(annotationId, (poly) => insertPolyPoint(poly, side, t));
    setFocused({ annotationId, index: side + 1 });
    setMenu(null);
  }, []);
  const focusedLive = focused && isSameMark(focused.annotationId, shapeId) ? focused : null;
  const menuLive = menu && isSameMark(menu.annotationId, shapeId) ? menu : null;
  // Delete or Backspace removes the picked corner, not the whole shape.
  // Capture phase so the viewer's delete-selection shortcut stays out.
  useEffect(() => {
    if (!focusedLive && !menuLive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menuLive) {
        event.preventDefault();
        event.stopPropagation();
        setMenu(null);
        setFocused(null);
        return;
      }
      if (!focusedLive || (event.key !== "Delete" && event.key !== "Backspace")) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("input, textarea, [contenteditable='true']")) return;
      event.preventDefault();
      event.stopPropagation();
      deleteVertex(focusedLive.annotationId, focusedLive.index);
    };
    // A press anywhere but on a corner lets go of it, so a later Delete takes the whole shape.
    const onPointerDown = (event: PointerEvent) => {
      const pressed = event.target as Element | null;
      if (pressed?.closest?.("[data-poly-vertex-menu]")) return;
      setMenu(null);
      if (!pressed?.closest?.("[data-poly-vertex]")) setFocused(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [deleteVertex, focusedLive, menuLive]);

  return { focused: focusedLive, menu: menuLive, setFocused, setMenu, deleteVertex, addVertex };
}

export type VertexPick = ReturnType<typeof useVertexPick>;

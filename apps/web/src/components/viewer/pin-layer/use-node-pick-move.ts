"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type RefObject } from "react";
import type { NodeRecord } from "@/lib/walkthroughs";
import {
  clampPickMove,
  holdPick,
  registerPickMover,
  usePublishCount,
  unionPickBox,
  type PickBox,
  type PickMover,
} from "../selection/pick-move";
import { useIsReadonly } from "../viewer-mode";
import type { NodePickDrag } from "./pin";
import { canonicalToDisplayFraction, pageRotation, toCanonical } from "./pin-coords";
import type { OptimisticPosition, PinLayerAction } from "./pin-state";
import { savedNodeId } from "./saved-node-ids";
import { saveNodeMove } from "./save-node-move";
import { cryptoRandomUuid } from "../stroke-layer/use-stroke-annotation-actions";
import { useTrackNodeStep } from "./use-node-history";

/** Half a Node, in page px: the whole circle stays on the page. */
const NODE_RADIUS_PX = 11;

type HeldNode = { id: string; pageIndex: number; from: OptimisticPosition };

/**
 * Nodes picked together, or together with drawn marks, move as one: a drag of
 * any of them, a drag of a picked mark, and the arrow keys (Survey).
 */
export function useNodePickMove({
  walkthroughId,
  floorId,
  pageIndex,
  nodes,
  selectedPinIds,
  optimisticPositions,
  overlayRef,
  dispatch,
}: {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  nodes: readonly NodeRecord[];
  selectedPinIds: ReadonlySet<string>;
  optimisticPositions: ReadonlyMap<string, OptimisticPosition>;
  overlayRef: RefObject<HTMLElement | null>;
  dispatch: Dispatch<PinLayerAction>;
}): { shown: ReadonlyMap<string, OptimisticPosition> | null; pickDrag: NodePickDrag } {
  const readonly = useIsReadonly();
  const trackNodeStep = useTrackNodeStep();
  const [shown, setShown] = useState<ReadonlyMap<string, OptimisticPosition> | null>(null);
  const heldRef = useRef<HeldNode[]>([]);
  const latest = useRef({ nodes, selectedPinIds, optimisticPositions, trackNodeStep });
  useLayoutEffect(() => {
    latest.current = { nodes, selectedPinIds, optimisticPositions, trackNodeStep };
  });

  const mover = useMemo<PickMover>(() => {
    const page = () => overlayRef.current?.closest<HTMLElement>("[data-page-key]") ?? null;
    const movedBy = (dx: number, dy: number) => {
      const wrapper = page();
      const rotation = wrapper ? pageRotation(wrapper) : 0;
      return new Map(heldRef.current.map(({ id, pageIndex, from }) => {
        const at = canonicalToDisplayFraction(from, rotation);
        const to = toCanonical({
          pageIndex,
          pxX: at.xPct + dx,
          pxY: at.yPct + dy,
          pageRect: { width: 1, height: 1 },
          rotation,
        });
        return [savedNodeId(id), { xPct: to.xPct, yPct: to.yPct }] as const;
      }));
    };
    return {
      begin() {
        const { nodes, selectedPinIds, optimisticPositions } = latest.current;
        const wrapper = page();
        heldRef.current = nodes
          .filter((node) => selectedPinIds.has(node.id))
          .map((node) => ({
            id: node.id,
            pageIndex: node.pageIndex,
            from: optimisticPositions.get(node.id) ?? { xPct: node.xPct, yPct: node.yPct },
          }));
        if (!wrapper) heldRef.current = [];
        const rotation = wrapper ? pageRotation(wrapper) : 0;
        const halfX = wrapper?.offsetWidth ? NODE_RADIUS_PX / wrapper.offsetWidth : 0;
        const halfY = wrapper?.offsetHeight ? NODE_RADIUS_PX / wrapper.offsetHeight : 0;
        return unionPickBox(heldRef.current.map(({ from }) => {
          const at = canonicalToDisplayFraction(from, rotation);
          return { left: at.xPct - halfX, right: at.xPct + halfX, top: at.yPct - halfY, bottom: at.yPct + halfY };
        }));
      },
      preview(dx, dy) {
        if (heldRef.current.length > 0) setShown(movedBy(dx, dy));
      },
      drop(dx, dy, groupId) {
        const held = heldRef.current;
        const moved = movedBy(dx, dy);
        heldRef.current = [];
        setShown(null);
        if (dx === 0 && dy === 0) return;
        for (const { id: heldAs, from, pageIndex } of held) {
          // It may have been saved, and got its own id, during the drag.
          const id = savedNodeId(heldAs);
          const to = moved.get(id)!;
          dispatch({ type: "NODE_POSITION_OPTIMISTIC", pinId: id, ...to });
          void latest.current.trackNodeStep(
            () => saveNodeMove({ walkthroughId, pinId: id, floorId, pageIndex, from, to, dispatch }),
            groupId,
          );
        }
      },
      cancel() {
        heldRef.current = [];
        setShown(null);
      },
    };
  }, [dispatch, floorId, overlayRef, walkthroughId]);

  const pageKey = `${floorId}:${pageIndex}`;
  useEffect(() => {
    if (readonly) return;
    return registerPickMover(walkthroughId, "nodes", pageKey, mover);
  }, [mover, pageKey, readonly, walkthroughId]);

  // How many are picked here, for the Delete key of the PDF's own marks.
  const pickedHere = nodes.reduce((count, node) => count + (selectedPinIds.has(node.id) ? 1 : 0), 0);
  usePublishCount(walkthroughId, "nodes", pageKey, pickedHere);

  // A Node of the pick is the one dragged: the marks come along.
  const dragRef = useRef<{ box: PickBox; marks: PickMover | null } | null>(null);
  const start = useCallback((pinId: string) => {
    if (!latest.current.selectedPinIds.has(pinId)) return false;
    const box = mover.begin();
    const marks = holdPick(walkthroughId, ["marks", "imported"], pageKey);
    if (!box || (heldRef.current.length < 2 && !marks)) {
      mover.cancel();
      return false;
    }
    dragRef.current = { box: unionPickBox([box, marks?.box])!, marks: marks?.mover ?? null };
    return true;
  }, [mover, pageKey, walkthroughId]);

  const pickDrag = useMemo<NodePickDrag>(() => ({
    start,
    move(dx, dy) {
      const drag = dragRef.current;
      if (!drag) return;
      const move = clampPickMove(drag.box, dx, dy);
      mover.preview(move.dx, move.dy);
      drag.marks?.preview(move.dx, move.dy);
    },
    end(dx, dy) {
      const drag = dragRef.current;
      dragRef.current = null;
      if (!drag) return;
      const move = clampPickMove(drag.box, dx, dy);
      const groupId = cryptoRandomUuid();
      mover.drop(move.dx, move.dy, groupId);
      drag.marks?.drop(move.dx, move.dy, groupId);
    },
    cancel() {
      dragRef.current?.marks?.cancel();
      dragRef.current = null;
      mover.cancel();
    },
  }), [mover, start]);

  return { shown, pickDrag };
}

"use client";

// Slim transform interaction hook — the move/resize/rotate/group-transform
// lanes of Survey's useSVGInteraction.js, without the 4.4k-line state machine
// (no callout/counter/line-endpoint special cases).
//
// Semantics:
// - Pointer-captured drags: window-level move/up listeners keyed by pointerId
//   so the drag survives leaving the SVG bounds.
// - Group transforms pivot on the union bbox (center for rotate, opposite
//   edge/corner anchor for resize).
// - Shift during rotate = hard angle snap (45° single, 15° group);
//   Shift during resize = aspect lock.
// - Escape cancels the in-progress transform (geometry reverts).
// - Resize respects the current rotation angle via computeResizeTransform.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  computeResizeTransform,
  constrainMoveDelta,
  normalizeAngleFromRadians,
  normalizeDegrees,
  snapAngleToIncrement,
  type BBox,
  type LiveTransform,
  type ResizeHandleId,
} from "./selection-transform-math";

export const SINGLE_ROTATION_SNAP_DEG = 45;
export const GROUP_ROTATION_SNAP_DEG = 15;
const MIN_DRAG_PX = 2;

export type TransformMode = "move" | "resize" | "rotate";

export type TransformSession = {
  mode: TransformMode;
  memberIds: string[];
  transform: LiveTransform;
  /** Absolute session angle shown in the rotation pill while rotating. */
  liveAngleDeg: number | null;
  moved: boolean;
};

export type TransformCommit = {
  mode: TransformMode;
  memberIds: string[];
  transform: LiveTransform;
  /** Final absolute session angle after a rotate commit; null otherwise. */
  finalAngleDeg: number | null;
};

type BeginOptions = {
  memberIds: string[];
  unionBBox: BBox;
  isGroup: boolean;
  /** Session-relative rotation baseline (strokes bake angle, so this is the
      accumulated rotation applied since the selection was made). */
  sessionAngleDeg: number;
};

type DragRefState = BeginOptions & {
  mode: TransformMode;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  /** page px per screen px at drag start. */
  pagePerScreen: number;
  svgRect: DOMRect;
  handleId: ResizeHandleId | null;
  startPointerAngle: number;
};

export function useSelectionTransform({
  svgRef,
  pageW,
  pageH,
  onCommit,
  onCancel,
}: {
  svgRef: React.RefObject<SVGSVGElement | null>;
  pageW: number;
  pageH: number;
  onCommit: (commit: TransformCommit) => void;
  onCancel?: () => void;
}) {
  const [session, setSession] = useState<TransformSession | null>(null);
  const dragRef = useRef<DragRefState | null>(null);
  const sessionRef = useRef<TransformSession | null>(null);
  const onCommitRef = useRef(onCommit);
  const onCancelRef = useRef(onCancel);
  const pageSizeRef = useRef({ pageW, pageH });
  // Latest-value refs let the window listeners (attached once per session)
  // read live state without re-subscribing per render.
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    onCommitRef.current = onCommit;
    onCancelRef.current = onCancel;
  }, [onCancel, onCommit]);
  useEffect(() => {
    pageSizeRef.current = { pageW, pageH };
  }, [pageH, pageW]);

  const begin = useCallback(
    (
      e: ReactPointerEvent<Element>,
      mode: TransformMode,
      options: BeginOptions,
      handleId: ResizeHandleId | null = null,
    ) => {
      const svg = svgRef.current;
      if (!svg || options.memberIds.length === 0) return;
      const svgRect = svg.getBoundingClientRect();
      if (svgRect.width <= 0 || svg.clientWidth <= 0) return;
      e.preventDefault();
      // Best-effort element capture on top of the window listeners.
      try {
        (e.target as Element & { setPointerCapture?: (id: number) => void })
          .setPointerCapture?.(e.pointerId);
      } catch {
        /* optional in test environments */
      }
      const pagePerScreen = svg.clientWidth / svgRect.width;
      const cx = options.unionBBox.left + options.unionBBox.width / 2;
      const cy = options.unionBBox.top + options.unionBBox.height / 2;
      const px = (e.clientX - svgRect.left) * pagePerScreen;
      const py = (e.clientY - svgRect.top) * pagePerScreen;
      dragRef.current = {
        ...options,
        mode,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        pagePerScreen,
        svgRect,
        handleId,
        startPointerAngle: normalizeAngleFromRadians(
          Math.atan2(py - cy, px - cx),
        ),
      };
      setSession({
        mode,
        memberIds: options.memberIds,
        transform:
          mode === "rotate"
            ? { kind: "rotate", angleDeg: 0, cx, cy }
            : { kind: "move", dx: 0, dy: 0 },
        liveAngleDeg: mode === "rotate" ? options.sessionAngleDeg : null,
        moved: false,
      });
    },
    [svgRef],
  );

  const beginMove = useCallback(
    (e: ReactPointerEvent<Element>, options: BeginOptions) =>
      begin(e, "move", options),
    [begin],
  );

  const beginResize = useCallback(
    (
      e: ReactPointerEvent<Element>,
      handleId: ResizeHandleId,
      options: BeginOptions,
    ) => begin(e, "resize", options, handleId),
    [begin],
  );

  const beginRotate = useCallback(
    (e: ReactPointerEvent<Element>, options: BeginOptions) =>
      begin(e, "rotate", options),
    [begin],
  );

  const cancel = useCallback(() => {
    if (!dragRef.current && !sessionRef.current) return;
    dragRef.current = null;
    setSession(null);
    onCancelRef.current?.();
  }, []);

  useEffect(() => {
    if (!session) return;

    function handlePointerMove(e: globalThis.PointerEvent) {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const { pageW: w, pageH: h } = pageSizeRef.current;
      const dx = (e.clientX - drag.startClientX) * drag.pagePerScreen;
      const dy = (e.clientY - drag.startClientY) * drag.pagePerScreen;
      const movedFar =
        Math.abs(e.clientX - drag.startClientX) >= MIN_DRAG_PX ||
        Math.abs(e.clientY - drag.startClientY) >= MIN_DRAG_PX;

      setSession((prev) => {
        if (!prev) return prev;
        const moved = prev.moved || movedFar;
        if (drag.mode === "move") {
          const constrained = constrainMoveDelta(drag.unionBBox, dx, dy, w, h);
          return {
            ...prev,
            moved,
            transform: { kind: "move", ...constrained },
          };
        }
        if (drag.mode === "resize" && drag.handleId) {
          return {
            ...prev,
            moved,
            transform: computeResizeTransform({
              bbox: drag.unionBBox,
              angleDeg: 0,
              handleId: drag.handleId,
              worldDx: dx,
              worldDy: dy,
              aspectLock: e.shiftKey,
            }),
          };
        }
        // rotate
        const cx = drag.unionBBox.left + drag.unionBBox.width / 2;
        const cy = drag.unionBBox.top + drag.unionBBox.height / 2;
        const px = (e.clientX - drag.svgRect.left) * drag.pagePerScreen;
        const py = (e.clientY - drag.svgRect.top) * drag.pagePerScreen;
        const pointerAngle = normalizeAngleFromRadians(
          Math.atan2(py - cy, px - cx),
        );
        let liveAngle = normalizeDegrees(
          drag.sessionAngleDeg + (pointerAngle - drag.startPointerAngle),
        );
        if (e.shiftKey) {
          liveAngle = snapAngleToIncrement(
            liveAngle,
            drag.isGroup ? GROUP_ROTATION_SNAP_DEG : SINGLE_ROTATION_SNAP_DEG,
          );
        }
        return {
          ...prev,
          moved,
          liveAngleDeg: liveAngle,
          transform: {
            kind: "rotate",
            angleDeg: liveAngle - drag.sessionAngleDeg,
            cx,
            cy,
          },
        };
      });
    }

    function handlePointerUp(e: globalThis.PointerEvent) {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const current = sessionRef.current;
      dragRef.current = null;
      setSession(null);
      if (current && current.moved) {
        onCommitRef.current({
          mode: current.mode,
          memberIds: current.memberIds,
          transform: current.transform,
          finalAngleDeg: current.liveAngleDeg,
        });
      }
    }

    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    // Capture phase so an in-progress transform swallows Escape before any
    // other viewer hotkey handler sees it.
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
    // The listeners only need to exist while a session runs; the handlers
    // read live values through refs.
  }, [session !== null, cancel]); // eslint-disable-line react-hooks/exhaustive-deps

  return { session, beginMove, beginResize, beginRotate, cancel };
}

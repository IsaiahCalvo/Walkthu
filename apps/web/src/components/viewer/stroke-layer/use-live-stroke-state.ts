"use client";

import { useCallback, useState } from "react";
import type { StrokePoint } from "./stroke-path";
import type { LiveStroke } from "./stroke-layer-model";

export function useLiveStrokeState(
  onStrokeFinalized: (stroke: LiveStroke) => void | Promise<void>,
) {
  // The active in-progress stroke. Single one at a time; pointerup commits.
  const [liveStroke, setLiveStroke] = useState<LiveStroke | null>(null);

  const handleStrokeStart = useCallback((start: LiveStroke) => {
    setLiveStroke(start);
  }, []);

  const handleStrokePoint = useCallback(
    (point: StrokePoint, pointerId: number) => {
      setLiveStroke((prev) => {
        if (!prev || prev.pointerId !== pointerId) return prev;
        // Shape drags track only [origin, cursor]: replace the moving endpoint
        // instead of accumulating a freehand centerline.
        if (prev.shape) {
          return { ...prev, points: [prev.points[0]!, point] };
        }
        return { ...prev, points: [...prev.points, point] };
      });
    },
    [],
  );

  const handleStrokeEnd = useCallback(
    (
      pointerId: number,
      // Shapes resolve their raw [origin, cursor] drag into the final anchor
      // frame here (needs page dims + Shift, both known at the overlay). May
      // return null to discard an accidental click-sized drag.
      resolveShape?: (stroke: LiveStroke) => LiveStroke | null,
    ) => {
      setLiveStroke((prev) => {
        if (!prev || prev.pointerId !== pointerId) return prev;
        if (prev.shape) {
          const resolved = resolveShape ? resolveShape(prev) : prev;
          if (resolved && resolved.points.length > 0) {
            void onStrokeFinalized(resolved);
          }
          return null;
        }
        if (prev.points.length > 0) {
          void onStrokeFinalized(prev);
        }
        return null;
      });
    },
    [onStrokeFinalized],
  );

  return {
    liveStroke,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokeEnd,
  };
}

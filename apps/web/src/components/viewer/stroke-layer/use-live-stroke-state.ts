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
      setLiveStroke((prev) =>
        prev && prev.pointerId === pointerId
          ? { ...prev, points: [...prev.points, point] }
          : prev,
      );
    },
    [],
  );

  const handleStrokeEnd = useCallback(
    (pointerId: number) => {
      setLiveStroke((prev) => {
        if (!prev || prev.pointerId !== pointerId) return prev;
        if (prev.points.length > 0) {
          void onStrokeFinalized(prev);
        }
        return null;
      });
    },
    [onStrokeFinalized],
  );

  const handleStrokeCancel = useCallback((pointerId: number) => {
    setLiveStroke((previous) =>
      previous?.pointerId === pointerId ? null : previous,
    );
  }, []);

  return {
    liveStroke,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokeEnd,
    handleStrokeCancel,
  };
}

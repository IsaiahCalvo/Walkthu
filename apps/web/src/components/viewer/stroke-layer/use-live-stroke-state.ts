"use client";

import { useCallback, useRef, useState } from "react";
import type { StrokePoint } from "./stroke-path";
import type { LiveStroke } from "./stroke-layer-model";

export function useLiveStrokeState(
  onStrokeFinalized: (stroke: LiveStroke) => void | Promise<void>,
) {
  // The active in-progress stroke. Single one at a time; pointerup commits.
  const [liveStroke, setLiveStroke] = useState<LiveStroke | null>(null);
  const liveStrokeRef = useRef<LiveStroke | null>(null);

  const handleStrokeStart = useCallback((start: LiveStroke) => {
    liveStrokeRef.current = start;
    setLiveStroke(start);
  }, []);

  const handleStrokePoint = useCallback(
    (point: StrokePoint, pointerId: number) => {
      const previous = liveStrokeRef.current;
      if (!previous || previous.pointerId !== pointerId) return;
      const next = {
        ...previous,
        points: previous.shapeTool
          ? [previous.points[0]!, point]
          : [...previous.points, point],
      };
      liveStrokeRef.current = next;
      setLiveStroke(next);
    },
    [],
  );

  const handleStrokeEnd = useCallback(
    (
      pointerId: number,
      finalize?: (stroke: LiveStroke) => LiveStroke | null,
    ) => {
      const previous = liveStrokeRef.current;
      if (!previous || previous.pointerId !== pointerId) return;
      liveStrokeRef.current = null;
      setLiveStroke(null);
      const finished = finalize ? finalize(previous) : previous;
      if (finished && finished.points.length > 0) {
        void onStrokeFinalized(finished);
      }
    },
    [onStrokeFinalized],
  );

  const handleStrokeCancel = useCallback((pointerId: number) => {
    if (liveStrokeRef.current?.pointerId !== pointerId) return;
    liveStrokeRef.current = null;
    setLiveStroke(null);
  }, []);

  return {
    liveStroke,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokeEnd,
    handleStrokeCancel,
  };
}

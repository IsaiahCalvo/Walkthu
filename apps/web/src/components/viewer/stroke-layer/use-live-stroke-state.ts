"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { StrokePoint } from "./stroke-path";
import type { LiveStroke } from "./stroke-layer-model";

export function useLiveStrokeState(
  onStrokeFinalized: (stroke: LiveStroke) => void | Promise<void>,
) {
  // The active in-progress stroke. Single one at a time; pointerup commits.
  const [liveStroke, setLiveStroke] = useState<LiveStroke | null>(null);
  const liveStrokeRef = useRef<LiveStroke | null>(null);
  const frameRef = useRef<number | null>(null);
  const cancelFrame = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }, []);
  useEffect(() => cancelFrame, [cancelFrame]);

  const handleStrokeStart = useCallback((start: LiveStroke) => {
    liveStrokeRef.current = { ...start, points: [...start.points] };
    setLiveStroke(start);
  }, []);

  const handleStrokePoint = useCallback(
    (point: StrokePoint, pointerId: number) => {
      const previous = liveStrokeRef.current;
      if (!previous || previous.pointerId !== pointerId) return;
      const last = previous.points[previous.points.length - 1];
      if (last?.xPct === point.xPct && last?.yPct === point.yPct) return;
      if (previous.shapeTool) previous.points = [previous.points[0]!, point];
      else previous.points.push(point);
      if (frameRef.current === null) {
        frameRef.current = requestAnimationFrame(() => {
          frameRef.current = null;
          const current = liveStrokeRef.current;
          setLiveStroke(current ? { ...current, points: [...current.points] } : null);
        });
      }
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
      cancelFrame();
      liveStrokeRef.current = null;
      setLiveStroke(null);
      const finished = finalize ? finalize(previous) : previous;
      if (finished && finished.points.length > 0) {
        void onStrokeFinalized(finished);
      }
    },
    [onStrokeFinalized, cancelFrame],
  );

  const handleStrokeCancel = useCallback((pointerId: number) => {
    if (liveStrokeRef.current?.pointerId !== pointerId) return;
    cancelFrame();
    liveStrokeRef.current = null;
    setLiveStroke(null);
  }, [cancelFrame]);

  return {
    liveStroke,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokeEnd,
    handleStrokeCancel,
  };
}

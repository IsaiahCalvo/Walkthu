"use client";

import { useCallback, useRef, useState } from "react";
import type { LivePenSample } from "@/lib/markup-geometry/pen-types";
import type { StrokePoint } from "./stroke-path";
import type { LiveStroke } from "./stroke-layer-model";

export function useLiveStrokeState(
  onStrokeFinalized: (stroke: LiveStroke) => unknown,
) {
  // The active in-progress stroke. Single one at a time; pointerup commits.
  const [liveStroke, setLiveStroke] = useState<LiveStroke | null>(null);
  const liveStrokeRef = useRef<LiveStroke | null>(null);

  const handleStrokeStart = useCallback((start: LiveStroke) => {
    liveStrokeRef.current = start;
    setLiveStroke(start);
  }, []);

  const handleStrokePoint = useCallback(
    (point: StrokePoint, pointerId: number, sample?: LivePenSample) => {
      const previous = liveStrokeRef.current;
      if (!previous || previous.pointerId !== pointerId) return;
      const next: LiveStroke = {
        ...previous,
        points: previous.shapeTool
          ? [previous.points[0]!, point]
          : [...previous.points, point],
        ...(previous.penSamples && !previous.shapeTool
          ? { penSamples: [...previous.penSamples, sample ?? {}] }
          : {}),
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
    liveStrokeRef,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokeEnd,
    handleStrokeCancel,
  };
}

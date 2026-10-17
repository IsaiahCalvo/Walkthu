"use client";

import { useCallback, useEffect, useMemo, useRef, type MutableRefObject, type RefObject } from "react";
import { createOffsetSpring, inverseRubberBand, prefersReducedMotion, resolveEdgeRelease, resolveElasticPanStep } from "./elasticEdges";
import { clampTransform, type ViewerTransform } from "./viewer-transform";
import { setViewerEdgeOffset } from "./viewer-edge-offset";

// Survey's beginElasticPan/applyElasticPan/releaseElasticPan adapted from native
// scroll offsets to the host's transform coordinates. Physics stays in Survey.
export function useViewerPanSpring({ viewportRef, transformRef, layerNaturalRef, applyLiveTransform }: {
  viewportRef: RefObject<HTMLDivElement | null>;
  transformRef: MutableRefObject<ViewerTransform>;
  layerNaturalRef: MutableRefObject<{ w: number; h: number }>;
  applyLiveTransform: (transform: ViewerTransform) => void;
}) {
  const spring = useMemo(() => createOffsetSpring(), []);
  const frame = useRef(0);
  const held = useRef(false);
  const excess = useRef({ x: 0, y: 0 });
  const paint = useCallback((x: number, y: number) => setViewerEdgeOffset(viewportRef.current?.querySelector<HTMLElement>("[data-viewer-zoom-layer]") ?? null, "pan", x, y), [viewportRef]);
  const schedule = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const tick = (now: number) => {
      frame.current = 0;
      const shown = spring.frame(now);
      paint(shown.x, shown.y);
      if (shown.active && !spring.held()) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [paint, spring]);
  const start = useCallback(() => {
    held.current = !prefersReducedMotion();
    cancelAnimationFrame(frame.current);
    const shown = spring.frame(performance.now());
    spring.set(shown.x, shown.y);
    const viewport = viewportRef.current;
    excess.current = { x: inverseRubberBand(-shown.x, viewport?.clientWidth ?? 1), y: inverseRubberBand(-shown.y, viewport?.clientHeight ?? 1) };
  }, [spring, viewportRef]);
  const pan = useCallback((dx: number, dy: number) => {
    if (!held.current) return false;
    const viewport = viewportRef.current;
    if (!viewport) return false;
    const current = transformRef.current;
    const width = viewport.clientWidth, height = viewport.clientHeight;
    const natural = layerNaturalRef.current;
    const bounds = clampTransform(current, width, height, natural.w, natural.h);
    const maxX = Math.max(0, natural.w * current.scale - width), maxY = Math.max(0, natural.h * current.scale - height);
    const x = resolveElasticPanStep({ scroll: maxX ? -bounds.tx : 0, max: maxX, excess: excess.current.x, delta: dx, dimension: width });
    const y = resolveElasticPanStep({ scroll: maxY ? -bounds.ty : 0, max: maxY, excess: excess.current.y, delta: dy, dimension: height });
    excess.current = { x: x.excess, y: y.excess };
    applyLiveTransform({ ...current, tx: maxX ? -x.scroll : bounds.tx, ty: maxY ? -y.scroll : bounds.ty });
    spring.set(x.shown, y.shown);
    paint(x.shown, y.shown);
    return true;
  }, [applyLiveTransform, layerNaturalRef, paint, spring, transformRef, viewportRef]);
  const release = useCallback((vx: number, vy: number) => {
    held.current = false;
    const viewport = viewportRef.current;
    if (!viewport) return { vx, vy };
    const shown = spring.frame(performance.now());
    const current = transformRef.current;
    const maxX = Math.max(0, layerNaturalRef.current.w * current.scale - viewport.clientWidth);
    const maxY = Math.max(0, layerNaturalRef.current.h * current.scale - viewport.clientHeight);
    const x = resolveEdgeRelease({ shown: shown.x, excess: excess.current.x, velocity: vx, dimension: viewport.clientWidth, room: shown.x > 0 ? maxX + current.tx > 1 : -current.tx > 1 });
    const y = resolveEdgeRelease({ shown: shown.y, excess: excess.current.y, velocity: vy, dimension: viewport.clientHeight, room: shown.y > 0 ? maxY + current.ty > 1 : -current.ty > 1 });
    spring.release(performance.now() - 1000 / 60, { vx: x.spring, vy: y.spring });
    excess.current = { x: 0, y: 0 };
    if (spring.active()) schedule();
    return { vx: x.glide, vy: y.glide };
  }, [layerNaturalRef, schedule, spring, transformRef, viewportRef]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); paint(0, 0); }, [paint]);
  return useMemo(() => ({ start, pan, release }), [start, pan, release]);
}

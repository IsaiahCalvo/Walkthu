import type { Viewport } from "@blocksuite/std/gfx";
import { clampNotesViewport, NOTES_ZOOM_MAX, NOTES_ZOOM_MIN, type NotesCanvasOrigin } from "./canvas-session";

/** Public Viewport methods cover native wheel, pan, focus, resize and animations. */
export function installNotesViewportBoundary(viewport: Viewport, getOrigin: () => NotesCanvasOrigin): () => void {
  const originals = {
    setCenter: viewport.setCenter,
    setViewport: viewport.setViewport,
    setZoom: viewport.setZoom,
    smoothTranslate: viewport.smoothTranslate,
    smoothZoom: viewport.smoothZoom,
  };
  const previousMin = viewport.ZOOM_MIN, previousMax = viewport.ZOOM_MAX;
  viewport.ZOOM_MIN = NOTES_ZOOM_MIN;
  viewport.ZOOM_MAX = NOTES_ZOOM_MAX;
  const bounded = (zoom: number, center: [number, number]) => clampNotesViewport({ zoom, center }, viewport.width, viewport.height, getOrigin());
  let animationFrame: number | undefined, advancingAnimation = false;
  const cancelAnimation = () => {
    if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
    animationFrame = undefined;
  };
  const animate = (numSteps: number, step: (remaining: number) => void) => {
    cancelAnimation();
    let remaining = Number.isFinite(numSteps) ? Math.max(1, Math.min(60, Math.round(numSteps))) : 10;
    const advance = () => {
      animationFrame = undefined;
      advancingAnimation = true;
      try { step(remaining); } finally { advancingAnimation = false; }
      if (--remaining > 0) animationFrame = requestAnimationFrame(advance);
    };
    animationFrame = requestAnimationFrame(advance);
  };

  viewport.setCenter = function(x, y, forceUpdate = true) {
    if (!advancingAnimation) cancelAnimation();
    const { center } = bounded(this.zoom, [x, y]);
    originals.setCenter.call(this, center[0], center[1], forceUpdate);
  };
  viewport.setViewport = function(this: Viewport, zoom, center = [this.centerX, this.centerY], smooth = false, forceUpdate = true) {
    if (!advancingAnimation) cancelAnimation();
    const next = bounded(zoom, center);
    originals.setViewport.call(this, next.zoom, next.center, smooth, forceUpdate);
  };
  viewport.setZoom = function(zoom, focusPoint, wheel = false, forceUpdate = true) {
    if (!advancingAnimation) cancelAnimation();
    const next = bounded(zoom, [this.centerX, this.centerY]);
    // Native setZoom reaches our setCenter after applying its cursor anchor.
    // Preserve that anchor, then clamp its final camera before it emits a view.
    originals.setZoom.call(this, next.zoom, focusPoint, wheel, forceUpdate);
  };
  viewport.smoothTranslate = function(x, y, numSteps = 10) {
    // Recompute against the live size, and cap the frame count. The release's
    // convergence loop never ends if a resize makes its old target unreachable.
    animate(numSteps, remaining => {
      const { center } = bounded(this.zoom, [x, y]);
      this.setCenter(this.centerX + (center[0] - this.centerX) / remaining, this.centerY + (center[1] - this.centerY) / remaining);
    });
  };
  viewport.smoothZoom = function(zoom, focusPoint, numSteps = 10) {
    animate(numSteps, remaining => {
      const target = bounded(zoom, [this.centerX, this.centerY]).zoom;
      this.setZoom(this.zoom + (target - this.zoom) / remaining, focusPoint);
    });
  };

  return () => {
    cancelAnimation();
    Object.assign(viewport, originals);
    viewport.ZOOM_MIN = previousMin;
    viewport.ZOOM_MAX = previousMax;
  };
}

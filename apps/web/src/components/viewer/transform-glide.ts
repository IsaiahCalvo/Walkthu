// The view glides to a zoom step, a fit or a page, as Survey's does on a
// phone (src/utils/zoomGlide.js 220ms, src/utils/pageScrollGlide.js 250ms,
// both ease out). Walkthru has no native scroll: the view is one transform,
// so the glide writes that transform once per frame through the same live
// path a pinch uses, and the last frame lands it in React state.
//
// Rules carried over from Survey:
// - A zoom glides in log scale; a second press during it carries on from
//   what is shown, at the speed it is moving (zoom-glide.ts).
// - A page glide is 250ms whatever the distance; a jump further than two
//   screens lands one screen short first and glides only that last screen.
// - It stops the moment someone else moves the view (a pinch, a pan, a
//   wheel): the view stays where the glide had got to. A flick still
//   gliding stops for it (canvas-touch-navigation.ts).
// - Reduce motion: no glide, it lands at once (the caller checks).

import type { ViewerTransform } from "./viewer-transform";
import { ZOOM_GLIDE_MS, createZoomGlide, easeOutCubic, retargetZoomGlide, stepZoomGlide, type ZoomGlide } from "./zoom-glide";

export { ZOOM_GLIDE_MS };
export const PAGE_GLIDE_MS = 250;
export const LONG_JUMP_SCREENS = 2;

export function prefersReducedMotion(): boolean {
  try {
    return Boolean(typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}

/**
 * Where a page glide starts. At one zoom, a target further than two screens
 * away is reached by a jump to one screen short of it, then a glide of that
 * last screen: gliding the whole way would draw every page in between for a
 * frame each; jumping all the way would lose the sense of direction.
 */
export function pageGlideStart(from: ViewerTransform, to: ViewerTransform, screen: number): ViewerTransform {
  if (from.scale !== to.scale || !(screen > 0)) return from;
  const dy = to.ty - from.ty;
  if (Math.abs(dy) <= LONG_JUMP_SCREENS * screen) return from;
  return { tx: to.tx, ty: to.ty - Math.sign(dy) * screen, scale: to.scale };
}

type GlideState = {
  from: ViewerTransform;
  to: ViewerTransform;
  zoom: ZoomGlide | null;
  t0: number;
  durationMs: number;
  /** What the glide wrote last; anything else on screen means someone moved it. */
  last: ViewerTransform;
};

export type TransformGliderDeps = {
  read: () => ViewerTransform;
  /** `final` is the last frame, which lands the view in React state. */
  write: (next: ViewerTransform, final: boolean) => void;
  now?: () => number;
  requestFrame?: (callback: (now: number) => void) => number;
  cancelFrame?: (id: number) => void;
};

export type TransformGlider = {
  glideTo: (to: ViewerTransform, options?: { durationMs?: number; start?: ViewerTransform }) => void;
  cancel: () => void;
  /** Where a running glide is headed, so a second press steps from there. */
  target: () => ViewerTransform | null;
};

const lerp = (a: number, b: number, q: number) => a + (b - a) * q;

/** One frame: where the view is `now` on its way. */
export function glideFrame(state: Pick<GlideState, "from" | "to" | "zoom" | "t0" | "durationMs">, now: number): { next: ViewerTransform; zoom: ZoomGlide | null; done: boolean } {
  const { from, to } = state;
  if (state.zoom) {
    const zoom = stepZoomGlide(state.zoom, now);
    const span = to.scale - from.scale;
    // tx and ty are linear in the scale for a zoom about a fixed point, so
    // moving them by the scale's share keeps that point still all the way.
    const q = span === 0 ? 1 : (zoom.shown - from.scale) / span;
    const next = zoom.done ? to : { tx: lerp(from.tx, to.tx, q), ty: lerp(from.ty, to.ty, q), scale: zoom.shown };
    return { next, zoom, done: zoom.done };
  }
  const u = Math.min(1, Math.max(0, (now - state.t0) / Math.max(1, state.durationMs)));
  const q = easeOutCubic(u);
  const done = u >= 1;
  const next = done ? to : { tx: lerp(from.tx, to.tx, q), ty: lerp(from.ty, to.ty, q), scale: lerp(from.scale, to.scale, q) };
  return { next, zoom: null, done };
}

export function createTransformGlider(deps: TransformGliderDeps): TransformGlider {
  const now = deps.now ?? (() => performance.now());
  const requestFrame = deps.requestFrame ?? ((callback) => window.requestAnimationFrame(callback));
  const cancelFrame = deps.cancelFrame ?? ((id) => window.cancelAnimationFrame(id));
  let state: GlideState | null = null;
  let frameId: number | null = null;

  const schedule = () => {
    if (frameId !== null) return;
    frameId = requestFrame((time) => {
      frameId = null;
      step(time);
    });
  };

  const step = (time: number) => {
    const current = state;
    if (!current) return;
    if (deps.read() !== current.last) {
      // Someone else moved the view: it stays where they put it.
      state = null;
      return;
    }
    const { next, zoom, done } = glideFrame(current, time);
    current.zoom = zoom;
    current.last = next;
    if (done) state = null;
    deps.write(next, done);
    if (!done) schedule();
  };

  return {
    glideTo(to, options = {}) {
      const durationMs = options.durationMs ?? ZOOM_GLIDE_MS;
      const time = now();
      const shown = deps.read();
      const running = state && state.last === shown ? state : null;
      let from = shown;
      if (!running) {
        // Write the view once before the first frame, as a fresh object even
        // when it does not move: a flick still gliding sees a view it did not
        // write and stops, rather than taking this glide's frames over.
        from = options.start && options.start !== shown ? options.start : { ...shown };
        deps.write(from, false);
      }
      let zoom: ZoomGlide | null = null;
      if (to.scale !== from.scale) {
        zoom = running?.zoom
          ? retargetZoomGlide(running.zoom, { to: to.scale, now: time, durationMs })
          : createZoomGlide({ from: from.scale, to: to.scale, now: time, durationMs });
      }
      state = { from, to, zoom, t0: time, durationMs, last: from };
      schedule();
    },
    cancel() {
      state = null;
      if (frameId !== null) {
        cancelFrame(frameId);
        frameId = null;
      }
    },
    target: () => state?.to ?? null,
  };
}

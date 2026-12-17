import {
  createZoomNotchBounce,
  rubberScale,
  stepRubberScale,
  zoomLimitSpring,
} from "@/vendor/survey-viewer/src/utils/elasticEdges";
import { getWheelZoomScale, normalizeWheelDelta } from "@/vendor/survey-viewer/src/utils/pdfZoomMath";
import { createZoomGlide, retargetZoomGlide, stepZoomGlide, type ZoomGlide } from "@/vendor/survey-viewer/src/utils/zoomGlide";
import type { ViewerTransform } from "./viewer-transform";
import type { ZoomLimits } from "./viewer-zoom-limits";

/**
 * Ctrl/Cmd + wheel zoom, Survey's own (KAL-953): the wheel listener in
 * Survey's src/components/PdfjsViewerContainer.jsx:4236-4366, on Walkthru's
 * transform instead of Survey's scroll + layout.
 *
 *  - A trackpad pinch (a pixel delta under 50) zooms by exp(-deltaY * 0.0125)
 *    per event; past the zoom limits it gives with the phone's resistance
 *    (stepRubberScale / rubberScale) and springs home 110 ms after the last
 *    tick (65 ms when past a limit), or at once on Safari's gestureend.
 *  - A mouse-wheel notch zooms by exp(100 * 0.00145) = x1.156 per 100 px, as
 *    a chase glide (zoomGlide.js, 50 ms time constant) under the cursor; a
 *    notch past a limit gives Survey's small notch bounce and stops hard.
 *  - Reduced motion: every step lands at once and the limits are hard.
 */

/** Survey's SETTLE_MS: the pinch lets go this long after its last tick. */
export const WHEEL_ZOOM_SETTLE_MS = 110;
/** Survey's ZOOM_OVERSHOOT_SETTLE_MS: sooner when it is past a limit. */
export const WHEEL_ZOOM_OVERSHOOT_SETTLE_MS = 65;
/** Survey's maximumDelta for the live viewer: ten notches in one event. */
const WHEEL_MAXIMUM_DELTA = 1000;

type Cursor = { x: number; y: number };

export type WheelZoomController = {
  /** One ctrl/cmd wheel event at `cursor` (viewer px). */
  wheel: (event: { deltaY: number; deltaMode: number; viewportHeight: number }, cursor: Cursor) => void;
  /** Safari's trackpad pinch (gesturechange): zoom by `factor` at `cursor`. */
  pinchBy: (factor: number, cursor: Cursor) => void;
  /** The trackpad lifted (Safari's gestureend): let go at once. */
  release: () => void;
  cancel: () => void;
  active: () => boolean;
};

export function createWheelZoomController({
  read,
  write,
  clamp,
  limits,
  elasticAllowed,
  reducedMotion,
  requestFrame = (fn) => requestAnimationFrame(fn),
  cancelFrame = (handle) => cancelAnimationFrame(handle),
  now = () => performance.now(),
  setTimer = (fn, ms) => window.setTimeout(fn, ms),
  clearTimer = (handle) => window.clearTimeout(handle),
}: {
  read: () => ViewerTransform;
  write: (next: ViewerTransform) => void;
  clamp: (next: ViewerTransform) => ViewerTransform;
  limits: () => ZoomLimits;
  /** Trackpad overshoot is a desk thing (Survey: `!isMobileSurface`). */
  elasticAllowed: () => boolean;
  reducedMotion: () => boolean;
  requestFrame?: (fn: (time: number) => void) => number;
  cancelFrame?: (handle: number) => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (handle: number) => void;
}): WheelZoomController {
  let gesture: { elastic: boolean; rawScale: number; limits: ZoomLimits } | null = null;
  let cursor: Cursor = { x: 0, y: 0 };
  let glide: ZoomGlide | null = null;
  const bounce = createZoomNotchBounce();
  let bounceZ = 1;
  let pendingShown: number | null = null;
  let ease: { t0: number; z0: number; S: number } | null = null;
  let frame: number | null = null;
  let settle: number | null = null;
  let lastWritten: ViewerTransform | null = null;

  /** Show `scale` with the content under the cursor staying under it. */
  const showScale = (scale: number) => {
    const prev = read();
    const next = clamp({
      scale,
      tx: cursor.x - ((cursor.x - prev.tx) * scale) / prev.scale,
      ty: cursor.y - ((cursor.y - prev.ty) * scale) / prev.scale,
    });
    write(next);
    lastWritten = read();
  };
  const schedule = () => {
    if (frame === null) frame = requestFrame(tick);
  };
  const stopFrames = () => {
    if (frame !== null) cancelFrame(frame);
    frame = null;
  };
  const clearSettle = () => {
    if (settle !== null) clearTimer(settle);
    settle = null;
  };
  const cancel = () => {
    stopFrames();
    clearSettle();
    gesture = null;
    glide = null;
    bounce.reset();
    bounceZ = 1;
    pendingShown = null;
    ease = null;
    lastWritten = null;
  };
  /** The pinch let go: past a limit it springs home about the cursor. */
  const commit = () => {
    clearSettle();
    const g = gesture;
    gesture = null;
    if (!g?.elastic) return;
    const shown = read().scale;
    const S = Math.min(g.limits.max, Math.max(g.limits.min, shown));
    if (Math.abs(S - shown) <= 1e-9 * shown) return;
    if (reducedMotion()) {
      showScale(S);
      return;
    }
    ease = { t0: now(), z0: shown / S, S };
    schedule();
  };
  function tick(time: number) {
    frame = null;
    // Something else placed the view between our frames (a zoom button, a
    // fit, a page jump, a touch): it owns the view now.
    if (lastWritten && read() !== lastWritten && pendingShown === null) {
      cancel();
      return;
    }
    if (ease) {
      // Survey's zoom-limit spring (decay 14/s): full speed at once, about
      // 95% home by 215 ms, never past the limit.
      const r = zoomLimitSpring(ease.z0, 0, 0, (time - ease.t0) / 1000);
      showScale(r.done ? ease.S : ease.S * r.z);
      if (r.done) {
        ease = null;
        lastWritten = null;
      } else {
        schedule();
      }
      return;
    }
    let base: number | null = null;
    if (pendingShown !== null) {
      base = pendingShown;
      pendingShown = null;
    }
    if (glide) {
      glide = stepZoomGlide(glide, time);
      base = glide.shown;
    }
    const bz = bounce.active() ? bounce.frame(time).z : 1;
    if (base === null && bz !== bounceZ) base = read().scale / bounceZ;
    if (base !== null) showScale(base * bz);
    bounceZ = bz;
    if ((glide && !glide.done) || bounce.active()) {
      schedule();
      return;
    }
    if (glide?.done) {
      glide = null;
      gesture = null;
      lastWritten = null;
    }
  }
  const begin = (regime: "trackpad" | "notch") => {
    if (gesture) return gesture;
    // A new gesture takes over from what is shown: an ease home still
    // running stops where it is.
    ease = null;
    gesture = {
      elastic: regime === "trackpad" && elasticAllowed() && !reducedMotion(),
      rawScale: read().scale,
      limits: limits(),
    };
    return gesture;
  };
  const trackpadTo = (g: NonNullable<typeof gesture>, nextRaw: number) => {
    // A trackpad tick during a glide or a notch bounce carries on 1:1 from
    // what is shown.
    if (bounce.active()) { bounce.reset(); bounceZ = 1; }
    glide = null;
    let shown: number;
    if (g.elastic) {
      const stepped = stepRubberScale(g.rawScale, nextRaw / Math.max(1e-6, g.rawScale), g.limits.min, g.limits.max);
      g.rawScale = stepped.rawScale;
      shown = rubberScale(stepped.rawScale, g.limits.min, g.limits.max);
    } else {
      shown = Math.min(g.limits.max, Math.max(g.limits.min, nextRaw));
      g.rawScale = shown;
    }
    pendingShown = shown;
    lastWritten = read();
    schedule();
    clearSettle();
    const overshooting = g.elastic &&
      (shown > g.limits.max * (1 + 1e-4) || shown < g.limits.min * (1 - 1e-4));
    settle = setTimer(commit, overshooting ? WHEEL_ZOOM_OVERSHOOT_SETTLE_MS : WHEEL_ZOOM_SETTLE_MS);
  };

  return {
    wheel(event, at) {
      cursor = at;
      const normalized = normalizeWheelDelta(event.deltaY, event.deltaMode, event.viewportHeight);
      const regime = event.deltaMode === 0 && Math.abs(normalized) < 50 ? "trackpad" : "notch";
      const g = begin(regime);
      if (regime === "notch" && !g.elastic && !reducedMotion()) {
        // A mouse-wheel notch: moves the glide's target; what is shown
        // chases it under the cursor. Past a limit: a notch bounce.
        const t = now();
        const shownBase = read().scale / bounceZ;
        const from = glide ? glide.target : shownBase;
        const unclamped = getWheelZoomScale(from, {
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          viewportHeight: event.viewportHeight,
          maximumDelta: WHEEL_MAXIMUM_DELTA,
          minimumScale: 1e-6,
          maximumScale: Number.POSITIVE_INFINITY,
        });
        const target = Math.min(g.limits.max, Math.max(g.limits.min, unclamped));
        const overMax = unclamped > g.limits.max * (1 + 1e-4);
        const underMin = unclamped < g.limits.min * (1 - 1e-4);
        if (overMax || underMin) {
          const excessLog = Math.abs(Math.log(unclamped / Math.max(1e-6, target)));
          bounce.kick({
            direction: overMax ? 1 : -1,
            intensity: Math.max(0.45, Math.min(1.4, excessLog / 0.14)),
            now: t,
          });
        } else if (bounce.active()) {
          bounce.reset();
        }
        glide = glide
          ? retargetZoomGlide(glide, { to: target, now: t, mode: "chase" })
          : createZoomGlide({ from: shownBase, to: target, now: t, mode: "chase" });
        lastWritten = read();
        schedule();
        return;
      }
      const next = getWheelZoomScale(g.elastic ? g.rawScale : read().scale, {
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        viewportHeight: event.viewportHeight,
        maximumDelta: WHEEL_MAXIMUM_DELTA,
        minimumScale: g.elastic ? 1e-6 : g.limits.min,
        maximumScale: g.elastic ? Number.POSITIVE_INFINITY : g.limits.max,
        regime,
      });
      trackpadTo(g, next);
    },
    pinchBy(factor, at) {
      if (!(factor > 0) || !Number.isFinite(factor)) return;
      cursor = at;
      const g = begin("trackpad");
      trackpadTo(g, (g.elastic ? g.rawScale : read().scale) * factor);
    },
    release() {
      if (!gesture?.elastic) return;
      commit();
    },
    cancel,
    active: () => Boolean(gesture || glide || ease || bounce.active() || frame !== null),
  };
}

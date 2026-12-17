export type CanvasTouchTransform = { tx: number; ty: number; scale: number };

type Options = {
  getTransform: () => CanvasTouchTransform;
  applyTransform: (transform: CanvasTouchTransform) => void;
  minScale: number;
  maxScale: number;
  canNavigate?: () => boolean;
  canPan?: () => boolean;
  rejectTouch?: (contact: { width?: number; height?: number }) => boolean;
  onPenStart?: (event: PointerEvent) => void;
  onPinchStart?: () => void;
  /**
   * A one-finger pan carries on after the finger lifts and slows to a stop,
   * as a phone's own scroll does (Survey's phone viewer is a native scroll
   * view). Asked at each lift; false or absent keeps the old dead stop.
   */
  momentum?: () => boolean;
  /**
   * A one-finger touch that starts here never throws a flick, even though it
   * may still pan: a selection handle, a vertex or a picked mark's body, whose
   * drag belongs to the mark. A touch whose pointerdown someone claimed
   * (preventDefault, as a mark's move does) throws none either.
   */
  noFlick?: (target: EventTarget | null) => boolean;
};

/** How fast a flick slows: iOS's normal scroll deceleration, per millisecond. */
export const PAN_MOMENTUM_DECAY_PER_MS = 0.998;
/** A flick slower than this at lift (px per ms) just stops. */
export const PAN_MOMENTUM_MIN_START = 0.25;
/** The glide stops once it is slower than this (px per ms). */
export const PAN_MOMENTUM_MIN_SPEED = 0.02;
/** Only the last stretch of a drag sets the flick's speed. */
export const PAN_MOMENTUM_WINDOW_MS = 100;

type PanSample = { t: number; x: number; y: number };

/** The speed of a drag's last stretch, in px per ms; none if it had stopped. */
export function flickVelocity(samples: readonly PanSample[], liftAt: number): { vx: number; vy: number } | null {
  if (samples.length < 2) return null;
  const last = samples[samples.length - 1];
  // A finger that held still before it lifted throws nothing.
  if (liftAt - last.t > 50) return null;
  const first = samples.find((sample) => last.t - sample.t <= PAN_MOMENTUM_WINDOW_MS) ?? samples[0];
  const dt = last.t - first.t;
  if (dt <= 0) return null;
  const vx = (last.x - first.x) / dt;
  const vy = (last.y - first.y) / dt;
  return Math.hypot(vx, vy) >= PAN_MOMENTUM_MIN_START ? { vx, vy } : null;
}

/** One frame of a flick's glide: the distance it moves and its new speed. */
export function momentumStep(v: { vx: number; vy: number }, dt: number) {
  const decay = PAN_MOMENTUM_DECAY_PER_MS ** dt;
  // The exact distance under exponential decay over dt.
  const k = Math.log(PAN_MOMENTUM_DECAY_PER_MS);
  const travel = (decay - 1) / k;
  return { dx: v.vx * travel, dy: v.vy * travel, vx: v.vx * decay, vy: v.vy * decay };
}

/** Own each touch from its starting canvas, including moves outside its bounds. */
export function installCanvasTouchNavigation(host: HTMLElement, options: Options): () => void {
  const root = host.ownerDocument;
  const page = root.defaultView;
  if (!page) return () => {};
  const owned = new Set<number>();
  const pointers = new Map<number, PointerEvent>();
  let pinching = false;
  let heldAfterPinch = false;
  let start: { ids: number[]; x: number; y: number; distance: number; transform: CanvasTouchTransform } | null = null;
  let pending: CanvasTouchTransform | null = null;
  let frame: number | null = null;
  let samples: PanSample[] = [];
  /** This gesture began on a mark's own drag: no flick when it lifts. */
  let flickBlocked = false;
  let glideFrame: number | null = null;
  const stopGlide = () => {
    if (glideFrame !== null) page.cancelAnimationFrame(glideFrame);
    glideFrame = null;
  };
  const reducedMotion = () => {
    try {
      return Boolean(page.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    } catch {
      return false;
    }
  };
  const startGlide = (velocity: { vx: number; vy: number }) => {
    let v = velocity;
    let last: number | null = null;
    // The view the glide last read or wrote. Anything else there means
    // someone else placed the view (a zoom button, a fit, a page jump): the
    // flick stops at once and leaves it to them.
    let seen = options.getTransform();
    const tick = (now: number) => {
      glideFrame = null;
      if (!enabled() || owned.size) return;
      const before = options.getTransform();
      if (before !== seen) return;
      const dt = last === null ? 16 : Math.min(64, Math.max(1, now - last));
      last = now;
      const step = momentumStep(v, dt);
      options.applyTransform({ ...before, tx: before.tx + step.dx, ty: before.ty + step.dy });
      const after = options.getTransform();
      seen = after;
      // An edge the view cannot pass stops that axis.
      v = {
        vx: Math.abs(after.tx - before.tx) < Math.abs(step.dx) * 0.5 ? 0 : step.vx,
        vy: Math.abs(after.ty - before.ty) < Math.abs(step.dy) * 0.5 ? 0 : step.vy,
      };
      if (Math.hypot(v.vx, v.vy) < PAN_MOMENTUM_MIN_SPEED) return;
      glideFrame = page.requestAnimationFrame(tick);
    };
    glideFrame = page.requestAnimationFrame(tick);
  };
  const enabled = () => options.canNavigate?.() !== false;
  const flush = () => {
    if (frame !== null) page.cancelAnimationFrame(frame);
    frame = null;
    if (pending && enabled()) options.applyTransform(pending);
    pending = null;
  };
  const reset = () => {
    if (frame !== null) page.cancelAnimationFrame(frame);
    frame = null; pending = null; start = null; samples = []; flickBlocked = false;
    owned.clear(); pointers.clear(); pinching = false; heldAfterPinch = false;
  };
  const beginPinch = () => {
    if (pinching) return;
    const activePointers = [...pointers.entries()];
    // End the first finger's edit before the second finger starts navigation.
    options.onPinchStart?.();
    const Pointer = page.PointerEvent;
    if (!options.onPinchStart && Pointer) {
      for (const event of [...pointers.values()]) {
        (event.target as EventTarget | null)?.dispatchEvent(new Pointer("pointercancel", {
          pointerId: event.pointerId, pointerType: "touch", isPrimary: event.isPrimary,
          clientX: event.clientX, clientY: event.clientY, bubbles: true,
        }));
      }
    }
    for (const [id, event] of activePointers) pointers.set(id, event);
    pinching = true;
    heldAfterPinch = true;
  };
  const points = (event: TouchEvent) => Array.from(event.touches).filter(touch => owned.has(touch.identifier));
  const sample = (touches: Touch[]) => {
    const rect = host.getBoundingClientRect();
    const [first, second] = touches;
    return {
      x: (second ? (first.clientX + second.clientX) / 2 : first.clientX) - rect.left,
      y: (second ? (first.clientY + second.clientY) / 2 : first.clientY) - rect.top,
      distance: second ? Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY) : 0,
    };
  };
  const rebase = (touches: Touch[]) => {
    flush();
    start = touches.length ? { ...sample(touches.slice(0, 2)), ids: touches.slice(0, 2).map(t => t.identifier), transform: options.getTransform() } : null;
  };
  const isInteractiveTouchTarget = (target: EventTarget | null) =>
    Boolean(
      target &&
        typeof (target as Element).closest === "function" &&
        (target as Element).closest("button, input, a, textarea, select, [data-no-pan], [data-pin-id]"),
    );
  const acceptsTouch = (touch: Touch) =>
    (!options.onPenStart || (touch as Touch & { touchType?: string }).touchType !== "stylus") &&
    !options.rejectTouch?.({ width: touch.radiusX * 2, height: touch.radiusY * 2 });
  const down = (event: TouchEvent) => {
    // A finger on the page catches a flick's glide where it is.
    stopGlide();
    if (!enabled()) return;
    const changed = Array.from(event.changedTouches ?? event.targetTouches).filter(acceptsTouch);
    if (!changed.length) return;
    const touchesAfterAdd = [...points(event), ...changed.filter((t) => !owned.has(t.identifier))];
    // A first finger the canvas left alone (on a control, or a no-pan tool
    // such as a lasso) still counts when a second one lands: the two pinch.
    const down = Array.from(event.touches ?? []).filter(
      (touch) => acceptsTouch(touch) && touch.target instanceof Node && host.contains(touch.target),
    );
    if (Math.max(touchesAfterAdd.length, down.length) === 1 && isInteractiveTouchTarget(event.target)) {
      return;
    }
    if (!owned.size && options.momentum) {
      // The pointerdown for this touch has run its course by now, so a
      // handler that claimed it (a mark's move) has said so.
      flickBlocked = Boolean(options.noFlick?.(event.target)) ||
        [...pointers.values()].some((pointer) => pointer.defaultPrevented);
    }
    for (const touch of down.length >= 2 ? down : changed) owned.add(touch.identifier);
    const touches = points(event);
    if (touches.length >= 2) {
      beginPinch();
      event.preventDefault();
      if (!start || start.ids.length !== 2) rebase(touches);
    } else if (touches.length === 1 && options.canPan?.() && !heldAfterPinch) {
      rebase(touches);
    }
  };
  const move = (event: TouchEvent) => {
    if (!owned.size) return;
    if (!enabled()) { reset(); return; }
    if (heldAfterPinch || options.canPan?.()) event.preventDefault();
    if (!start) return;
    const touches = points(event);
    const selected = start.ids.map(id => touches.find(t => t.identifier === id));
    if (selected.some(t => !t)) return;
    const current = sample(selected as Touch[]);
    if (start.ids.length === 2 && start.distance < 1) { rebase(touches); return; }
    const base = start.transform;
    const scale = Math.min(options.maxScale, Math.max(options.minScale,
      start.ids.length === 2 ? base.scale * current.distance / start.distance : base.scale));
    pending = {
      scale,
      tx: current.x - (start.x - base.tx) * scale / base.scale,
      ty: current.y - (start.y - base.ty) * scale / base.scale,
    };
    if (start.ids.length === 1 && !heldAfterPinch) {
      samples.push({ t: event.timeStamp || page.performance.now(), x: current.x, y: current.y });
      if (samples.length > 8) samples.shift();
    } else {
      samples = [];
    }
    if (frame === null) frame = page.requestAnimationFrame(flush);
  };
  const end = (event: TouchEvent) => {
    if (!owned.size) return;
    if (heldAfterPinch || start) event.preventDefault();
    flush();
    const touches = points(event);
    const remaining = new Set(touches.map(t => t.identifier));
    for (const id of owned) if (!remaining.has(id)) owned.delete(id);
    if (!owned.size) {
      const flick = !heldAfterPinch && !flickBlocked && start?.ids.length === 1 && options.momentum?.() && !reducedMotion()
        ? flickVelocity(samples, event.timeStamp || page.performance.now())
        : null;
      reset();
      if (flick) startGlide(flick);
      return;
    }
    // A lifted finger must not turn the rest of a pinch into an edit or a pan.
    if (heldAfterPinch && touches.length < 2) start = null;
    else if (start?.ids.some(id => !remaining.has(id))) rebase(touches);
  };
  const pointerDown = (event: PointerEvent) => {
    if (event.pointerType === "pen") {
      options.onPenStart?.(event);
      if (options.onPenStart && page.PointerEvent) {
        // A palm may land before the pen. Cancel any edit it already started.
        for (const active of [...pointers.values()]) {
          active.target?.dispatchEvent(new page.PointerEvent("pointercancel", {
            pointerType: "touch", pointerId: active.pointerId, bubbles: true,
          }));
        }
        reset();
      }
      return;
    }
    if (event.pointerType !== "touch" || !enabled()) return;
    if (options.rejectTouch?.(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (event.isPrimary && !pointers.has(event.pointerId)) reset();
    if (pointers.size) beginPinch();
    pointers.set(event.pointerId, event);
    if (heldAfterPinch) { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  const pointerMove = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, event);
    if (heldAfterPinch) { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  const pointerEnd = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (heldAfterPinch) { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  const cancel = (event: TouchEvent) => {
    if (Array.from(event.changedTouches).some(touch => owned.has(touch.identifier))) reset();
  };
  const blur = (event: Event) => { if (event.target === page) reset(); };
  const visibility = () => { if (root.hidden) reset(); };
  const gesture = (event: Event) => { if (enabled()) event.preventDefault(); };
  const active = { capture: true, passive: false };
  host.addEventListener("touchstart", down, active);
  root.addEventListener("touchmove", move, active);
  root.addEventListener("touchend", end, active);
  root.addEventListener("touchcancel", cancel, active);
  host.addEventListener("pointerdown", pointerDown, active);
  root.addEventListener("pointermove", pointerMove, active);
  root.addEventListener("pointerup", pointerEnd, active);
  root.addEventListener("pointercancel", pointerEnd, active);
  for (const name of ["gesturestart", "gesturechange", "gestureend"]) host.addEventListener(name, gesture, active);
  page.addEventListener("blur", blur);
  root.addEventListener("visibilitychange", visibility);
  // A wheel or a mouse press stops a flick too.
  const interrupt = () => stopGlide();
  host.addEventListener("wheel", interrupt, { passive: true });
  host.addEventListener("mousedown", interrupt, true);
  return () => {
    reset();
    stopGlide();
    host.removeEventListener("wheel", interrupt);
    host.removeEventListener("mousedown", interrupt, true);
    host.removeEventListener("touchstart", down, true);
    root.removeEventListener("touchmove", move, true);
    root.removeEventListener("touchend", end, true);
    root.removeEventListener("touchcancel", cancel, true);
    host.removeEventListener("pointerdown", pointerDown, true);
    root.removeEventListener("pointermove", pointerMove, true);
    root.removeEventListener("pointerup", pointerEnd, true);
    root.removeEventListener("pointercancel", pointerEnd, true);
    for (const name of ["gesturestart", "gesturechange", "gestureend"]) host.removeEventListener(name, gesture, true);
    page.removeEventListener("blur", blur);
    root.removeEventListener("visibilitychange", visibility);
  };
}

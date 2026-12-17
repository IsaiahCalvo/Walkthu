export type CanvasTouchTransform = { tx: number; ty: number; scale: number };

/** A view clamped to the page edges, and the room it shows in. */
export type CanvasTouchView = {
  transform: CanvasTouchTransform;
  /** The viewer's size: how far the rubber band can stretch on each axis. */
  width: number;
  height: number;
  /**
   * The page fits across and may not move across at all: no slide, no
   * stretch, no bounce (Survey's VIEWER-PAN-ZOOM-RULES.md rule 1).
   */
  lockX?: boolean;
};

type VelocityTracker = {
  reset(): void;
  start(x: number, y: number, at: number): void;
  move(x: number, y: number, at: number): { dx: number; dy: number };
  release(at: number): { vx: number; vy: number };
};
type MomentumRunner = {
  isRunning(): boolean;
  start(vx: number, vy: number): boolean;
  cancel(reason?: string): boolean;
};

/**
 * Survey's own motion, handed in by the app (Walkthru's web viewer passes its
 * vendored copy of Survey's src/utils/elasticEdges.js and panMomentum.js).
 * With it, a pinch past the zoom limits gives with resistance and eases home,
 * the page stretches past its edges and springs back, and a flick glides with
 * Survey's numbers. Without it the old hard stops stay.
 */
export type CanvasTouchMotion = {
  rubberScale(raw: number, min: number, max: number): number;
  inverseRubberScale(shown: number, min: number, max: number): number;
  zoomLimitSpring(z0: number, tx0: number, ty0: number, t: number): { z: number; tx: number; ty: number; done: boolean };
  rubberBand(excess: number, dimension: number): number;
  inverseRubberBand(offset: number, dimension: number): number;
  criticallyDampedSpring(x0: number, v0: number, t: number): { x: number; v: number };
  capBounceVelocity(velocity: number, dimension: number): number;
  createPanVelocityTracker(): VelocityTracker;
  createPanMomentumRunner(io: {
    getScroll: () => { left: number; top: number };
    scrollBy: (dx: number, dy: number) => void;
    requestFrame?: (fn: (time: number) => void) => number;
    cancelFrame?: (handle: number) => void;
  }): MomentumRunner;
  panEventTime(event: { timeStamp?: number }): number;
  /**
   * Survey's rails (panAxisRules.js createAxisSnap with DRAG_AXIS_SNAP): a
   * near-straight drag runs exactly straight. Absent, a drag moves freely.
   */
  createAxisSnap?(): {
    step(dx: number, dy: number, now?: number): { dx: number; dy: number };
    release(vx: number, vy: number): { vx: number; vy: number };
    reset(): void;
  };
};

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
  /** The zoom limits for the view now; asked at each frame of a pinch. */
  zoomLimits?: () => { min: number; max: number };
  /**
   * Clamp a view to the page edges. Given with `motion`, the navigation does
   * the clamping (and the rubber band past it) itself, and `applyTransform`
   * must show what it is handed as it is.
   */
  clampView?: (transform: CanvasTouchTransform) => CanvasTouchView;
  motion?: CanvasTouchMotion;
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
  /** The pinch has let go (its first finger lifted) and is easing home. */
  let pinchReleased = false;
  let start: {
    ids: number[];
    x: number;
    y: number;
    distance: number;
    transform: CanvasTouchTransform;
    /** The fingers' own zoom, before the rubber band past the limits. */
    rawScale: number;
  } | null = null;
  let pending: CanvasTouchTransform | null = null;
  let frame: number | null = null;
  let samples: PanSample[] = [];
  /** Where the last pinch frame had its fingers: the ease home pivots there. */
  let lastPinchCenter: { x: number; y: number } | null = null;
  let lastRawScale: number | null = null;
  /** This gesture began on a mark's own drag: no flick when it lifts. */
  let flickBlocked = false;
  let glideFrame: number | null = null;
  const motion = options.motion;
  const tracker = motion?.createPanVelocityTracker() ?? null;
  const rails = motion?.createAxisSnap?.() ?? null;
  /** A one-finger pan's travel so far, kept on its rail. */
  let panTravel = { x: 0, y: 0, lastX: 0, lastY: 0 };
  const reducedMotion = () => {
    try {
      return Boolean(page.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    } catch {
      return false;
    }
  };
  /** Survey's motion is on: rubber band, springs home, Survey's flick. */
  const surveyMotion = () => Boolean(motion && options.clampView);
  const elastic = () => surveyMotion() && !reducedMotion();
  const limits = () => options.zoomLimits?.() ?? { min: options.minScale, max: options.maxScale };
  const clampScale = (scale: number, lim = limits()) => Math.min(lim.max, Math.max(lim.min, scale));

  /** A finger-driven view, shown with the rubber band past the page edges. */
  const showElastic = (raw: CanvasTouchTransform): CanvasTouchTransform => {
    const view = options.clampView!(raw);
    const rest = view.transform;
    if (!elastic()) return rest;
    const ex = view.lockX ? 0 : raw.tx - rest.tx;
    const ey = raw.ty - rest.ty;
    return {
      scale: raw.scale,
      tx: rest.tx + motion!.rubberBand(ex, view.width),
      ty: rest.ty + motion!.rubberBand(ey, view.height),
    };
  };
  /** Inverse of showElastic: the finger-driven view that shows as `shown`. */
  const toRaw = (shown: CanvasTouchTransform): CanvasTouchTransform => {
    if (!elastic()) return shown;
    const view = options.clampView!(shown);
    const rest = view.transform;
    return {
      scale: shown.scale,
      tx: rest.tx + (view.lockX ? 0 : motion!.inverseRubberBand(shown.tx - rest.tx, view.width)),
      ty: rest.ty + motion!.inverseRubberBand(shown.ty - rest.ty, view.height),
    };
  };

  // ---- the motion after a lift (Survey's springs and glide) ---------------
  // `rest` is the view inside the page edges; `offset` the stretch shown past
  // them. What shows is their sum. Whatever else places the view (a zoom
  // button, a fit, a page jump) stops all of it at once and keeps its place.
  let rest: CanvasTouchTransform | null = null;
  let offset = { x: 0, y: 0 };
  let springs: { x: { x0: number; v0: number; t0: number; dim: number } | null; y: { x0: number; v0: number; t0: number; dim: number } | null } = { x: null, y: null };
  let zoomEase: { t0: number; z0: number; dx: number; dy: number; final: CanvasTouchTransform; S: number; anchor: (s: number) => CanvasTouchTransform } | null = null;
  let lastShown: CanvasTouchTransform | null = null;
  let runner: MomentumRunner | null = null;
  let lastScrollAt = 0;
  const show = (next: CanvasTouchTransform) => {
    options.applyTransform(next);
    lastShown = options.getTransform();
  };
  const external = () => lastShown !== null && options.getTransform() !== lastShown;
  const showRest = () => {
    if (!rest) return;
    show({ scale: rest.scale, tx: rest.tx + offset.x, ty: rest.ty + offset.y });
  };
  const stopGlide = () => {
    if (glideFrame !== null) page.cancelAnimationFrame(glideFrame);
    glideFrame = null;
    runner?.cancel("touch");
    rest = null;
    offset = { x: 0, y: 0 };
    springs = { x: null, y: null };
    zoomEase = null;
  };
  const springTick = (now: number) => {
    glideFrame = null;
    // A finger left on the glass after a pinch let go does nothing, so the
    // ease home carries on under it; any other touch has caught the motion.
    if (!enabled() || (owned.size && !heldAfterPinch)) return;
    if (external()) { stopGlide(); return; }
    if (zoomEase) {
      // Survey's zoom-limit spring (elasticEdges.js zoomLimitSpring): the
      // scale eases home in log space about the fingers' last centre, and
      // the page's way back inside its edges decays with it.
      const r = motion!.zoomLimitSpring(zoomEase.z0, zoomEase.dx, zoomEase.dy, (now - zoomEase.t0) / 1000);
      if (r.done) {
        const final = zoomEase.final;
        zoomEase = null;
        show(final);
        return;
      }
      const at = zoomEase.anchor(zoomEase.S * r.z);
      const final = zoomEase.final;
      const finalAnchor = zoomEase.anchor(zoomEase.S);
      show({
        scale: at.scale,
        tx: at.tx + (final.tx - finalAnchor.tx) - r.tx,
        ty: at.ty + (final.ty - finalAnchor.ty) - r.ty,
      });
      glideFrame = page.requestAnimationFrame(springTick);
      return;
    }
    let live = false;
    for (const axis of ["x", "y"] as const) {
      const spring = springs[axis];
      if (!spring) continue;
      // Survey's edge spring: critically damped, no bounce past (omega 11).
      const r = motion!.criticallyDampedSpring(spring.x0, spring.v0, (now - spring.t0) / 1000);
      if (Math.abs(r.x) < 0.25 && Math.abs(r.v) < 5) {
        offset[axis] = 0;
        springs[axis] = null;
      } else {
        offset[axis] = r.x;
        live = true;
      }
    }
    showRest();
    if (live || runner?.isRunning()) glideFrame = page.requestAnimationFrame(springTick);
    else if (!runner?.isRunning()) rest = null;
  };
  const kickSpring = (axis: "x" | "y", x0: number, v0: number, dim: number) => {
    springs[axis] = { x0, v0, t0: page.performance.now(), dim };
    if (glideFrame === null) glideFrame = page.requestAnimationFrame(springTick);
  };
  const ensureRunner = () => {
    runner ??= motion!.createPanMomentumRunner({
      // The glide moves the view inside the edges; the springs add the
      // stretch on top. Something else moving the view reads as an outside
      // scroll, and Survey's runner yields to it.
      getScroll: () => {
        if (!rest || external()) {
          const now = options.getTransform();
          return { left: -now.tx + 1e6, top: -now.ty + 1e6 };
        }
        return { left: -rest.tx, top: -rest.ty };
      },
      scrollBy: (dx, dy) => {
        if (!rest) return;
        const now = page.performance.now();
        const dt = Math.max(1, now - (lastScrollAt || now - 16));
        lastScrollAt = now;
        const wanted = { scale: rest.scale, tx: rest.tx - dx, ty: rest.ty - dy };
        const view = options.clampView!(wanted);
        rest = view.transform;
        // A glide into an edge bounces off it, capped at 30% of the view
        // (Survey's capBounceVelocity), and springs home.
        if (!reducedMotion()) {
          const overX = view.lockX ? 0 : wanted.tx - rest.tx;
          const overY = wanted.ty - rest.ty;
          if (Math.abs(overX) > 0.5 && !springs.x) kickSpring("x", offset.x, motion!.capBounceVelocity((overX / dt) * 1000, view.width), view.width);
          if (Math.abs(overY) > 0.5 && !springs.y) kickSpring("y", offset.y, motion!.capBounceVelocity((overY / dt) * 1000, view.height), view.height);
        }
        showRest();
      },
      requestFrame: (fn) => page.requestAnimationFrame(fn),
      cancelFrame: (handle) => page.cancelAnimationFrame(handle),
    });
    return runner;
  };
  /**
   * The hand let go: a view past the zoom limits eases home about the
   * fingers; a view past the edges springs home (carrying the finger's speed
   * on that axis); the rest of a flick glides on (Survey's runner).
   */
  const release = (velocity: { vx: number; vy: number }, focal: { x: number; y: number } | null) => {
    if (!surveyMotion()) return;
    stopGlide();
    const shown = options.getTransform();
    lastShown = shown;
    const lim = limits();
    const S = clampScale(shown.scale, lim);
    if (Math.abs(S - shown.scale) > 1e-9 * shown.scale) {
      const rect = host.getBoundingClientRect();
      const f = focal ?? { x: rect.width / 2, y: rect.height / 2 };
      const anchor = (scale: number): CanvasTouchTransform => ({
        scale,
        tx: f.x - (f.x - shown.tx) * scale / shown.scale,
        ty: f.y - (f.y - shown.ty) * scale / shown.scale,
      });
      const final = options.clampView!(anchor(S)).transform;
      if (reducedMotion()) { show(final); return; }
      const finalAnchor = anchor(S);
      zoomEase = {
        t0: page.performance.now(),
        z0: shown.scale / S,
        dx: final.tx - finalAnchor.tx,
        dy: final.ty - finalAnchor.ty,
        final,
        S,
        anchor,
      };
      glideFrame = page.requestAnimationFrame(springTick);
      return;
    }
    const view = options.clampView!(shown);
    rest = view.transform;
    offset = { x: view.lockX ? 0 : shown.tx - rest.tx, y: shown.ty - rest.ty };
    if (view.lockX && shown.tx !== rest.tx) showRest();
    if (reducedMotion()) {
      offset = { x: 0, y: 0 };
      showRest();
      rest = null;
      return;
    }
    let { vx, vy } = velocity;
    // Let go while pulled past an edge: that axis carries its speed into the
    // spring home (Survey's releaseElasticPan); the other axis glides.
    if (Math.abs(offset.x) > 0.5) { kickSpring("x", offset.x, motion!.capBounceVelocity(vx * 1000, view.width), view.width); vx = 0; }
    else offset.x = 0;
    if (Math.abs(offset.y) > 0.5) { kickSpring("y", offset.y, motion!.capBounceVelocity(vy * 1000, view.height), view.height); vy = 0; }
    else offset.y = 0;
    lastScrollAt = 0;
    if ((vx || vy) && ensureRunner().start(vx, vy)) {
      if (glideFrame === null) glideFrame = page.requestAnimationFrame(springTick);
      return;
    }
    if (!springs.x && !springs.y) rest = null;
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
    if (pending && enabled()) {
      if (surveyMotion()) show(pending);
      else options.applyTransform(pending);
    }
    pending = null;
  };
  const reset = () => {
    if (frame !== null) page.cancelAnimationFrame(frame);
    frame = null; pending = null; start = null; samples = []; flickBlocked = false;
    owned.clear(); pointers.clear(); pinching = false; heldAfterPinch = false;
    pinchReleased = false; lastPinchCenter = null; lastRawScale = null;
    tracker?.reset();
  };
  /** A gesture taken away mid-way (blur, app switch, cancel): spring home. */
  const abort = () => {
    const wasOwned = owned.size > 0;
    const focal = lastPinchCenter;
    reset();
    if (wasOwned && surveyMotion() && enabled()) release({ vx: 0, vy: 0 }, focal);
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
    pinchReleased = false;
    tracker?.reset();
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
  const eventTime = (event: Event) =>
    motion ? motion.panEventTime(event) : event.timeStamp || page.performance.now();
  const rebase = (touches: Touch[], event?: Event) => {
    flush();
    if (!touches.length) { start = null; return; }
    const shown = options.getTransform();
    const transform = surveyMotion() ? toRaw(shown) : shown;
    // The fingers' own zoom carries across a finger change mid-pinch; a pinch
    // that catches a zoom ease starts from the zoom it shows, unwound.
    let rawScale = shown.scale;
    if (surveyMotion() && elastic()) {
      const lim = limits();
      rawScale = pinching && lastRawScale !== null
        ? lastRawScale
        : motion!.inverseRubberScale(shown.scale, lim.min, lim.max);
    }
    const ids = touches.slice(0, 2).map(t => t.identifier);
    start = { ...sample(touches.slice(0, 2)), ids, transform, rawScale };
    if (ids.length === 1 && tracker && !heldAfterPinch) {
      tracker.start(start.x, start.y, event ? eventTime(event) : page.performance.now());
    }
    rails?.reset();
    panTravel = { x: 0, y: 0, lastX: start.x, lastY: start.y };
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
    // A finger the canvas takes catches a flick's glide or a spring where it
    // is. A touch it leaves alone (a Node, a pen, one finger with a drawing
    // tool) lets the motion finish, so the view never stops past a limit.
    if (glideFrame !== null || runner?.isRunning()) {
      if (glideFrame !== null) page.cancelAnimationFrame(glideFrame);
      glideFrame = null;
      runner?.cancel("touch");
      rest = null; offset = { x: 0, y: 0 }; springs = { x: null, y: null }; zoomEase = null;
    }
    for (const touch of down.length >= 2 ? down : changed) owned.add(touch.identifier);
    const touches = points(event);
    if (touches.length >= 2) {
      beginPinch();
      event.preventDefault();
      if (!start || start.ids.length !== 2) rebase(touches, event);
    } else if (touches.length === 1 && options.canPan?.() && !heldAfterPinch) {
      rebase(touches, event);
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
    if (start.ids.length === 2 && start.distance < 1) { rebase(touches, event); return; }
    const base = start.transform;
    const lim = limits();
    let scale = base.scale;
    if (start.ids.length === 2) {
      const raw = start.rawScale * current.distance / start.distance;
      lastRawScale = raw;
      lastPinchCenter = { x: current.x, y: current.y };
      // Past the limits a pinch gives with Survey's resistance (rubberScale:
      // x1.8 over the max, x0.43 under the min) and eases home on release.
      // Reduced motion, or no Survey motion, keeps the hard stop.
      scale = elastic() ? motion!.rubberScale(raw, lim.min, lim.max) : clampScale(raw, lim);
    } else if (!surveyMotion()) {
      scale = clampScale(base.scale, lim);
    }
    let next = {
      scale,
      tx: current.x - (start.x - base.tx) * scale / base.scale,
      ty: current.y - (start.y - base.ty) * scale / base.scale,
    };
    if (rails && surveyMotion() && start.ids.length === 1) {
      // Survey's rails: a near-straight drag runs exactly straight, unless
      // the page fits across (it cannot move across at all then).
      const dx = current.x - panTravel.lastX;
      const dy = current.y - panTravel.lastY;
      panTravel.lastX = current.x;
      panTravel.lastY = current.y;
      const locked = options.clampView!(next).lockX;
      const railed = locked ? { dx, dy } : rails.step(dx, dy, eventTime(event));
      panTravel.x += railed.dx;
      panTravel.y += railed.dy;
      next = { scale, tx: base.tx + panTravel.x, ty: base.ty + panTravel.y };
    }
    pending = surveyMotion() ? showElastic(next) : next;
    if (start.ids.length === 1 && !heldAfterPinch) {
      samples.push({ t: event.timeStamp || page.performance.now(), x: current.x, y: current.y });
      if (samples.length > 8) samples.shift();
      tracker?.move(current.x, current.y, eventTime(event));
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
    // Survey (mobilePinchGesture.js resolvePinchEndTransition): the pinch
    // lets go when its first finger lifts; the finger left on the glass
    // neither pans nor edits until it lifts too.
    if (pinching && !pinchReleased && touches.length < 2) {
      pinchReleased = true;
      const focal = lastPinchCenter;
      if (surveyMotion() && enabled()) {
        start = null;
        release({ vx: 0, vy: 0 }, focal);
      }
    }
    if (!owned.size) {
      const wasPan = !heldAfterPinch && !flickBlocked && start?.ids.length === 1;
      if (surveyMotion()) {
        const measured = wasPan && options.momentum?.() && tracker
          ? tracker.release(eventTime(event))
          : { vx: 0, vy: 0 };
        // The glide runs along the rail the drag ended on.
        const velocity = rails ? rails.release(measured.vx, measured.vy) : measured;
        const panned = !heldAfterPinch && start?.ids.length === 1;
        reset();
        if (panned) release(velocity, null);
        return;
      }
      const flick = wasPan && options.momentum?.() && !reducedMotion()
        ? flickVelocity(samples, event.timeStamp || page.performance.now())
        : null;
      reset();
      if (flick) startGlide(flick);
      return;
    }
    // A lifted finger must not turn the rest of a pinch into an edit or a pan.
    if (heldAfterPinch && touches.length < 2) start = null;
    else if (start?.ids.some(id => !remaining.has(id))) rebase(touches, event);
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
    if (Array.from(event.changedTouches).some(touch => owned.has(touch.identifier))) abort();
  };
  // Survey (owner 2026-10-04, "it gets stuck sometimes"): when the system
  // takes the touch away (app switch, focus loss), a pull past an edge or a
  // pinch past a limit springs home instead of hanging there.
  const blur = (event: Event) => { if (event.target === page) abort(); };
  const visibility = () => { if (root.hidden) abort(); };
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
  page.addEventListener("pagehide", abort);
  root.addEventListener("visibilitychange", visibility);
  // A wheel or a mouse press stops a flick too. A view still past a zoom
  // limit or an edge goes straight to where it was heading, so nothing is
  // left stretched (above the top zoom, or pulled off the page).
  const interrupt = () => {
    if (external()) { stopGlide(); return; }
    const target = zoomEase ? zoomEase.final : rest && (offset.x || offset.y) ? rest : null;
    stopGlide();
    if (target) show(target);
  };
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
    page.removeEventListener("pagehide", abort);
    root.removeEventListener("visibilitychange", visibility);
  };
}

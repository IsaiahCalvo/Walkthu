/**
 * One glide when a side panel opens or closes (SUITE-RULES Motion: "one
 * motion, never hold then snap", and only colour, opacity, transform and
 * clip-path ever animate). The layout changes at once, in one frame. Every
 * marked thing the change moved is then drawn back where it was and glides
 * to its new place on the panel time, while the panel slides beside it:
 *
 * - `data-panel-glide="move"`: slides with `translate` from where it was
 *   drawn (FLIP). Inside another moving thing it glides by its own share.
 * - `data-panel-glide="clip"`: a box whose edges moved (the drawing's
 *   viewport). Its clip-path starts on the old edges and glides to the new
 *   ones: a negative inset keeps painting the strip it gave up until the
 *   panel covers it, a positive one hides the strip it gained until the
 *   panel uncovers it. The box clips with clip-path, never overflow, so it
 *   can paint past its own edges. `data-panel-glide-over="left"` (any
 *   sides) says the panel on that side draws over the box: there it only
 *   paints outward and never hides the strip it gained, since the panel
 *   covers it anyway, and a clip-path glide runs on the main thread, so on
 *   a busy frame it lags the panel's slide and opens a band of empty
 *   ground between them (#958, tester on 963).
 * - `data-panel-glide-layer`: the drawing inside a clip box. A refit after
 *   the resize (the viewer fits the page to its new width) also glides,
 *   with `translate` and `scale`, which compose with the layer's own
 *   transform, so a pan or zoom made mid-glide still lands where it should.
 * - `data-panel-glide-host`: a clipping column that moved (the left rail
 *   pushes it). Its clip margin opens for the glide, so what it holds can
 *   still be drawn at its old place.
 * - `data-panel-glide-unclip`: a scrolling row whose children glide. While
 *   its content fits, it stops clipping for the glide, so a child sliding
 *   in from its old place is not cut off at the row's new edge.
 * - A follower (`followPanelGlides`): a card placed by script next to a
 *   thing inside a glide layer (the Node card by its Node). It glides with
 *   its anchor on the same timeline, so it never waits on script while the
 *   drawing moves (Walkthu #932).
 *
 * Nothing plays under Reduce motion or without Web Animations (jsdom): the
 * change then lands at once.
 */
import { followersLookNow } from "./follow-frames";
import { canGlide } from "./layout-glide";
import { EASE_OUT, MOTION_MS } from "./motion";
import { isWebKit } from "../vendor/survey-viewer/src/utils/motion.js";

export const PANEL_GLIDE_ID = "panel-glide";
export const PANEL_FOLLOW_ID = "panel-glide-follow";

const MOVE = '[data-panel-glide="move"]';
const CLIP = '[data-panel-glide="clip"]';
const LAYER = "[data-panel-glide-layer]";
const HOST = "[data-panel-glide-host]";
const UNCLIP = "[data-panel-glide-unclip]";
/** A panel whose own CSS slide runs on the glides' clock (#958). */
const SYNC = "[data-panel-glide-sync]";

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
type Insets = { top: number; right: number; bottom: number; left: number };

function rectOf(node: Element): Rect {
  const r = node.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

function drawn(rect: Rect) {
  return rect.width > 0 || rect.height > 0;
}

function stopPanelGlide(node: Element) {
  (node as HTMLElement).getAnimations?.().forEach((anim) => {
    if (anim.id === PANEL_GLIDE_ID) anim.cancel();
  });
}

function runningGlide(node: Element, id = PANEL_GLIDE_ID): Animation | undefined {
  return (node as HTMLElement).getAnimations?.().find((anim) => anim.id === id);
}

/** Two px values from a computed `translate` ("12px 3px", "12px", "none"). */
function parseTranslate(value: string | null | undefined) {
  const parts = (value ?? "").trim().split(/\s+/).map((part) => Number.parseFloat(part));
  const x = Number.isFinite(parts[0]) ? parts[0] : 0;
  const y = Number.isFinite(parts[1]) ? parts[1] : 0;
  return { x, y };
}

function parseScale(value: string | null | undefined) {
  const k = Number.parseFloat((value ?? "").trim().split(/\s+/)[0] ?? "");
  return Number.isFinite(k) && k > 0 ? k : 1;
}

/** The layer's top-left corner in viewport terms, as its glide's transform origin. */
function layerOrigin(layer: HTMLElement) {
  const parent = layer.offsetParent as HTMLElement | null;
  const parentRect = parent ? parent.getBoundingClientRect() : { left: 0, top: 0 };
  return {
    x: parentRect.left + (parent?.clientLeft ?? 0) + layer.offsetLeft,
    y: parentRect.top + (parent?.clientTop ?? 0) + layer.offsetTop,
  };
}

/** The px insets of a computed `inset(...)` clip-path, or none. */
export function parseInset(value: string | null | undefined): Insets | null {
  const match = value?.match(/^inset\(([^)]*)\)/);
  if (!match) return null;
  const parts = match[1]
    .split(/\s+round\s+/)[0]
    .trim()
    .split(/\s+/)
    .map((part) => Number.parseFloat(part));
  if (parts.length === 0 || parts.some((part) => !Number.isFinite(part))) return null;
  const [top, right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
}

/** Where a clip box is visibly drawn: its box less any clip glide still playing. */
function visibleRect(node: Element): Rect {
  const box = rectOf(node);
  const running = (node as HTMLElement).getAnimations?.().some((anim) => anim.id === PANEL_GLIDE_ID);
  const inset = running ? parseInset(getComputedStyle(node).clipPath) : null;
  if (!inset) return box;
  return {
    left: box.left + inset.left,
    top: box.top + inset.top,
    right: box.right - inset.right,
    bottom: box.bottom - inset.bottom,
    width: box.width - inset.left - inset.right,
    height: box.height - inset.top - inset.bottom,
  };
}

/**
 * Where a clip box is drawn while its panel glide plays, or null when none
 * is playing. Things laid out against the box (the Node card keeps inside
 * the drawing's viewport) use it so they follow the drawing mid-glide
 * instead of jumping to the box's new edges at once.
 */
export function panelGlideClipRect(node: Element): Rect | null {
  const running = (node as HTMLElement).getAnimations?.().some((anim) => anim.id === PANEL_GLIDE_ID);
  if (!running) return null;
  return visibleRect(node);
}

/**
 * Where a node inside a glide layer will rest once the layer's glide ends:
 * its drawn box with the glide's translate and scale taken off. Same as its
 * drawn box when no glide plays.
 */
export function panelGlideRestingRect(node: Element): Rect {
  const rect = rectOf(node);
  const layer = node.closest<HTMLElement>(LAYER);
  if (!layer || !runningGlide(layer)) return rect;
  const style = getComputedStyle(layer);
  const t = parseTranslate(style.translate);
  const k = parseScale(style.scale);
  const o = layerOrigin(layer);
  const left = o.x + (rect.left - o.x - t.x) / k;
  const top = o.y + (rect.top - o.y - t.y) / k;
  const width = rect.width / k;
  const height = rect.height / k;
  return { left, top, right: left + width, bottom: top + height, width, height };
}

/** Where a box resting at `rest` inside `layer` is drawn under the layer's running glide. */
function drawnUnderGlide(layer: HTMLElement, rest: Rect): Rect {
  if (!runningGlide(layer)) return rest;
  const style = getComputedStyle(layer);
  const t = parseTranslate(style.translate);
  const k = parseScale(style.scale);
  const o = layerOrigin(layer);
  const left = o.x + t.x + k * (rest.left - o.x);
  const top = o.y + t.y + k * (rest.top - o.y);
  const width = rest.width * k;
  const height = rest.height * k;
  return { left, top, right: left + width, bottom: top + height, width, height };
}

type Follower = { card: HTMLElement; anchor: HTMLElement };
type Corner = { left: number; top: number };
type FollowState = {
  from: Corner;
  start: { x: number; y: number };
  end: { x: number; y: number };
  /** How far along the drawing's glide was when this one was aimed (0 to 1). */
  lead: number;
};
/** A glide already under way: its start time, and how far along its curve it is now. */
type Clock = { startTime: number; progress: number };

const followers = new Set<Follower>();
const followStates = new WeakMap<HTMLElement, FollowState>();

/**
 * Lets `card` (placed by script beside `anchor`) glide with its anchor when
 * a side panel moves the drawing. Script lags while the panel's content
 * mounts; an animation on the card keeps it beside its Node on every frame.
 * Returns the stop.
 */
export function followPanelGlides(card: HTMLElement, anchor: HTMLElement): () => void {
  const follower = { card, anchor };
  followers.add(follower);
  return () => {
    followers.delete(follower);
  };
}

/** Whether `card` is gliding with its anchor now. */
export function panelGlideFollowing(card: Element | null | undefined): boolean {
  return !!card && !!runningGlide(card, PANEL_FOLLOW_ID);
}

function centre(rect: Rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function followFrames(state: FollowState): Keyframe[] {
  return [
    { translate: `${state.start.x}px ${state.start.y}px` },
    { translate: `${state.end.x}px ${state.end.y}px` },
  ];
}

/**
 * Where the panel's ease-out curve is `x` of the way through its time:
 * EASE_OUT's cubic-bezier, solved for x by halving.
 */
const EASE_POINTS = (EASE_OUT.match(/[\d.]+/g) ?? []).map(Number);
export function easeOutAt(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const [x1, y1, x2, y2] = EASE_POINTS;
  const at = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i += 1) {
    const mid = (lo + hi) / 2;
    if (at(mid, x1, x2) < x) lo = mid;
    else hi = mid;
  }
  return at((lo + hi) / 2, y1, y2);
}

/** A running glide's clock: its start time and how far along its curve it is now. */
function clockOf(anim: Animation | undefined): Clock | null {
  const now = document.timeline?.currentTime;
  if (!anim || anim.startTime == null || now == null) return null;
  const startTime = Number(anim.startTime);
  return { startTime, progress: easeOutAt((Number(now) - startTime) / MOTION_MS.panel) };
}

/**
 * The first keyframe of a glide that is `progress` of the way along its
 * curve now, is at `now` (an offset from rest) and ends at `end`: the curve
 * runs straight between its keyframes, so `now` sits that far along.
 */
function aimFrom(now: number, end: number, progress: number) {
  return (now - end * progress) / (1 - progress);
}

/** Past this, a glide re-aimed late just lands. */
const NEARLY_DONE = 0.98;

/**
 * Starts `card` on a glide from `from` (where it is drawn) to `to`, both
 * viewport corners, against where its script places it now (`base`).
 * shareLayerStart then puts it on the drawing's start time. With `clock`
 * (a refit landed mid-glide) it joins the drawing's glide where that is
 * now, on the same start time, instead of starting the curve over.
 */
function startFollow(card: HTMLElement, from: Corner, to: Corner, clock: Clock | null = null) {
  runningGlide(card, PANEL_FOLLOW_ID)?.cancel();
  const base = rectOf(card);
  const lead = clock ? clock.progress : 0;
  if (lead >= NEARLY_DONE) {
    followStates.delete(card);
    return;
  }
  const end = { x: to.left - base.left, y: to.top - base.top };
  const start = {
    x: aimFrom(from.left - base.left, end.x, lead),
    y: aimFrom(from.top - base.top, end.y, lead),
  };
  if (Math.max(Math.abs(start.x), Math.abs(start.y), Math.abs(end.x), Math.abs(end.y)) < 0.5) {
    followStates.delete(card);
    return;
  }
  const state = { from, start, end, lead };
  followStates.set(card, state);
  const anim = card.animate(followFrames(state), FOLLOW_TIMING);
  // Start it now, not when the compositor gets to it (see shareLayerStart).
  const now = document.timeline?.currentTime;
  if (clock) anim.startTime = clock.startTime;
  else if (now != null) anim.startTime = now;
  settleWhenPlaced(card, anim);
}

/**
 * The glide holds its last frame (fill forwards): when script is still busy
 * as it ends, the card stays beside its Node instead of dropping back to
 * the place script last gave it. Once script has placed it there (the glide
 * ends on no offset), the glide is let go.
 */
const FOLLOW_TIMING: KeyframeAnimationOptions = {
  duration: MOTION_MS.panel,
  easing: EASE_OUT,
  id: PANEL_FOLLOW_ID,
  fill: "forwards",
};

/**
 * Puts each card that follows an anchor in `layer` on the drawing's own
 * start time, given now. Left to wait for its start, a glide on a busy page
 * starts when the compositor gets to it, and each re-aim of the card (its
 * script places it anew, 2 or 3 times in the first 150 ms) sends it back to
 * waiting: the card then holds its old place on screen as the drawing moves
 * on (Walkthu #932). With a start time both run on one clock from this
 * frame: a late first paint skips ahead in both, together.
 */
function shareLayerStart(layer: HTMLElement, cards: HTMLElement[]) {
  const lead = runningGlide(layer);
  if (!lead || !cards.length) return;
  const now = document.timeline?.currentTime;
  // A held one (Safari, installFirstFrames) is let go with everything else.
  if (lead.startTime == null && (lead.playState === "running" || lead.playState === "finished") && now != null) lead.startTime = now;
  const align = () => {
    if (lead.playState === "idle" || lead.startTime == null) return;
    cards.forEach((card) => {
      const follow = runningGlide(card, PANEL_FOLLOW_ID);
      if (!follow || follow.playState === "idle" || follow.startTime === lead.startTime) return;
      follow.startTime = lead.startTime;
    });
  };
  if (lead.startTime != null) align();
  else lead.ready?.then(align, () => undefined);
}

function settled(state: FollowState | undefined) {
  return !state || (Math.abs(state.end.x) < 0.5 && Math.abs(state.end.y) < 0.5);
}

function settleWhenPlaced(card: HTMLElement, anim: Animation) {
  anim.onfinish = () => {
    if (!settled(followStates.get(card))) return;
    anim.cancel();
    followStates.delete(card);
  };
}

/**
 * The card's script placed it anew mid-glide (against its anchor's resting
 * place). The same glide is re-aimed to land there, keeping its time: the
 * card goes on from where it started, never back to the start.
 */
export function rebasePanelGlideFollow(card: HTMLElement) {
  const anim = runningGlide(card, PANEL_FOLLOW_ID);
  const state = followStates.get(card);
  if (!anim || !state) return;
  // Where script placed the card: where it is drawn, less the glide's offset now.
  const shown = parseTranslate(getComputedStyle(card).translate);
  const drawn = rectOf(card);
  const base = { left: drawn.left - shown.x, top: drawn.top - shown.y };
  const end = { x: 0, y: 0 };
  const start = {
    x: aimFrom(state.from.left - base.left, end.x, state.lead),
    y: aimFrom(state.from.top - base.top, end.y, state.lead),
  };
  const moved = Math.max(
    Math.abs(start.x - state.start.x),
    Math.abs(start.y - state.start.y),
    Math.abs(end.x - state.end.x),
    Math.abs(end.y - state.end.y),
  );
  if (moved < 0.5) return;
  state.start = start;
  state.end = end;
  // Re-aim the running glide in place. A new animation would start pending
  // at time 0, and a re-aim every frame would hold the card at its start.
  // A glide that already ended and held its last frame: script has now
  // placed the card there, so let it go.
  if (anim.playState === "finished") {
    anim.cancel();
    followStates.delete(card);
    return;
  }
  const effect = anim.effect as KeyframeEffect | null;
  if (effect && typeof effect.setKeyframes === "function") {
    effect.setKeyframes(followFrames(state));
    return;
  }
  const elapsed = Number(anim.currentTime ?? 0);
  anim.cancel();
  const next = card.animate(followFrames(state), FOLLOW_TIMING);
  next.currentTime = elapsed;
  settleWhenPlaced(card, next);
}

function insetCss(inset: Insets) {
  return `inset(${inset.top}px ${inset.right}px ${inset.bottom}px ${inset.left}px)`;
}

/**
 * Every panel glide starts on this frame's time, the frame the panel moves
 * in. Left to wait for its start, it starts when the compositor gets to it,
 * and the viewer's refit (which starts the drawing's glide anew) sends it
 * back to waiting: the drawing then held its old place for a frame or two
 * while the Pages panel's edge left on time, and a gap opened between them
 * (Walkthru #958, tester on 963).
 */
function animate(node: HTMLElement, keyframes: Keyframe[]) {
  const anim = node.animate(keyframes, {
    duration: MOTION_MS.panel,
    easing: EASE_OUT,
    id: PANEL_GLIDE_ID,
  });
  const now = document.timeline?.currentTime;
  if (anim && anim.startTime == null && anim.playState !== "idle" && now != null) anim.startTime = now;
  return anim;
}

/**
 * Draws `layer` at `before` (viewport terms) and lets it glide to where it
 * is now. With `clock` it is that far along a glide already under way: it
 * goes on from `before` on the same start time and curve, so a late refit
 * never starts the drawing's curve over while the panel's goes on.
 */
function glideLayer(layer: HTMLElement, before: Rect, clock: Clock | null = null) {
  stopPanelGlide(layer);
  const after = rectOf(layer);
  if (!drawn(before) || !drawn(after) || after.width === 0) return;
  // The layer's own transform-origin is its top-left corner (0 0); the
  // translate and scale below share it, so they act around the same point.
  const { x: originX, y: originY } = layerOrigin(layer);
  let k = before.width / after.width;
  if (Math.abs(k - 1) < 0.001) k = 1;
  const dx = before.left - originX - k * (after.left - originX);
  const dy = before.top - originY - k * (after.top - originY);
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && k === 1) return;
  const lead = clock ? clock.progress : 0;
  if (lead >= NEARLY_DONE) return;
  // Translate and scale each run straight between the keyframes, so the
  // drawn box does too: aiming both makes it `before` now.
  const anim = animate(layer, [
    { translate: `${aimFrom(dx, 0, lead)}px ${aimFrom(dy, 0, lead)}px`, scale: `${aimFrom(k, 1, lead)}` },
    { translate: "0px 0px", scale: "1" },
  ]);
  if (clock && anim) anim.startTime = clock.startTime;
}

/** Safari has no `overflow-clip-margin`: there the column stops clipping for
 * the glide, or the drawing stood cut off at the panel's far edge until the
 * panel got there. The drawing's own box still clips it. */
const clipMarginWorks = () => typeof CSS === "undefined" || CSS.supports("overflow-clip-margin", "1px");

const hostTimers = new WeakMap<HTMLElement, number>();

function holdOpen(node: HTMLElement, property: "overflowClipMargin" | "overflow", value: string) {
  window.clearTimeout(hostTimers.get(node));
  node.style[property] = value;
  hostTimers.set(
    node,
    window.setTimeout(() => {
      node.style[property] = "";
      hostTimers.delete(node);
    }, MOTION_MS.panel + 50),
  );
}

export type PanelGlide = {
  /** Measures the new layout and starts every glide. Call once, after the change. */
  play: () => void;
};

/**
 * Measures where the marked things in `scope` are drawn now, before a panel
 * changes the layout. Make the change, then call `play()` on the result.
 * Returns null where nothing can glide.
 */
export function beginPanelGlide(scope: HTMLElement | null | undefined): PanelGlide | null {
  if (!scope || !canGlide(scope)) return null;
  const movers = Array.from(scope.querySelectorAll<HTMLElement>(MOVE));
  const clips = Array.from(scope.querySelectorAll<HTMLElement>(CLIP));
  const layers = Array.from(scope.querySelectorAll<HTMLElement>(LAYER));
  const moverBefore = movers.map(rectOf);
  const clipBefore = clips.map(visibleRect);
  const layerBefore = layers.map(rectOf);
  const followed = Array.from(followers).filter(
    ({ card, anchor }) => card.isConnected && scope.contains(anchor) && !!anchor.closest(LAYER),
  );
  const followBefore = followed.map(({ card, anchor }) => ({ card: rectOf(card), anchor: rectOf(anchor) }));
  // A card glides by its anchor's move: from where it is drawn to that
  // place plus the anchor's move to rest. Call with the anchors at rest.
  const anchorRest: Rect[] = [];
  const followAnchor = (index: number, cardFrom: Rect, anchorFrom: Rect, clock: Clock | null = null) => {
    const { card, anchor } = followed[index];
    const rest = rectOf(anchor);
    anchorRest[index] = rest;
    const from = centre(anchorFrom);
    const to = centre(rest);
    startFollow(
      card,
      { left: cardFrom.left, top: cardFrom.top },
      { left: cardFrom.left + to.x - from.x, top: cardFrom.top + to.y - from.y },
      clock,
    );
  };
  return {
    play() {
      // Measure the new layout at rest: a glide still playing would skew it.
      movers.forEach(stopPanelGlide);
      clips.forEach(stopPanelGlide);
      layers.forEach(stopPanelGlide);
      const moverAfter = movers.map(rectOf);
      followed.forEach((_, index) => followAnchor(index, followBefore[index].card, followBefore[index].anchor));
      const clipAfter = clips.map(rectOf);
      let reach = 0;

      const deltas = new Map<HTMLElement, { dx: number; dy: number }>();
      movers.forEach((node, i) => {
        const before = moverBefore[i];
        const after = moverAfter[i];
        // A thing that just appeared or went away has no old place to glide from.
        if (!drawn(before) || !drawn(after)) return;
        deltas.set(node, { dx: before.left - after.left, dy: before.top - after.top });
      });
      movers.forEach((node) => {
        const own = deltas.get(node);
        if (!own) return;
        // A parent's glide already carries this one part of the way.
        let parent = node.parentElement;
        while (parent && parent !== scope && !deltas.has(parent)) parent = parent.parentElement;
        const carried = parent && parent !== scope ? deltas.get(parent)! : { dx: 0, dy: 0 };
        const dx = own.dx - carried.dx;
        const dy = own.dy - carried.dy;
        reach = Math.max(reach, Math.abs(own.dx), Math.abs(own.dy));
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        animate(node, [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }]);
      });

      clips.forEach((node, i) => {
        const before = clipBefore[i];
        const after = clipAfter[i];
        if (!drawn(before) || !drawn(after)) return;
        const inset: Insets = {
          top: before.top - after.top,
          right: after.right - before.right,
          bottom: after.bottom - before.bottom,
          left: before.left - after.left,
        };
        const over = (node.dataset.panelGlideOver ?? "").split(/\s+/);
        (Object.keys(inset) as Array<keyof Insets>).forEach((side) => {
          if (over.includes(side) && inset[side] > 0) inset[side] = 0;
        });
        const largest = Math.max(...Object.values(inset).map(Math.abs));
        if (largest < 0.5) return;
        reach = Math.max(reach, largest);
        animate(node, [{ clipPath: insetCss(inset) }, { clipPath: "inset(0px 0px 0px 0px)" }]);
      });

      layers.forEach((layer, i) => {
        const before = layerBefore[i];
        let layerRest = rectOf(layer);
        const cardsInLayer = followed.filter(({ anchor }) => layer.contains(anchor)).map(({ card }) => card);
        glideLayer(layer, before);
        shareLayerStart(layer, cardsInLayer);
        // The viewer refits the page to its new size after this runs: in the
        // same frame, or late when script is busy. Glide on to wherever that
        // refit puts the drawing. Only for the next two frames: a later pan
        // or zoom is the user's, not the panel's.
        if (typeof MutationObserver !== "function") return;
        const refit = new MutationObserver(() => {
          // The refit can land late, after frames of the glide have shown
          // (the panel's content mounting holds script up). Go on from
          // where the drawing and its cards are drawn now, never back to
          // where they were: one motion, no snap. And keep the glide's
          // clock: started over, the drawing held its place for a frame and
          // then eased out late while the panel's edge went on, so a band of
          // empty ground opened between them (#958, tester on 963).
          // The style already holds the refit; the glide still runs from the
          // old rest, so where things were drawn a moment ago is the old
          // rest under the glide's offset now.
          const clock = clockOf(runningGlide(layer));
          const layerNow = drawnUnderGlide(layer, layerRest);
          const inLayer = followed
            .map((follower, index) => ({ ...follower, index }))
            .filter(({ anchor, index }) => layer.contains(anchor) && anchorRest[index]);
          const drawnNow = inLayer.map(({ card, index }) => ({
            card: rectOf(card),
            anchor: drawnUnderGlide(layer, anchorRest[index]),
          }));
          stopPanelGlide(layer);
          inLayer.forEach(({ card, index }, i) => {
            runningGlide(card, PANEL_FOLLOW_ID)?.cancel();
            followAnchor(index, drawnNow[i].card, drawnNow[i].anchor, clock);
          });
          layerRest = rectOf(layer);
          glideLayer(layer, layerNow, clock);
          shareLayerStart(layer, cardsInLayer);
        });
        refit.observe(layer, { attributes: true, attributeFilter: ["style"] });
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => requestAnimationFrame(() => refit.disconnect()));
        } else {
          window.setTimeout(() => refit.disconnect(), 50);
        }
      });

      // The panel's own slide is a CSS transition, which the browser starts
      // a frame or two after this one, later on open (the panel is drawn
      // first) than on close. Put that slide on this frame's time, the clock
      // every glide started here runs on, and keep it there: a refit that
      // lands later aims the drawing on the same clock (#958). The drawing
      // and the panel's edge leave together and stay together.
      const pinnedAt = document.timeline?.currentTime;
      if (pinnedAt != null) {
        scope.querySelectorAll<HTMLElement>(SYNC).forEach((node) => {
          (node.getAnimations?.() ?? []).forEach((anim) => {
            if (anim.playState !== "idle" && anim.id !== PANEL_GLIDE_ID) anim.startTime = pinnedAt;
          });
        });
        keepGlideThroughStalls(Number(pinnedAt));
      }

      if (reach >= 0.5) {
        scope.querySelectorAll<HTMLElement>(HOST).forEach((host) => {
          if (clipMarginWorks()) holdOpen(host, "overflowClipMargin", `${Math.ceil(reach)}px`);
          else holdOpen(host, "overflow", "visible");
        });
        scope.querySelectorAll<HTMLElement>(UNCLIP).forEach((row) => {
          if (row.scrollWidth <= row.clientWidth + 1 && row.scrollLeft === 0) {
            holdOpen(row, "overflow", "visible");
          }
        });
      }
    },
  };
}

/** A gap past this holds the glide back. */
const STALL_MS = 50;
/** The first frames carry the biggest steps, and the panel is put up in them: one missed frame is enough. */
const FIRST_STALL_MS = 25;
const FIRST_FRAMES = 2;
const FRAME_MS = 1000 / 60;
const guarded = new Set<number>();

/**
 * Everything that glides with a panel runs on one start time, the frame of the
 * press. Putting the panel up can hold that frame, or the next, past 100 ms on
 * a slow computer, and the glide's clock ran on under it: the page stood still,
 * then leapt most of its way (KAL-1054). A frame that came late now counts as
 * one frame, for every part alike, so they stay together. Survey's own glides
 * do the same (PdfjsViewerContainer, stallSafe). Safari is left alone: it draws
 * a slide while the page is busy, so setting it back would show as a hop, and
 * its first frames are held by installFirstFrames.
 */
export function keepGlideThroughStalls(startedAt: number) {
  if (typeof requestAnimationFrame !== "function" || guarded.has(startedAt) || isWebKit()) return;
  if (typeof document.getAnimations !== "function") return;
  guarded.add(startedAt);
  let start = startedAt;
  let last = startedAt;
  let seen = 0;
  const look = () => {
    const now = Number(document.timeline.currentTime);
    const late = now - last - FRAME_MS;
    last = now;
    seen += 1;
    if (late > (seen <= FIRST_FRAMES ? FIRST_STALL_MS : STALL_MS) - FRAME_MS) {
      for (const anim of document.getAnimations()) {
        if (anim.startTime != null && Math.abs(Number(anim.startTime) - start) < 0.5) anim.startTime = start + late;
      }
      start += late;
      followersLookNow();
    }
    if (now - start < MOTION_MS.panel) requestAnimationFrame(look);
    else guarded.delete(startedAt);
  };
  requestAnimationFrame(look);
}

/**
 * Makes `change` (a panel opening or closing) in one glide. `measured` is the
 * glide begun before React wrote anything (components/viewer/before-commit.tsx),
 * which costs nothing; without it the page is measured here.
 */
export function glidePanelChange(
  scope: HTMLElement | null | undefined,
  change: () => void,
  measured?: PanelGlide | null,
) {
  const glide = measured ?? beginPanelGlide(scope);
  change();
  glide?.play();
}

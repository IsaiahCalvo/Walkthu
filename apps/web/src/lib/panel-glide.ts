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
 *   can paint past its own edges.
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
import { canGlide } from "./layout-glide";
import { EASE_OUT, MOTION_MS } from "./motion";

export const PANEL_GLIDE_ID = "panel-glide";
export const PANEL_FOLLOW_ID = "panel-glide-follow";

const MOVE = '[data-panel-glide="move"]';
const CLIP = '[data-panel-glide="clip"]';
const LAYER = "[data-panel-glide-layer]";
const HOST = "[data-panel-glide-host]";
const UNCLIP = "[data-panel-glide-unclip]";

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

type Follower = { card: HTMLElement; anchor: HTMLElement };
type FollowState = { from: { left: number; top: number } };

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

/**
 * Glides `card` from `from` (where it was drawn) to `to`, both viewport
 * corners, against where its script places it now. Starts `elapsed` ms in.
 */
function animateFollow(card: HTMLElement, from: { left: number; top: number }, to: { left: number; top: number }, elapsed: number) {
  runningGlide(card, PANEL_FOLLOW_ID)?.cancel();
  const base = rectOf(card);
  const start = { x: from.left - base.left, y: from.top - base.top };
  const end = { x: to.left - base.left, y: to.top - base.top };
  if (Math.max(Math.abs(start.x), Math.abs(start.y), Math.abs(end.x), Math.abs(end.y)) < 0.5) {
    followStates.delete(card);
    return;
  }
  followStates.set(card, { from });
  const anim = card.animate(
    [{ translate: `${start.x}px ${start.y}px` }, { translate: `${end.x}px ${end.y}px` }],
    { duration: MOTION_MS.panel, easing: EASE_OUT, id: PANEL_FOLLOW_ID },
  );
  if (elapsed > 0) anim.currentTime = elapsed;
}

/**
 * The card's script placed it anew mid-glide (against its anchor's resting
 * place). Glide on from where it started to that place, from the same point
 * in time, so it lands there with its Node.
 */
export function rebasePanelGlideFollow(card: HTMLElement) {
  const anim = runningGlide(card, PANEL_FOLLOW_ID);
  const state = followStates.get(card);
  if (!anim || !state) return;
  const elapsed = Number(anim.currentTime ?? 0);
  anim.cancel();
  const placed = rectOf(card);
  animateFollow(card, state.from, { left: placed.left, top: placed.top }, elapsed);
}

function insetCss(inset: Insets) {
  return `inset(${inset.top}px ${inset.right}px ${inset.bottom}px ${inset.left}px)`;
}

function animate(node: HTMLElement, keyframes: Keyframe[]) {
  return node.animate(keyframes, {
    duration: MOTION_MS.panel,
    easing: EASE_OUT,
    id: PANEL_GLIDE_ID,
  });
}

/** Draws `layer` at `before` (viewport terms) and lets it glide to where it is now. */
function glideLayer(layer: HTMLElement, before: Rect) {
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
  animate(layer, [
    { translate: `${dx}px ${dy}px`, scale: `${k}` },
    { translate: "0px 0px", scale: "1" },
  ]);
}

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
  // Each card glides by its anchor's move: from where it was drawn to that
  // place plus the move. `anchorNow` is the anchor at rest (glides stopped).
  const glideFollower = (index: number, elapsed: number) => {
    const { card, anchor } = followed[index];
    const before = followBefore[index];
    runningGlide(card, PANEL_FOLLOW_ID)?.cancel();
    const from = centre(before.anchor);
    const to = centre(rectOf(anchor));
    animateFollow(
      card,
      { left: before.card.left, top: before.card.top },
      { left: before.card.left + to.x - from.x, top: before.card.top + to.y - from.y },
      elapsed,
    );
  };
  return {
    play() {
      // Measure the new layout at rest: a glide still playing would skew it.
      movers.forEach(stopPanelGlide);
      clips.forEach(stopPanelGlide);
      layers.forEach(stopPanelGlide);
      const moverAfter = movers.map(rectOf);
      followed.forEach((_, index) => glideFollower(index, 0));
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
        const inset = {
          top: before.top - after.top,
          right: after.right - before.right,
          bottom: after.bottom - before.bottom,
          left: before.left - after.left,
        };
        const largest = Math.max(...Object.values(inset).map(Math.abs));
        if (largest < 0.5) return;
        reach = Math.max(reach, largest);
        animate(node, [{ clipPath: insetCss(inset) }, { clipPath: "inset(0px 0px 0px 0px)" }]);
      });

      layers.forEach((layer, i) => {
        const before = layerBefore[i];
        glideLayer(layer, before);
        // The viewer refits the page to its new size in a ResizeObserver,
        // after this runs but before the frame is painted. Glide from the
        // same old place to wherever that refit puts the drawing. Only for
        // this frame: a later pan or zoom is the user's, not the panel's.
        if (typeof MutationObserver !== "function") return;
        const refit = new MutationObserver(() => {
          // Measure the cards' anchors at rest in the refit drawing first.
          stopPanelGlide(layer);
          followed.forEach(({ card, anchor }, index) => {
            if (!layer.contains(anchor)) return;
            const elapsed = Number(runningGlide(card, PANEL_FOLLOW_ID)?.currentTime ?? 0);
            glideFollower(index, elapsed);
          });
          glideLayer(layer, before);
        });
        refit.observe(layer, { attributes: true, attributeFilter: ["style"] });
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => requestAnimationFrame(() => refit.disconnect()));
        } else {
          window.setTimeout(() => refit.disconnect(), 50);
        }
      });

      if (reach >= 0.5) {
        scope.querySelectorAll<HTMLElement>(HOST).forEach((host) => {
          holdOpen(host, "overflowClipMargin", `${Math.ceil(reach)}px`);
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

/** Makes `change` (a panel opening or closing) in one glide. */
export function glidePanelChange(scope: HTMLElement | null | undefined, change: () => void) {
  const glide = beginPanelGlide(scope);
  change();
  glide?.play();
}

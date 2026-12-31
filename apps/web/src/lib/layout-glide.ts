/**
 * Glides for layout changes that React makes in one frame (owner 2026-12-02:
 * nothing jumps or shoves; SUITE-RULES Motion). The pattern is FLIP: read
 * where things are drawn before the change, let React commit the new layout,
 * then draw each thing back at its old spot with `translate` and let it slide
 * home. Only `translate` and `opacity` are ever animated, so nothing is laid
 * out twice.
 *
 * Every helper is a no-op under Reduce motion and where the browser has no
 * Web Animations (jsdom), so the change then lands at once, as before.
 */
import { EASE_IN, EASE_OUT, MOTION_MS, prefersReducedMotion } from "./motion";
import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";

export const GLIDE_ID = "layout-glide";
export const FADE_ID = "layout-fade";

export type Box = { left: number; top: number };

/** True where a glide can play: Web Animations exist and motion is wanted. */
export function canGlide(node: Element | null | undefined): node is HTMLElement {
  return (
    !!node &&
    typeof (node as HTMLElement).animate === "function" &&
    !prefersReducedMotion()
  );
}

/** Where a node is drawn now, a running glide included. */
export function boxOf(node: Element): Box {
  const rect = node.getBoundingClientRect();
  return { left: rect.left, top: rect.top };
}

/** Ends this helper's own glide and fade on a node, so it is measured at rest. */
export function stopGlide(node: Element) {
  (node as HTMLElement).getAnimations?.().forEach((anim) => {
    if (anim.id === GLIDE_ID || anim.id === FADE_ID) anim.cancel();
  });
}

/** stopGlide for a long list: one look at what is running, not one per row. */
export function stopGlides(nodes: readonly Element[]) {
  if (nodes.length === 0) return;
  if (typeof document.getAnimations !== "function") {
    nodes.forEach(stopGlide);
    return;
  }
  const running = document.getAnimations().filter((anim) => anim.id === GLIDE_ID || anim.id === FADE_ID);
  if (running.length === 0) return;
  const wanted = new Set(nodes);
  for (const anim of running) {
    const target = (anim.effect as KeyframeEffect | null)?.target;
    if (target && wanted.has(target)) anim.cancel();
  }
}

/** Draws `node` shifted by (dx, dy) and slides it home. */
export function glideBy(
  node: HTMLElement,
  dx: number,
  dy: number,
  duration: number = MOTION_MS.collapse,
): Animation | null {
  if (!canGlide(node)) return null;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
  return node.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }], {
    duration,
    easing: EASE_OUT,
    id: GLIDE_ID,
  });
}

/**
 * Like glideBy, but adds to any glide still running on `node` instead of
 * replacing it, so a second change mid-glide carries on from where the node
 * is drawn, with no snap.
 */
export function glideByAdding(
  node: HTMLElement,
  dx: number,
  dy: number,
  duration: number = MOTION_MS.collapse,
): Animation | null {
  if (!canGlide(node)) return null;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
  return node.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }], {
    duration,
    easing: EASE_OUT,
    id: GLIDE_ID,
    composite: "add",
  });
}

/**
 * Draws `node` back at `from` (viewport terms) and slides it to where it is
 * now. Read `node` at rest: end any glide on it first (stopGlide).
 */
export function glideFrom(
  node: HTMLElement,
  from: Box,
  duration: number = MOTION_MS.collapse,
): Animation | null {
  if (!canGlide(node)) return null;
  const to = boxOf(node);
  return glideBy(node, from.left - to.left, from.top - to.top, duration);
}

/** A new thing fades in where it lands. */
export function fadeIn(node: HTMLElement, duration: number = MOTION_MS.panel): Animation | null {
  if (!canGlide(node)) return null;
  return node.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration,
    easing: EASE_OUT,
    id: FADE_ID,
  });
}

/**
 * Keeps a thing React just removed on screen while it fades out: the removed
 * node itself (React leaves a removed subtree intact) goes back into `host`
 * as a lifeless copy laid where it was drawn (`at`, viewport terms), and is
 * dropped when the fade ends. It has no test ids, is hidden from assistive
 * tech, takes no focus or clicks, and never takes room from its neighbours.
 * `host` must be the node's offset parent (or share its box).
 */
export function playExitGhost(
  node: HTMLElement,
  host: HTMLElement,
  at: { left: number; top: number; width: number; height: number },
  duration: number = MOTION_MS.collapse,
  easing: string = EASE_IN,
): HTMLElement | null {
  if (!canGlide(host) || node.isConnected) return null;
  node.removeAttribute("data-testid");
  node.querySelectorAll("[data-testid]").forEach((el) => el.removeAttribute("data-testid"));
  node.removeAttribute("role");
  node.removeAttribute("aria-live");
  node.setAttribute("data-exit-ghost", "");
  node.setAttribute("aria-hidden", "true");
  node.setAttribute("inert", "");
  const hostRect = host.getBoundingClientRect();
  Object.assign(node.style, {
    position: "absolute",
    left: `${at.left - hostRect.left + host.scrollLeft - host.clientLeft}px`,
    top: `${at.top - hostRect.top + host.scrollTop - host.clientTop}px`,
    width: `${at.width}px`,
    height: `${at.height}px`,
    margin: "0px",
    pointerEvents: "none",
    zIndex: "1",
  });
  host.appendChild(node);
  const fade = node.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration,
    easing,
    fill: "forwards",
  });
  let done = false;
  const drop = () => {
    if (done) return;
    done = true;
    node.remove();
  };
  fade.onfinish = drop;
  fade.oncancel = drop;
  // A safety net: a tab in the background may never finish the fade.
  afterExit(drop, duration + 100);
  return node;
}

/** Drops every exit ghost still fading in `host` (a thing came back). */
export function dropExitGhosts(host: ParentNode | null | undefined) {
  host?.querySelectorAll(":scope > [data-exit-ghost]").forEach((ghost) => ghost.remove());
}

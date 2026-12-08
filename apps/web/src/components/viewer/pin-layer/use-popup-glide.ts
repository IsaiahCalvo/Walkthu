"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { canGlide, fadeIn } from "@/lib/layout-glide";
import { EASE_IN, EASE_OUT, MOTION_MS } from "@/lib/motion";

const REVEAL_ID = "popup-reveal";
const CORNER = 8;
const OUTSIDE = 24;

/**
 * The Node card never jumps between its sizes (owner 2026-12-02; SUITE-RULES
 * Motion). Giving a new Node its Tag, tapping +, opening Notes, Audio or
 * Media, or adding the first file swaps the card's body and makes it taller
 * in one frame, and Floating UI then moves it so its pin-facing edge stays by
 * the Node. Here:
 *
 *  - the taller or wider card opens from its old bounds to its new ones (a
 *    clip that folds away on --motion-panel), so the edge by the Node stays
 *    put and the far edges glide out; the pill's round ends turn into the
 *    card's corners on the same glide; when Floating UI moves the card a
 *    moment later the clip is re-aimed from the same old bounds, keeping its
 *    progress;
 *  - the new body fades in over the panel time;
 *  - the card fades in on the menu time when it opens, and when it closes it
 *    stays drawn, lifeless, while it fades out on the menu exit time.
 *
 * Nothing animates the card's width or height (SUITE-RULES Motion): both
 * change at once and the clip does the glide. Reduce motion, or no Web
 * Animations: the card changes at once. Give the returned ref to the card.
 */
export function usePopupGlide(stage: string, scale: number, portalRoot: HTMLElement | undefined) {
  const cardRef = useRef<HTMLElement | null>(null);
  const rootRef = useRef(portalRoot);
  useLayoutEffect(() => {
    rootRef.current = portalRoot;
  }, [portalRoot]);
  const setCardRef = useCallback((node: HTMLElement | null) => {
    if (node) cardRef.current = node;
  }, []);

  // The card's bounds as drawn before a stage change, read while React
  // renders the change (the DOM still shows the old stage).
  const committedStage = useRef(stage);
  const before = useRef<{ stage: string; from: string; rect: DOMRect } | null>(null);
  if (stage !== committedStage.current && before.current?.stage !== stage) {
    const card = cardRef.current;
    before.current = card && canGlide(card)
      ? { stage, from: committedStage.current, rect: card.getBoundingClientRect() }
      : null;
  }

  useLayoutEffect(() => {
    const card = cardRef.current;
    const changed = committedStage.current !== stage;
    committedStage.current = stage;
    const old = before.current;
    before.current = null;
    if (!changed || !card || !old || old.stage !== stage || !canGlide(card)) return;

    for (const child of Array.from(card.children) as HTMLElement[]) {
      if (child.tagName === "INPUT" || child.tagName.toLowerCase() === "svg") continue;
      fadeIn(child, MOTION_MS.panel);
    }

    const factor = scale > 0 ? scale : 1;
    let reveal: Animation | null = null;
    let aimed = { top: 0, right: 0, bottom: 0, left: 0 };
    // The pill is fully round: its corner is half its height.
    const corner = (cardStage: string, height: number) =>
      cardStage === "compact-pill" ? Math.round(height / 2 / factor) : CORNER;
    const aim = () => {
      const now = card.getBoundingClientRect();
      const next = {
        top: Math.max(0, old.rect.top - now.top) / factor,
        right: Math.max(0, now.right - old.rect.right) / factor,
        bottom: Math.max(0, now.bottom - old.rect.bottom) / factor,
        left: Math.max(0, old.rect.left - now.left) / factor,
      };
      const same = (Object.keys(next) as (keyof typeof next)[]).every(
        (side) => Math.abs(next[side] - aimed[side]) < 1,
      );
      if (reveal && same) return;
      const elapsed = reveal ? Number(reveal.currentTime ?? 0) : 0;
      reveal?.cancel();
      reveal = null;
      aimed = next;
      if (Object.values(next).every((inset) => inset < 0.5)) return;
      const { top, right, bottom, left } = next;
      // The open sides stay a little outside the box, so the arrow to the
      // Node and the shadow are never cut while it plays.
      const edge = (inset: number) => (inset >= 0.5 ? inset : -OUTSIDE);
      reveal = card.animate(
        [
          { clipPath: `inset(${edge(top)}px ${edge(right)}px ${edge(bottom)}px ${edge(left)}px round ${corner(old.from, old.rect.height)}px)` },
          { clipPath: `inset(-${OUTSIDE}px round ${corner(stage, now.height)}px)` },
        ],
        { duration: MOTION_MS.panel, easing: EASE_OUT, id: REVEAL_ID },
      );
      reveal.currentTime = elapsed;
    };
    aim();
    // Floating UI writes the card's new place into its style once it has
    // measured the new size; re-aim the clip then, before that frame paints.
    const watcher =
      typeof MutationObserver === "function" ? new MutationObserver(aim) : null;
    watcher?.observe(card, { attributes: true, attributeFilter: ["style"] });
    const stop = window.setTimeout(() => watcher?.disconnect(), MOTION_MS.panel);
    return () => {
      watcher?.disconnect();
      window.clearTimeout(stop);
    };
  }, [stage, scale]);

  // Open and close on the menu times.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (card) fadeIn(card, MOTION_MS.menu);
    return () => {
      const root = rootRef.current;
      if (!card || !root || !canGlide(root)) return;
      // React detaches the card after this cleanup; lay it back in the
      // popup layer (its own containing block, so its place is unchanged).
      queueMicrotask(() => playPopupExit(card, root));
    };
  }, []);

  return setCardRef;
}

/** The closed card, lifeless, fading out where it was drawn. */
export function playPopupExit(card: HTMLElement, root: HTMLElement) {
  if (card.isConnected || !root.isConnected) return;
  card.removeAttribute("data-testid");
  card.removeAttribute("data-pin-id");
  card.removeAttribute("data-popup-stage");
  card.querySelectorAll("[data-testid]").forEach((el) => el.removeAttribute("data-testid"));
  card.setAttribute("data-exit-ghost", "");
  card.setAttribute("aria-hidden", "true");
  card.setAttribute("inert", "");
  card.style.pointerEvents = "none";
  root.appendChild(card);
  const fade = card.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: MOTION_MS.menuExit,
    easing: EASE_IN,
    fill: "forwards",
  });
  let done = false;
  const drop = () => {
    if (done) return;
    done = true;
    card.remove();
  };
  fade.onfinish = drop;
  fade.oncancel = drop;
  window.setTimeout(drop, MOTION_MS.menuExit + 100);
}

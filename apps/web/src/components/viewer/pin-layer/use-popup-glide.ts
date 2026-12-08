"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { canGlide, fadeIn } from "@/lib/layout-glide";
import { EASE_IN, EASE_OUT, MOTION_MS } from "@/lib/motion";

const REVEAL_ID = "popup-reveal";
const FOLD_ID = "popup-fold";
const CORNER = 8;
// How far outside the card its clip sits on every side that is not moving.
// The card's shadow (--shadow-float: 0 18px 48px) paints 54px above, 72px to
// each side and 90px below; a closer clip cut it into a faint hard-edged box
// round the card for the whole glide (tester, PR 944 round 2; #959).
const OUTSIDE = 90;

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
 *  - a smaller card (clearing its title turns it back into the pill) is the
 *    same glide the other way: a lifeless copy of the old card stays drawn
 *    where it was and folds its clip from its old bounds to the new card's
 *    while it fades out, so the far edges glide in instead of snapping;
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
  const before = useRef<{ stage: string; from: string; rect: DOMRect; copy: HTMLElement } | null>(null);
  if (stage !== committedStage.current && before.current?.stage !== stage) {
    const card = cardRef.current;
    before.current = card && canGlide(card)
      ? {
          stage,
          from: committedStage.current,
          rect: card.getBoundingClientRect(),
          // Only drawn if the new card is smaller on some side.
          copy: card.cloneNode(true) as HTMLElement,
        }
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
    let fold: Animation | null = null;
    let folded = { top: 0, right: 0, bottom: 0, left: 0 };
    const ghost = rootRef.current && rootRef.current.isConnected ? lifeless(old.copy) : null;
    // The pill is fully round: its corner is half its height.
    const corner = (cardStage: string, height: number) =>
      cardStage === "compact-pill" ? Math.round(height / 2 / factor) : CORNER;
    // The old card's copy folds from its own bounds to the new card's.
    const aimFold = (now: DOMRect) => {
      if (!ghost) return;
      const next = {
        top: Math.max(0, now.top - old.rect.top) / factor,
        right: Math.max(0, old.rect.right - now.right) / factor,
        bottom: Math.max(0, old.rect.bottom - now.bottom) / factor,
        left: Math.max(0, now.left - old.rect.left) / factor,
      };
      const same = (Object.keys(next) as (keyof typeof next)[]).every(
        (side) => Math.abs(next[side] - folded[side]) < 1,
      );
      if (fold && same) return;
      const elapsed = fold ? Number(fold.currentTime ?? 0) : 0;
      fold?.cancel();
      fold = null;
      folded = next;
      if (Object.values(next).every((inset) => inset < 0.5)) {
        ghost.remove();
        return;
      }
      if (!ghost.isConnected) rootRef.current?.appendChild(ghost);
      const { top, right, bottom, left } = next;
      fold = ghost.animate(
        [
          { clipPath: `inset(-${OUTSIDE}px round ${corner(old.from, old.rect.height)}px)`, opacity: 1 },
          { clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round ${corner(stage, now.height)}px)`, opacity: 0 },
        ],
        { duration: MOTION_MS.panel, easing: EASE_OUT, id: FOLD_ID, fill: "forwards" },
      );
      fold.currentTime = elapsed;
      const done = fold;
      done.onfinish = () => {
        if (fold === done) ghost.remove();
      };
    };
    // On a grow the moving sides start at the old bounds, so the card's own
    // clip cut its shadow into a hard band the width of the pill (tester,
    // PR 960). While it glides the card draws no shadow; a lifeless,
    // empty copy of it, clipped the same way, sits just under it in a layer
    // whose drop-shadow is the card's shadow, so the shadow follows the
    // growing shape, round corners and all. Both stop on the same frame.
    const shadow = dropShadowOf(card, factor);
    let shade: { layer: HTMLElement; copy: HTMLElement; clip: Animation | null; ownShadow: string } | null = null;
    const endShade = () => {
      if (!shade) return;
      shade.clip?.cancel();
      card.style.boxShadow = shade.ownShadow;
      shade.layer.remove();
      shade = null;
    };
    const aimShade = (frames: Keyframe[], elapsed: number) => {
      const root = rootRef.current;
      if (!shadow || !root?.isConnected || !card.parentNode) return;
      if (!shade) {
        const layer = document.createElement("div");
        layer.setAttribute("aria-hidden", "true");
        layer.setAttribute("data-popup-shade", "");
        // No size of its own, so the filter only covers the copy and its
        // shadow, not the whole viewer; still the copy's containing block,
        // at the same corner as the card's.
        Object.assign(layer.style, {
          position: "absolute",
          left: "0",
          top: "0",
          width: "0",
          height: "0",
          overflow: "visible",
          zIndex: "10",
          pointerEvents: "none",
          filter: shadow,
        });
        const copy = lifeless(card.cloneNode(false) as HTMLElement);
        // Not the fold's ghost: nothing looks for this one.
        copy.removeAttribute("data-exit-ghost");
        layer.appendChild(copy);
        // Just under the card: before its portal node, on the same z-index.
        const host = card.parentNode.parentNode === root ? card.parentNode : card;
        if (host.parentNode === root) root.insertBefore(layer, host);
        else root.appendChild(layer);
        // Inline, not an animation: the card's only animation stays its clip.
        const ownShadow = card.style.boxShadow;
        card.style.boxShadow = "none";
        shade = { layer, copy, clip: null, ownShadow };
      }
      // Floating UI may have moved the card: the copy takes its place and size.
      shade.copy.style.cssText = card.style.cssText;
      Object.assign(shade.copy.style, {
        width: `${card.offsetWidth}px`,
        height: `${card.offsetHeight}px`,
        boxShadow: "none",
        pointerEvents: "none",
      });
      shade.clip?.cancel();
      shade.clip = shade.copy.animate(frames, { duration: MOTION_MS.panel, easing: EASE_OUT, fill: "forwards" });
      shade.clip.currentTime = elapsed;
      const done = reveal;
      if (done) {
        done.onfinish = () => {
          if (reveal === done) endShade();
        };
      }
    };
    const aim = () => {
      const now = card.getBoundingClientRect();
      aimFold(now);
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
      if (Object.values(next).every((inset) => inset < 0.5)) {
        endShade();
        return;
      }
      const { top, right, bottom, left } = next;
      // With no shade to draw the shadow, the sides that don't move stay
      // outside the box so the card's own shadow is never cut. With a shade
      // they sit on the card's edge, so its round corners show where a
      // moving side meets a still one (tester, PR 960 round 3).
      const out = shadow ? 0 : OUTSIDE;
      const edge = (inset: number) => (inset >= 0.5 ? inset : -out);
      const frames = [
        { clipPath: `inset(${edge(top)}px ${edge(right)}px ${edge(bottom)}px ${edge(left)}px round ${corner(old.from, old.rect.height)}px)` },
        { clipPath: `inset(${out ? `-${out}` : 0}px round ${corner(stage, now.height)}px)` },
      ];
      reveal = card.animate(frames, { duration: MOTION_MS.panel, easing: EASE_OUT, id: REVEAL_ID });
      reveal.currentTime = elapsed;
      aimShade(frames, elapsed);
    };
    aim();
    // Floating UI writes the card's new place into its style once it has
    // measured the new size; re-aim the clip then, before that frame paints.
    const watcher =
      typeof MutationObserver === "function" ? new MutationObserver(aim) : null;
    watcher?.observe(card, { attributes: true, attributeFilter: ["style"] });
    const stop = window.setTimeout(() => watcher?.disconnect(), MOTION_MS.panel);
    const drop = window.setTimeout(() => {
      ghost?.remove();
      endShade();
    }, MOTION_MS.panel + 100);
    return () => {
      watcher?.disconnect();
      window.clearTimeout(stop);
      window.clearTimeout(drop);
      ghost?.remove();
      endShade();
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

/**
 * The card's box-shadow as a drop-shadow filter in screen pixels (the card is
 * drawn at `factor`; the shade layer is not scaled). Null when it has none.
 * Exported for tests.
 */
export function dropShadowOf(card: HTMLElement, factor: number) {
  if (typeof getComputedStyle !== "function") return null;
  return dropShadowFromBoxShadow(getComputedStyle(card).boxShadow, factor);
}

export function dropShadowFromBoxShadow(boxShadow: string | null | undefined, factor = 1) {
  if (!boxShadow || boxShadow === "none") return null;
  // Split on the commas between shadows, not those inside a colour.
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < boxShadow.length; i += 1) {
    const ch = boxShadow[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push(boxShadow.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(boxShadow.slice(start));
  const filters: string[] = [];
  for (const part of parts) {
    if (/\binset\b/.test(part)) continue;
    const color = part.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)|#[0-9a-f]{3,8}\b/i)?.[0] ?? "";
    const lengths = (part.replace(color, "").match(/-?[\d.]+px|\b0\b/g) ?? []).map((n) => parseFloat(n));
    const [x = 0, y = 0, blur = 0] = lengths;
    // A ring (no offset, no blur, only spread) is the card's own edge, not a shadow.
    if (blur === 0 && x === 0 && y === 0) continue;
    const px = (n: number) => `${Math.round(n * factor * 100) / 100}px`;
    // drop-shadow's blur is a standard deviation, half a box-shadow's blur
    // radius: the same number would draw a cloud twice as wide.
    filters.push(`drop-shadow(${px(x)} ${px(y)} ${px(blur / 2)}${color ? ` ${color}` : ""})`);
  }
  return filters.length ? filters.join(" ") : null;
}

/** A card no one can reach, find in tests or read aloud: for drawing only. */
function lifeless(card: HTMLElement) {
  card.removeAttribute("data-testid");
  card.removeAttribute("data-pin-id");
  card.removeAttribute("data-popup-stage");
  card.removeAttribute("id");
  card.querySelectorAll("[data-testid]").forEach((el) => el.removeAttribute("data-testid"));
  card.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  card.setAttribute("data-exit-ghost", "");
  card.setAttribute("aria-hidden", "true");
  card.setAttribute("inert", "");
  card.style.pointerEvents = "none";
  return card;
}

/** The closed card, lifeless, fading out where it was drawn. */
export function playPopupExit(card: HTMLElement, root: HTMLElement) {
  if (card.isConnected || !root.isConnected) return;
  lifeless(card);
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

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
    // PR 960). While it glides the card draws no shadow and only its body is
    // clipped. The shadow is the card's own box-shadow on a lifeless, empty
    // shell under it whose box glides from the old bounds to the new ones,
    // corners included, so every frame is a real shadow under a real rounded
    // box, and at the end the shell is the card: nothing to hand off. The
    // shell is out of the page and can't be reached, so its size changing
    // moves nothing else (SUITE-RULES Motion: nothing jumps).
    const shadow = shadowOf(card, factor);
    let shell: { node: HTMLElement; glide: Animation | null; ownShadow: string } | null = null;
    const endShell = () => {
      if (!shell) return;
      shell.glide?.cancel();
      card.style.boxShadow = shell.ownShadow;
      shell.node.remove();
      shell = null;
    };
    const aimShell = (now: DOMRect, insets: { top: number; right: number; bottom: number; left: number }, elapsed: number) => {
      const root = rootRef.current;
      if (!shadow || !root?.isConnected || !card.parentNode) return;
      if (!shell) {
        const node = document.createElement("div");
        node.setAttribute("aria-hidden", "true");
        node.setAttribute("data-popup-shell", "");
        Object.assign(node.style, {
          position: "absolute",
          left: "0",
          top: "0",
          zIndex: "10",
          pointerEvents: "none",
          boxShadow: shadow,
        });
        // Just under the card: before its portal node, on the same z-index.
        const host = card.parentNode.parentNode === root ? card.parentNode : card;
        if (host.parentNode === root) root.insertBefore(node, host);
        else root.appendChild(node);
        // Inline, not an animation: the card's only animation stays its clip.
        const ownShadow = card.style.boxShadow;
        card.style.boxShadow = "none";
        shell = { node, glide: null, ownShadow };
      }
      // In the popup layer's own pixels (the card is drawn scaled; the shell
      // is not, so its shadow and corners are scaled to match).
      const base = root.getBoundingClientRect();
      const x = now.left - base.left - root.clientLeft;
      const y = now.top - base.top - root.clientTop;
      const box = (top: number, right: number, bottom: number, left: number, radius: number) => ({
        transform: `translate(${round(x + left * factor)}px, ${round(y + top * factor)}px)`,
        width: `${round(Math.max(0, now.width - (left + right) * factor))}px`,
        height: `${round(Math.max(0, now.height - (top + bottom) * factor))}px`,
        borderRadius: `${round(radius * factor)}px`,
      });
      shell.glide?.cancel();
      shell.glide = shell.node.animate(
        [
          box(insets.top, insets.right, insets.bottom, insets.left, corner(old.from, old.rect.height)),
          box(0, 0, 0, 0, corner(stage, now.height)),
        ],
        { duration: MOTION_MS.panel, easing: EASE_OUT, fill: "forwards" },
      );
      shell.glide.currentTime = elapsed;
      const done = reveal;
      if (done) {
        done.onfinish = () => {
          if (reveal === done) endShell();
        };
      }
    };
    // Walkthru #976: when the card flips to the Node's other side (the Node
    // near the top, so the card opens under it while the pill sat above), the
    // old and new bounds don't meet, and any clip between them is a hard line
    // across the leaving or the coming one, with its shadow cut to a box. So
    // a flip is one cross-fade on the same panel time instead: the old copy
    // fades out where it was and the new card fades in where it is, neither
    // clipped, each with its whole shadow.
    let crossed = false;
    const crossFade = () => {
      crossed = true;
      const shown = reveal ? Number(reveal.currentTime ?? 0) : 0;
      reveal?.cancel();
      reveal = null;
      endShell();
      const coming = card.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: MOTION_MS.panel,
        easing: EASE_OUT,
        id: REVEAL_ID,
      });
      coming.currentTime = shown;
      reveal = coming;
      if (!ghost) return;
      const gone = fold ? Number(fold.currentTime ?? 0) : 0;
      fold?.cancel();
      if (!ghost.isConnected) rootRef.current?.appendChild(ghost);
      const leaving = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: MOTION_MS.panel,
        easing: EASE_OUT,
        id: FOLD_ID,
        fill: "forwards",
      });
      leaving.currentTime = gone;
      fold = leaving;
      leaving.onfinish = () => ghost.remove();
    };
    const aim = () => {
      if (crossed) return;
      const now = card.getBoundingClientRect();
      if (apart(old.rect, now)) {
        crossFade();
        return;
      }
      aimFold(now);
      const next = {
        top: Math.max(0, old.rect.top - now.top) / factor,
        right: Math.max(0, now.right - old.rect.right) / factor,
        bottom: Math.max(0, now.bottom - old.rect.bottom) / factor,
        left: Math.max(0, old.rect.left - now.left) / factor,
      };
      // Insets that add up past the card (a flip cross-fades above, but a
      // re-aim can still land insets wider than the box) start from the edge
      // nearest the old bounds, at no size, so the clip and the shell grow
      // from the same line (tester, PR 960 round 6).
      fitInside(next, now.width / factor, now.height / factor);
      const same = (Object.keys(next) as (keyof typeof next)[]).every(
        (side) => Math.abs(next[side] - aimed[side]) < 1,
      );
      if (reveal && same) return;
      const elapsed = reveal ? Number(reveal.currentTime ?? 0) : 0;
      reveal?.cancel();
      reveal = null;
      aimed = next;
      if (Object.values(next).every((inset) => inset < 0.5)) {
        endShell();
        return;
      }
      const { top, right, bottom, left } = next;
      // With no shell to draw the shadow, the sides that don't move stay
      // outside the box so the card's own shadow is never cut. With a shell
      // they sit on the card's edge, so its round corners show where a
      // moving side meets a still one (tester, PR 960 round 3).
      const out = shadow ? 0 : OUTSIDE;
      const edge = (inset: number) => (inset >= 0.5 ? inset : -out);
      const frames: Keyframe[] = [
        { clipPath: `inset(${edge(top)}px ${edge(right)}px ${edge(bottom)}px ${edge(left)}px round ${corner(old.from, old.rect.height)}px)` },
        { clipPath: `inset(${out ? `-${out}` : 0}px round ${corner(stage, now.height)}px)` },
      ];
      if (shadow) {
        // Chrome can run a clip-path animation off the main thread, but the
        // shell's size animation always runs on it, so on a busy page the
        // body ran ahead of its shadow (tester, PR 960 at 72dc3a9). A custom
        // property can't run there, so it keeps the whole clip with the shell.
        frames[0][GLIDE_PIN] = "0";
        frames[1][GLIDE_PIN] = "1";
      }
      reveal = card.animate(frames, { duration: MOTION_MS.panel, easing: EASE_OUT, id: REVEAL_ID });
      reveal.currentTime = elapsed;
      aimShell(now, next, elapsed);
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
      // A busy page can run the reveal past this wall-clock time; the shell
      // then stays until the reveal's own end, or the card would show the
      // body with its shadow cut off (tester, PR 960 at 6e65e44, CPU 4x).
      if (reveal?.playState !== "running") endShell();
    }, MOTION_MS.panel + 100);
    return () => {
      watcher?.disconnect();
      window.clearTimeout(stop);
      window.clearTimeout(drop);
      ghost?.remove();
      endShell();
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

/** True when two boxes don't overlap: the card flipped sides. Exported for tests. */
export function apart(
  a: { top: number; right: number; bottom: number; left: number },
  b: { top: number; right: number; bottom: number; left: number },
) {
  return (
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) < 0.5 ||
    Math.min(a.right, b.right) - Math.max(a.left, b.left) < 0.5
  );
}

/** Keeps the card's clip on the main thread with the shell. Paints nothing. */
export const GLIDE_PIN = "--popup-glide-pin";
const round = (n: number) => Math.round(n * 100) / 100;

/** Trims a pair of insets that add up past the box, from the larger one. Exported for tests. */
export function fitInside(insets: { top: number; right: number; bottom: number; left: number }, width: number, height: number) {
  const trim = (a: "top" | "left", b: "bottom" | "right", size: number) => {
    const excess = insets[a] + insets[b] - size;
    if (excess <= 0) return;
    if (insets[a] >= insets[b]) insets[a] = Math.max(0, insets[a] - excess);
    else insets[b] = Math.max(0, insets[b] - excess);
  };
  trim("top", "bottom", height);
  trim("left", "right", width);
  return insets;
}

/**
 * The card's box-shadow in screen pixels (the card is drawn at `factor`; the
 * shell is not scaled). Null when it has none. Exported for tests.
 */
export function shadowOf(card: HTMLElement, factor: number) {
  if (typeof getComputedStyle !== "function") return null;
  return scaleBoxShadow(getComputedStyle(card).boxShadow, factor);
}

export function scaleBoxShadow(boxShadow: string | null | undefined, factor = 1) {
  if (!boxShadow || boxShadow === "none") return null;
  if (factor === 1) return boxShadow;
  return boxShadow.replace(/(-?\d*\.?\d+)px/g, (_, n: string) => `${round(parseFloat(n) * factor)}px`);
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

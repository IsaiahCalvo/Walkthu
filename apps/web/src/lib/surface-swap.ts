import { flushSync } from "react-dom";
import { prefersReducedMotion } from "./motion";

/**
 * Crossfades one content surface into another in place (Home's Walkthroughs,
 * Templates and Settings, and Settings' own sections), on --motion-panel, so
 * a switch never cuts (owner 2026-12-02; SUITE-RULES Motion). It uses the
 * browser's view transition: the old surface is held as a picture and fades
 * out while the new one, live, fades in over the same bounds. The rest of the
 * page (the sidebar, the tab strip) changes at once, as a state change does.
 * globals.css (html[data-surface-swap]) scopes the fade to the element that
 * carries [data-surface="<kind>"][data-surface-current].
 *
 * The page takes no clicks for the 200ms fade, so the outgoing surface is
 * already out of reach. Where the browser has no view transitions, or under
 * Reduce motion, the update runs at once and this returns false.
 */
type ViewTransitionLike = { finished: Promise<unknown> };
type DocumentWithTransitions = Document & {
  startViewTransition?: (update: () => void) => ViewTransitionLike;
};

let swapSeq = 0;

export function swapSurface(kind: string, update: () => void): boolean {
  const doc = typeof document === "undefined" ? null : (document as DocumentWithTransitions);
  if (!doc || typeof doc.startViewTransition !== "function" || prefersReducedMotion()) {
    update();
    return false;
  }
  const root = doc.documentElement;
  const seq = ++swapSeq;
  root.setAttribute("data-surface-swap", kind);
  const clear = () => {
    if (seq === swapSeq) root.removeAttribute("data-surface-swap");
  };
  try {
    const transition = doc.startViewTransition(() => {
      flushSync(update);
    });
    transition.finished.then(clear, clear);
    return true;
  } catch {
    clear();
    update();
    return false;
  }
}

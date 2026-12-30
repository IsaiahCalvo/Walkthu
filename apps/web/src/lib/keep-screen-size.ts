/**
 * Keeps things that stand on a page at one size on the screen while the plan
 * is zoomed: a comment's pin, the edge of the word you found. They divide by
 * `--page-box-scale`, which the plan sets once the zoom is over. Until then the
 * whole page grows by a transform, so a pin grew to six times its size and
 * snapped back. Here each gets the page's real scale at every step, before the
 * frame is drawn.
 */
const kept = new Set<HTMLElement>();
let observer: MutationObserver | null = null;

function sizeAll() {
  const scales = new Map<HTMLElement, number>();
  const writes: [HTMLElement, string][] = [];
  for (const element of kept) {
    const page = element.closest<HTMLElement>("[data-page-frame]");
    if (!page) continue;
    let scale = scales.get(page);
    if (scale === undefined) {
      scale = page.offsetWidth > 0 ? page.getBoundingClientRect().width / page.offsetWidth : 0;
      scales.set(page, scale);
    }
    // A page out of sight has no size.
    if (scale > 0) writes.push([element, String(Math.round(scale * 10_000) / 10_000)]);
  }
  // All read first, then all written: a write between two reads lays the plan out again.
  for (const [element, scale] of writes) {
    if (element.style.getPropertyValue("--page-box-scale") !== scale) element.style.setProperty("--page-box-scale", scale);
  }
}

function watch() {
  observer?.disconnect();
  if (kept.size === 0) {
    observer = null;
    return;
  }
  observer ??= new MutationObserver(sizeAll);
  const seen = new Set<Element>();
  for (const element of kept) {
    for (let node = element.parentElement; node && !seen.has(node); node = node.parentElement) {
      seen.add(node);
      observer.observe(node, { attributes: true, attributeFilter: ["style"] });
      if (node.matches('[data-testid="viewer-viewport"]')) break;
    }
  }
}

/** A React ref too: gives back the stop. */
export function keepScreenSize(element: HTMLElement | null): () => void {
  if (!element || typeof MutationObserver === "undefined") return () => {};
  kept.add(element);
  watch();
  return () => {
    kept.delete(element);
    element.style.removeProperty("--page-box-scale");
    watch();
  };
}

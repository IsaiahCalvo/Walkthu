/**
 * `document.querySelectorAll` for the bars and panels round the plan, kept
 * until the page's boxes change. A bar beside a picked mark asks for them in
 * every frame, and each search walks the whole page: with a long Home behind
 * a full plan that took several milliseconds a time.
 */
const found = new Map<string, Element[]>();
let changes: MutationObserver | null = null;

export function standingParts(selector: string): Element[] {
  if (typeof MutationObserver === "undefined") return Array.from(document.querySelectorAll(selector));
  if (!changes) {
    changes = new MutationObserver(() => found.clear());
    changes.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "data-viewer-occluder", "data-pinned-dock-shell", "data-page-pin-anchor", "data-testid"],
    });
  }
  // Changes made a moment ago, in this same turn, count too.
  if (changes.takeRecords().length > 0) found.clear();
  let parts = found.get(selector);
  if (!parts) {
    parts = Array.from(document.querySelectorAll(selector));
    found.set(selector, parts);
  }
  return parts;
}

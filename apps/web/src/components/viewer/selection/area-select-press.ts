/**
 * A press on a mark that was not picked picks it, and a drag from there draws
 * the selection box or the lasso: it never moves a mark that was not already
 * picked (Survey useSVGInteraction.js beginAreaSelectFromMark, KAL-987). The
 * marks and the box live in two layers of one page, so the page's box layer
 * registers here and the mark layer hands its press over.
 */
export type AreaSelectPress = Pick<
  PointerEvent,
  "pointerId" | "pointerType" | "clientX" | "clientY" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey"
>;

type AreaSelect = {
  /** False when this page can't draw a box now (a finger that pans, say). */
  begin: (press: AreaSelectPress) => boolean;
  cancel: () => void;
};

const pages = new WeakMap<Element, AreaSelect>();

export function registerAreaSelect(page: Element, area: AreaSelect): () => void {
  pages.set(page, area);
  return () => {
    if (pages.get(page) === area) pages.delete(page);
  };
}

function areaSelectFor(from: Element | null | undefined): AreaSelect | null {
  for (let node = from ?? null; node; node = node.parentElement) {
    const area = pages.get(node);
    if (area) return area;
  }
  return null;
}

export const beginAreaSelectFromMark = (from: Element | null | undefined, press: AreaSelectPress) =>
  areaSelectFor(from)?.begin(press) ?? false;

export const cancelAreaSelect = (from: Element | null | undefined) => areaSelectFor(from)?.cancel();

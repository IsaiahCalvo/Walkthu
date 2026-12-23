/**
 * A pick lives on one page, as in Survey: Shift on another page moves the pick
 * there, so nothing restyles or deletes a mark on a page nobody looks at.
 */

/** The Nodes and drawn marks on the page `element` sits on; null off a page. */
export function idsOnPageOf(element: Element | null | undefined): ReadonlySet<string> | null {
  const page = element?.closest("[data-page-key]");
  if (!page) return null;
  const ids = new Set<string>();
  for (const item of page.querySelectorAll("[data-pin-id], [data-annotation-id]")) {
    const id = item.getAttribute("data-pin-id") ?? item.getAttribute("data-annotation-id");
    if (id) ids.add(id);
  }
  return ids;
}

/** Is a mark or a Node picked on a page other than the one this mark is on? */
export function pickIsOnAnotherPage(annotationId: string, picked: Iterable<string>): boolean {
  const mark = Array.from(document.querySelectorAll("[data-annotation-id]")).find(
    (item) => item.getAttribute("data-annotation-id") === annotationId,
  );
  const here = idsOnPageOf(mark);
  if (!here) return false;
  for (const id of picked) if (!here.has(id)) return true;
  const viewer = mark?.closest('[data-testid="viewer-viewport"]') ?? document;
  return Array.from(viewer.querySelectorAll('[data-pin-id][data-selected="true"]')).some(
    (pin) => !here.has(pin.getAttribute("data-pin-id") ?? ""),
  );
}

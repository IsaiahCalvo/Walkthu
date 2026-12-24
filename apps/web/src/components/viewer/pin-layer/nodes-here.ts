/**
 * The Node a click opens. Nodes on the same spot share one place to click, so
 * a click on a stack whose Node is already picked opens the next one down,
 * then the top one again (#1086). A Node on its own is always itself.
 */
export function nodeForClick(pressedId: string, at: { x: number; y: number }): string {
  const here: HTMLElement[] = [];
  for (const el of document.elementsFromPoint?.(at.x, at.y) ?? []) {
    const node = el.closest<HTMLElement>("[data-pin-id]");
    if (node && !here.includes(node)) here.push(node);
  }
  const picked = here.findIndex((node) => node.dataset.selected === "true");
  if (here.length < 2 || picked < 0) return pressedId;
  return here[(picked + 1) % here.length].dataset.pinId ?? pressedId;
}

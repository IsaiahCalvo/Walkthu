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

/** How far past a Node's edge a finger or a pen still presses it, as Survey's marks take a finger 12px off. */
const TAP_REACH_PX = 12;

/**
 * The Node a finger meant when it came down on the page just beside one: a
 * Node is a 14px dot, too small to hit every time. The nearest one wins. A
 * mouse gets only the dot itself.
 */
export function nodeBesideTap(page: Element | null | undefined, at: { x: number; y: number }, pointerType: string): HTMLElement | null {
  if (pointerType === "mouse") return null;
  let best: HTMLElement | null = null;
  let reach = TAP_REACH_PX;
  for (const node of page?.querySelectorAll<HTMLElement>("[data-pin-id]") ?? []) {
    const box = node.getBoundingClientRect();
    if (!box.width) continue;
    const off = Math.hypot(at.x - (box.x + box.width / 2), at.y - (box.y + box.height / 2)) - box.width / 2;
    if (off > reach) continue;
    best = node;
    reach = off;
  }
  return best;
}

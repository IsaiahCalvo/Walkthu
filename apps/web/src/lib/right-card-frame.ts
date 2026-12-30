import { besideRightPanel, inFrontTab, viewerBounds } from "./keep-on-screen";
import { glideByAdding } from "./layout-glide";
import { MOTION_MS } from "./motion";

export type RightCardFrame = { top: number; right: number; bottom: number };

/**
 * The place of a card at the right of the page (Stamp, Signature), as
 * Survey's watchRightCardFrame: under the bars, and beside a side panel while
 * one is open, never over its rows. Tells `setFrame` now and after each
 * change; when a panel opens or closes the card glides over with it. The
 * pinned tools are kept clear in CSS (stamp-picker-card.css, Survey's
 * SelectionPropertiesPanel.css). Returns the undo.
 */
export function watchRightCardFrame(
  setFrame: (frame: RightCardFrame) => void,
  {
    bounds = viewerBounds,
    phone = false,
    card,
  }: { bounds?: () => ReturnType<typeof viewerBounds>; phone?: boolean; card?: () => Element | null } = {},
): () => void {
  let last: RightCardFrame | null = null;
  const place = () => {
    const area = bounds();
    const next = {
      top: area.top + 10,
      right: Math.max(0, window.innerWidth - (phone ? area.right : besideRightPanel(area))) + 10,
      bottom: Math.max(10, window.innerHeight - area.bottom + 10),
    };
    if (last && last.top === next.top && last.right === next.right && last.bottom === next.bottom) return;
    const moved = last ? next.right - last.right : 0;
    last = next;
    setFrame(next);
    const element = moved ? card?.() : null;
    if (element instanceof HTMLElement) glideByAdding(element, moved, 0, MOTION_MS.panel);
  };
  place();
  const watched = Array.from(
    document.querySelectorAll('[data-testid="viewer-viewport"], [data-testid="engine-right-room"], [data-testid="viewer-tool-subrow-slot"]'),
  ).filter(inFrontTab);
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
  watched.forEach((node) => observer?.observe(node));
  window.addEventListener("resize", place);
  return () => {
    observer?.disconnect();
    window.removeEventListener("resize", place);
  };
}

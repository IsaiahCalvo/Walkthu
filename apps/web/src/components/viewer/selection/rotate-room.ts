import {
  grabberSpotFree,
  resolveRotateAbove,
} from "@/vendor/survey-viewer/src/utils/rotateGrabberRoom.js";

type Point = { x: number; y: number };

/**
 * Does the phone's docked pick bar cover any part of a circle at this spot?
 * Survey's rule lets a pick bar pass, since the desk's bar moves out of the
 * grabber's way. The phone's bar never moves, so here it counts, also while
 * a drag hides it: it comes back to the same place.
 */
function phoneBarCovers(doc: Document, x: number, y: number, radius: number) {
  const bar = doc.querySelector('[data-selection-quick-bar][data-phone="true"]');
  const box = bar?.getBoundingClientRect();
  if (!box || box.width <= 0 || box.height <= 0) return false;
  return x + radius > box.left && x - radius < box.right && y + radius > box.top && y - radius < box.bottom;
}

/** Is this spot in sight and clear of the view's own bars? */
export function grabberRoom(doc: Document, viewer: Element) {
  return (x: number, y: number, radius: number) =>
    grabberSpotFree(doc, viewer, x, y, radius) &&
    // The settings strip lies over the view's top, where Survey's view starts
    // below its strip: a circle half under it is not in sight either.
    grabberSpotFree(doc, viewer, x, y - radius) &&
    !phoneBarCovers(doc, x, y, radius);
}

/** Survey's side for the turn grabber: below the frame, or above it while something covers that spot. */
export function rotateGoesAbove(handle: HTMLElement, centre: Point, isAbove: boolean) {
  const doc = handle.ownerDocument;
  const viewer = handle.closest('[data-testid="viewer-viewport"]');
  if (!viewer) return isAbove;
  const box = handle.getBoundingClientRect();
  return resolveRotateAbove({
    isAbove,
    current: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
    centre,
    radius: box.height / 2,
    spotFree: grabberRoom(doc, viewer),
  });
}

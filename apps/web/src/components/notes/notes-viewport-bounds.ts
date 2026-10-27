/** Visual viewport bounds in the same coordinates as getBoundingClientRect. */
export function notesViewportBounds(view: Window) {
  const viewport = view.visualViewport;
  // iPad Safari can include the keyboard pan in both scrollY and offsetTop.
  const left = viewport && Number.isFinite(viewport.pageLeft) ? viewport.pageLeft - view.scrollX : viewport?.offsetLeft ?? 0;
  const top = viewport && Number.isFinite(viewport.pageTop) ? viewport.pageTop - view.scrollY : viewport?.offsetTop ?? 0;
  return { left, top, right: left + (viewport?.width ?? view.innerWidth), bottom: top + (viewport?.height ?? view.innerHeight) };
}

// The frame index.html paints before the app's code runs (#954). public/
// boot-frame.js marks <html data-boot-frame="shell"> for a signed-in Home or
// walk; the frame sits behind #root until the app marks data-frame-ready.

/** True when index.html is showing its frame for this page load. */
export function bootFrameShown(doc: Document = document): boolean {
  const root = doc.documentElement;
  return root.getAttribute("data-boot-frame") === "shell" && !root.hasAttribute("data-frame-ready");
}

/**
 * The app's own frame is up: index.html's frame goes. Called in a layout
 * effect, so both change in the same paint and nothing shows in between.
 */
export function markFrameReady(doc: Document = document): void {
  doc.documentElement.setAttribute("data-frame-ready", "");
  doc.dispatchEvent(new Event(FRAME_READY_EVENT));
}

const FRAME_READY_EVENT = "walkthru:frame-ready";

/** Calls back when the app's own frame comes up. Returns the way to stop. */
export function onFrameReady(done: () => void, doc: Document = document): () => void {
  doc.addEventListener(FRAME_READY_EVENT, done);
  return () => doc.removeEventListener(FRAME_READY_EVENT, done);
}


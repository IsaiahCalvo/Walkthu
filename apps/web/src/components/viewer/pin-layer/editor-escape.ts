/**
 * True when Escape was already handled by something that wants it, so a Node card or panel should leave it alone.
 *
 * ProseMirror (the notes editor) calls preventDefault on every Escape typed in it, only to stop the browser's own
 * reaction, not because it did anything with the key. Read as "handled", that kept the Node card open while the
 * cursor was in its notes (#717). An Escape from the editor itself still closes the card; one from a field inside
 * the notes (an image's width, a video link) keeps its own meaning.
 */
export function escapeAlreadyHandled(event: KeyboardEvent): boolean {
  if (!event.defaultPrevented) return false;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return true;
  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  return !target.closest(".ProseMirror[contenteditable='true']");
}

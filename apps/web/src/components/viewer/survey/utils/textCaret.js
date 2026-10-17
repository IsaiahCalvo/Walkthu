// Caret placement copied from Survey/src/components/TextEditOverlay.jsx.
export function caretRangeAt(el, point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  try {
    let range = null;
    if (typeof document.caretRangeFromPoint === 'function') {
      range = document.caretRangeFromPoint(point.x, point.y);
    } else if (typeof document.caretPositionFromPoint === 'function') {
      const position = document.caretPositionFromPoint(point.x, point.y);
      if (position?.offsetNode) {
        range = document.createRange();
        range.setStart(position.offsetNode, position.offset);
      }
    }
    if (!range || !el.contains(range.startContainer)) {
      // The native APIs hit-test the whole page, so anything painted above the
      // editor answers instead of us — notably the pdf.js text layer, which owns
      // pointer events under Text Select. Fall back to measuring our own glyphs,
      // which no stacking context can interfere with.
      return caretRangeByGeometry(el, point);
    }
    range.collapse(true);
    return range;
  } catch {
    return null;
  }
}
const CARET_SCAN_CHAR_LIMIT = 2000;
function caretRangeByGeometry(el, point) {
  const doc = el.ownerDocument;
  if (!doc?.createTreeWalker) return null;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const probe = doc.createRange();
  let scanned = 0;
  let best = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.length || 0;
    scanned += length;
    if (scanned > CARET_SCAN_CHAR_LIMIT) return null;
    for (let offset = 0; offset <= length; offset += 1) {
      probe.setStart(node, offset);
      probe.collapse(true);
      const rect = probe.getBoundingClientRect();
      if (rect.height <= 0) continue;
      // Vertical distance dominates so a click always lands on the clicked LINE
      // first, then on the nearest character boundary within it.
      const dy = point.y < rect.top ? rect.top - point.y
        : point.y > rect.bottom ? point.y - rect.bottom : 0;
      const distance = dy * 10000 + Math.abs(point.x - rect.left);
      if (!best || distance < best.distance) best = { node, offset, distance };
    }
  }
  if (!best) return null;
  const range = doc.createRange();
  range.setStart(best.node, best.offset);
  range.collapse(true);
  return range;
}
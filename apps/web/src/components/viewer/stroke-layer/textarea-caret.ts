/** Longest text walked letter by letter to place a caret. */
const SCAN_LIMIT = 2000;

const COPIED = [
  "boxSizing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing",
  "textAlign", "whiteSpace", "overflowWrap", "wordBreak", "tabSize",
] as const;

/**
 * The letter gap in a text field nearest a point on screen, or null when the
 * point is off the field. Survey opens a text box with the caret between the
 * letters you double-clicked (TextEditOverlay caretRangeByGeometry). A browser
 * won't say where a textarea's letters are, so a hidden copy is measured.
 * `turnDeg` is how far the field is turned on the page.
 */
export function textareaCaretAt(area: HTMLTextAreaElement, clientX: number, clientY: number, turnDeg = 0): number | null {
  const words = area.value;
  const width = area.offsetWidth;
  const height = area.offsetHeight;
  const box = area.getBoundingClientRect();
  if (!words || words.length > SCAN_LIMIT || !(width > 0 && height > 0 && box.width > 0)) return null;

  // The point in the field's own layout pixels: undo the page's zoom and the turn.
  const turn = (turnDeg * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const scale = box.width / (width * Math.abs(cos) + height * Math.abs(sin));
  const dx = (clientX - (box.left + box.right) / 2) / scale;
  const dy = (clientY - (box.top + box.bottom) / 2) / scale;
  const x = dx * cos + dy * sin + width / 2;
  const y = dy * cos - dx * sin + height / 2;
  if (x < 0 || x > width || y < 0 || y > height) return null;

  const copy = document.createElement("div");
  const from = getComputedStyle(area);
  for (const name of COPIED) copy.style[name] = from[name];
  Object.assign(copy.style, {
    position: "fixed", left: "0", top: "0", width: `${width}px`, height: `${height}px`,
    borderStyle: "solid", visibility: "hidden", pointerEvents: "none",
  });
  copy.setAttribute("aria-hidden", "true");
  copy.textContent = words;
  document.body.append(copy);
  try {
    const text = copy.firstChild!;
    const origin = copy.getBoundingClientRect();
    const range = document.createRange();
    let best: { offset: number; distance: number } | null = null;
    for (let offset = 0; offset <= words.length; offset += 1) {
      range.setStart(text, offset);
      range.collapse(true);
      const at = range.getBoundingClientRect();
      if (!(at.height > 0)) continue;
      const top = at.top - origin.top - area.scrollTop;
      // The line first, then the nearest gap on it.
      const off = y < top ? top - y : Math.max(0, y - top - at.height);
      const distance = off * 10_000 + Math.abs(x - (at.left - origin.left));
      if (!best || distance < best.distance) best = { offset, distance };
    }
    return best?.offset ?? null;
  } catch {
    return null;
  } finally {
    copy.remove();
  }
}

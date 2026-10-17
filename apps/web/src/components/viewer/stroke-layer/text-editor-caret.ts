import { caretRangeAt } from "../survey/utils/textCaret";
import type { StrokePoint } from "./stroke-path";

// The host keeps a native textarea; a temporary glyph mirror lets Survey's
// geometry-based caret placement use the same font, wrapping and page transform.
export function placeTextEditorCaret(
  input: HTMLTextAreaElement,
  point: StrokePoint | undefined,
  width: number,
  height: number,
) {
  if (!point) return false;
  const svg = input.closest("svg"),
    matrix = svg?.getScreenCTM?.();
  if (!svg || !matrix || !svg.createSVGPoint) return false;
  const anchor = svg.createSVGPoint();
  anchor.x = point.xPct * width;
  anchor.y = point.yPct * height;
  const client = anchor.matrixTransform(matrix);
  const rect = input.getBoundingClientRect();
  if (
    client.x < rect.left ||
    client.x > rect.right ||
    client.y < rect.top ||
    client.y > rect.bottom
  )
    return false;
  const parent = input.parentElement;
  if (!parent) return false;
  const probe = document.createElement("div"),
    style = getComputedStyle(input);
  Object.assign(probe.style, {
    position: "absolute",
    left: `${input.offsetLeft}px`,
    top: `${input.offsetTop}px`,
    width: `${input.clientWidth}px`,
    height: "auto",
    visibility: "hidden",
    pointerEvents: "none",
    whiteSpace: "pre-wrap",
    wordWrap: "break-word",
    wordBreak: "break-all",
    padding: 0,
    margin: 0,
    border: 0,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    fontKerning: style.fontKerning,
    fontVariantLigatures: style.fontVariantLigatures,
    textRendering: style.textRendering,
    textAlign: style.textAlign,
  });
  probe.textContent = input.value;
  parent.appendChild(probe);
  try {
    const range = caretRangeAt(probe, client);
    if (!range) return false;
    input.setSelectionRange(range.startOffset, range.startOffset);
    return true;
  } finally {
    probe.remove();
  }
}

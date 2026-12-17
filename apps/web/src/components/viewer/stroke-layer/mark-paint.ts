import type { AnnotationStroke } from "@/app/actions/annotation-actions";

// A look change made outside the stroke layer (the phone app's strip for a
// picked mark, KAL-953) is sent as a whole stroke built from what that side
// last read. The mark may have moved, turned or been retyped on the page
// since, so only the look is taken from it: colour, width, opacity, line
// style, fill, line ends and the words' size and format. Where the look's
// stroke has none of one (a fill set to None), the mark loses it too.

const TOP_KEYS = ["color", "opacity", "widthPx", "lineStyle"] as const;
const SHAPE_KEYS = ["fillColor", "fillOpacity", "arrowheadStyle", "startArrowheadStyle"] as const;
const TEXT_KEYS = ["fontSizePx", "format"] as const;

function takeKeys<T extends object>(onto: T, from: object, keys: readonly string[]): T {
  const next = { ...onto } as Record<string, unknown>;
  const source = from as Record<string, unknown>;
  for (const key of keys) {
    if (source[key] === undefined) delete next[key];
    else next[key] = source[key];
  }
  return next as T;
}

/** `current` with the look of `look`, and everything else (place, words, shape, lock, group, layer) its own. */
export function mergeMarkPaint(current: AnnotationStroke, look: AnnotationStroke): AnnotationStroke {
  // A cloud's scallops are its shape, not a line style the strip sets.
  const keepCloud = current.lineStyle === "cloud";
  let next = takeKeys(current, look, keepCloud ? TOP_KEYS.filter((key) => key !== "lineStyle") : TOP_KEYS);
  // Width and colour are always there; a look without them leaves the mark's own.
  if (typeof look.color !== "string") next.color = current.color;
  if (typeof look.widthPx !== "number") next.widthPx = current.widthPx;
  if (typeof look.opacity !== "number") next.opacity = current.opacity;
  if (current.shape && look.shape && current.shape.kind === look.shape.kind) {
    next = { ...next, shape: takeKeys(current.shape, look.shape, SHAPE_KEYS) };
  }
  if (current.text && look.text && current.text.kind === look.text.kind) {
    const text = takeKeys(current.text, look.text, TEXT_KEYS);
    if (typeof look.text.fontSizePx !== "number") text.fontSizePx = current.text.fontSizePx;
    next = { ...next, text };
  }
  return next;
}

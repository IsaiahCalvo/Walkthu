// Survey's quick tools use PDF points. The viewers store widths in CSS pixels
// at 96 dpi. Change defaults only for new strokes, never imported marks.
const pixels = (pt: number) => Number((pt * 96 / 72).toFixed(3));
export const annotationDefaults = {
  pen: { color: "#ff0000", widthPx: pixels(3), opacity: 1 },
  highlighter: { color: "#ffff00", widthPx: pixels(20), opacity: 0.5 },
  shape: { color: "#ff0000", widthPx: pixels(2), opacity: 1 },
} as const;

import { annotationTools } from "./annotationTools";

// New strokes use CSS pixels at 96 dpi. Imported strokes retain their own units.
function style(tool: typeof annotationTools.pen) {
  return {
    color: tool.strokeColor,
    widthPx: Number((tool.strokeWidth * 96 / 72).toFixed(3)),
    opacity: tool.strokeOpacity / 100,
  };
}

export const annotationDefaults = {
  pen: style(annotationTools.pen),
  highlighter: style(annotationTools.highlighter),
  shape: style(annotationTools.line),
  text: { color: "#000000", fontSizePx: 21.333 },
  cloud: style(annotationTools.cloud),
};

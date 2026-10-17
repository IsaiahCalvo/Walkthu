// Selected-text sizing helpers copied from Survey/src/utils/selectedTextFormatting.js.
import {placeResizedCalloutBox} from './calloutGeometry';
export const TEXT_BOX_PADDING = 6;
export function fittedTextBoxHeight({ text, width, height, padY, font, measure }) {
  if (typeof measure !== 'function') return null;
  const innerWidth = Math.max(0, Number(width) - 2 * TEXT_BOX_PADDING);
  const natural = Number(measure({ text: String(text ?? ''), innerWidth, ...font }));
  if (!Number.isFinite(natural) || natural <= 0) return null;
  const oneLine = (Number(font?.fontSize) || 0) * (Number(font?.lineHeight) || 1);
  const needed = Math.max(natural, oneLine) + 2 * padY;
  const current = Number(height) || 0;
  return Math.abs(needed - current) > 0.5 ? needed : null;
}
const calloutFont = (style) => ({
  fontSize: Number(style?.fontSize) || 12,
  fontFamily: style?.fontFamily || 'Arial',
  fontWeight: style?.bold ? 'bold' : 'normal',
  fontStyle: style?.italic ? 'italic' : 'normal',
  // The callout renderer's line step: (lineHeight || 1) x 1.13.
  lineHeight: (Number(style?.lineHeight) || 1) * 1.13,
  // buildCalloutTextContentStyle turns kerning and ligatures off.
  plainGlyphs: true,
});
function calloutBoxInPageUnits(callout, W, H) {
  return {
    left: (callout.textBoxPosition?.x ?? callout.textBox?.x ?? 0) * W,
    top: (callout.textBoxPosition?.y ?? callout.textBox?.y ?? 0) * H,
    width: Math.max(18, (callout.textBoxWidth ?? callout.textBox?.width ?? 0.1) * W),
    height: (callout.textBoxHeight ?? callout.textBox?.height ?? 0.05) * H,
    knee: callout.knee ? { x: callout.knee.x * W, y: callout.knee.y * H } : null,
    arrowTip: callout.arrowTip ? { x: callout.arrowTip.x * W, y: callout.arrowTip.y * H } : null,
  };
}
export function refitCalloutToText(callout, pageSize, measure, { before = null } = {}) {
  const W = Number(pageSize?.width);
  const H = Number(pageSize?.height);
  if (!callout || !(W > 0) || !(H > 0) || typeof measure !== 'function') return callout;
  const font = calloutFont(callout.style);
  const box = calloutBoxInPageUnits(callout, W, H);
  const text = String(callout.text ?? '');

  let width = box.width;
  const widest = Number(measure({ query: 'widestWord', text, ...font }));
  if (Number.isFinite(widest) && widest > 0) {
    // +1: a word measured at exactly the inner width may still wrap.
    const wordWidth = widest + 2 * TEXT_BOX_PADDING + 1;
    if (wordWidth > width + 0.5) width = Math.min(wordWidth, Math.max(width, W));
  }
  const fitted = fittedTextBoxHeight({ text, width, height: box.height, padY: 0, font, measure });
  const height = fitted ?? box.height;
  const beforeFontSize = Number(before?.style?.fontSize) || font.fontSize;
  if (fitted == null && width === box.width && beforeFontSize === font.fontSize) return callout;

  const pos = placeResizedCalloutBox({
    box,
    fontSize: beforeFontSize,
    next: { width, height, fontSize: font.fontSize },
    knee: box.knee,
    arrowTip: box.arrowTip,
    page: { width: W, height: H },
  });
  const moved = Math.abs(pos.left - box.left) > 1e-6 || Math.abs(pos.top - box.top) > 1e-6;
  if (fitted == null && width === box.width && !moved) return callout;
  const next = { ...callout };
  if (fitted != null) next.textBoxHeight = height / H;
  if (width !== box.width) next.textBoxWidth = width / W;
  if (moved) next.textBoxPosition = { x: pos.left / W, y: pos.top / H };
  return next;
}
export function measureTextLayoutHeight({
  text, innerWidth, fontSize, fontFamily, fontWeight, fontStyle, lineHeight, plainGlyphs = false, query = null,
}) {
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, {
    position: 'absolute',
    left: '-100000px',
    top: '0',
    visibility: 'hidden',
    pointerEvents: 'none',
    width: `${Math.max(0, innerWidth)}px`,
    minHeight: '1em',
    fontSize: `${fontSize}px`,
    // Single-name fonts only (Fabric measurement contract, CLAUDE.md).
    fontFamily: String(fontFamily || 'Arial').split(',')[0].trim().replace(/^['"]|['"]$/g, '') || 'Arial',
    fontWeight: String(fontWeight || 'normal'),
    fontStyle: fontStyle || 'normal',
    lineHeight: String(lineHeight),
    ...(plainGlyphs ? {
      fontKerning: 'none',
      fontVariantLigatures: 'none',
      textRendering: 'geometricPrecision',
    } : {}),
    whiteSpace: 'pre-wrap',
    wordWrap: 'break-word',
    wordBreak: 'break-all',
    boxSizing: 'border-box',
    padding: '0',
    margin: '0',
  });
  if (query === 'widestWord') {
    Object.assign(el.style, { width: 'auto', whiteSpace: 'pre', display: 'inline-block', minHeight: '0' });
    document.body.appendChild(el);
    try {
      return String(text ?? '').split(/\s+/).reduce((widest, word) => {
        if (!word) return widest;
        el.textContent = word;
        // Layout units (like scrollHeight), immune to any page zoom transform.
        return Math.max(widest, el.scrollWidth);
      }, 0);
    } finally {
      el.remove();
    }
  }
  el.textContent = text;
  document.body.appendChild(el);
  try {
    return el.scrollHeight;
  } finally {
    el.remove();
  }
}
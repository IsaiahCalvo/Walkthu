// Ported verbatim from Survey/src/utils/svgAnnotationRenderers.jsx.
export const buildPlainTextContentStyle = ({
  innerWidth,
  innerDisplayHeight,
  fontSize,
  fontFamily,
  fontWeight,
  fontStyle,
  color,
  textAlign,
  verticalAlign,
  underline,
  linethrough,
  lineHeight,
}) => ({
  width: innerWidth,
  height: innerDisplayHeight,
  fontSize: `${fontSize}px`,
  fontFamily: fontFamily || 'sans-serif',
  fontWeight: fontWeight || 'normal',
  fontStyle: fontStyle || 'normal',
  color: color || '#000',
  textAlign: textAlign || 'left',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: (() => {
    const v = verticalAlign || 'top';
    return v === 'middle' ? 'center' : v === 'bottom' ? 'flex-end' : 'flex-start';
  })(),
  textDecoration: [
    underline ? 'underline' : null,
    linethrough ? 'line-through' : null,
  ].filter(Boolean).join(' ') || 'none',
  lineHeight: (lineHeight || 1.16) * 1.13,
  overflow: 'hidden',
  wordWrap: 'break-word',
  wordBreak: 'break-all',
  whiteSpace: 'pre-wrap',
  padding: 0,
});
export const buildCalloutTextContentStyle = ({
  innerWidth,
  boxHeightWithDescenders,
  textAlign,
  fontSize,
  fontFamily,
  fontWeight,
  fontStyle,
  underline,
  linethrough,
  color,
  lineHeight,
}) => ({
  width: Math.max(0, innerWidth),
  height: Math.max(0, boxHeightWithDescenders),
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  textAlign: textAlign || 'left',
  fontKerning: 'none',
  textRendering: 'geometricPrecision',
  fontVariantLigatures: 'none',
  fontSize: `${fontSize || 12}px`,
  fontFamily,
  // UX (2026-07-17): bold/italic/underline/strikethrough now RENDER on the
  // committed callout, matching buildPlainTextContentStyle. The toolbar
  // toggles stored these flags all along but the view dropped them, so text
  // visibly lost its styling the moment the user left edit mode.
  fontWeight: fontWeight || 'normal',
  fontStyle: fontStyle || 'normal',
  textDecoration: [
    underline ? 'underline' : null,
    linethrough ? 'line-through' : null,
  ].filter(Boolean).join(' ') || 'none',
  color: color || '#000',
  overflow: 'hidden',
  wordWrap: 'break-word',
  wordBreak: 'break-all',
  whiteSpace: 'pre-wrap',
  boxSizing: 'border-box',
  padding: 0,
  lineHeight: (lineHeight || 1) * 1.13,
});

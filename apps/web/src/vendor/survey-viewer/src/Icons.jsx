// Walkthru stand-in for Survey's src/Icons.jsx (KAL-990): the glyphs that
// Survey's pinned tools dock, Bookmarks panel and Layers panel name. The tools
// are Survey's own svg files, which Walkthru keeps in public/survey-icons/tools;
// the rest are Survey's paths. Walkthru's own file, never synced.
import { SuiteIcon, suiteGlyph } from '@/components/ui/suite-icon';
import { toolIconMask } from '@/components/viewer/survey-tool-icons';
import {
  iconAlignLeft,
  iconAlignCenter,
  iconAlignRight,
  iconAlignTop,
  iconAlignMiddle,
  iconAlignBottom,
  iconArrowEndsNone,
  iconEraserModeFull,
  iconEraserModePartial,
  iconFormatBold,
  iconFormatItalic,
  iconFormatUnderline,
  iconFormatStrikethrough,
  iconHatchDiagonal,
  iconHatchBackDiagonal,
  iconHatchCross,
  iconHatchHorizontal,
  iconHatchVertical,
  iconHatchGrid,
  iconLineSampleSolid,
  iconLineSampleDashed,
  iconLineSampleLongDash,
  iconLineSampleDashDot,
  iconLineSampleDotted,
  iconLineSampleCloud,
  iconMoveRight,
  iconMoveHorizontal,
  iconPolylineCurve,
  iconOpenDrawer,
  iconInfoCircle,
  iconRetry,
  iconFitPage,
  iconFitWidth,
  iconFitHeight,
  iconMinus,
  iconPagePin,
  iconLassoInside,
  iconLassoTouching,
  iconLassoLine,
  iconRuler,
  iconPause,
  iconPlay,
  iconStop,
  iconVideo,
} from '@/vendor/survey-look/suiteIcons';

// The phone drawers' icons (KAL-1064), each in its own box.
const SUITE = {
  infoCircle: iconInfoCircle,
  fitPage: iconFitPage,
  fitWidth: iconFitWidth,
  fitHeight: iconFitHeight,
  minus: iconMinus,
  pagePin: iconPagePin,
  lassoInside: iconLassoInside,
  lassoTouching: iconLassoTouching,
  lassoLine: iconLassoLine,
  ruler: iconRuler,
  pause: iconPause,
  play: iconPlay,
  stop: iconStop,
  video: iconVideo,
  alignLeft: iconAlignLeft,
  alignCenter: iconAlignCenter,
  alignRight: iconAlignRight,
  alignTop: iconAlignTop,
  alignMiddle: iconAlignMiddle,
  alignBottom: iconAlignBottom,
  arrowEndsNone: iconArrowEndsNone,
  eraserModeFull: iconEraserModeFull,
  eraserModePartial: iconEraserModePartial,
  formatBold: iconFormatBold,
  formatItalic: iconFormatItalic,
  formatUnderline: iconFormatUnderline,
  formatStrikethrough: iconFormatStrikethrough,
  hatchDiagonal: iconHatchDiagonal,
  hatchBackDiagonal: iconHatchBackDiagonal,
  hatchCross: iconHatchCross,
  hatchHorizontal: iconHatchHorizontal,
  hatchVertical: iconHatchVertical,
  hatchGrid: iconHatchGrid,
  lineSampleSolid: iconLineSampleSolid,
  lineSampleDashed: iconLineSampleDashed,
  lineSampleLongDash: iconLineSampleLongDash,
  lineSampleDashDot: iconLineSampleDashDot,
  lineSampleDotted: iconLineSampleDotted,
  lineSampleCloud: iconLineSampleCloud,
  moveRight: iconMoveRight,
  moveHorizontal: iconMoveHorizontal,
  polylineCurve: iconPolylineCurve,
};

const TOOL_FILES = {
  pen: 'pen',
  highlighter: 'highlighter',
  eraser: 'eraser',
  rect: 'rect',
  ellipse: 'ellipse',
  polygon: 'polygon',
  shapeCloud: 'cloud',
  polyline: 'polyline',
  line: 'line',
  arrow: 'arrow',
  textBox: 'text-box',
  textRemoveTool: 'text-remove',
  textRedactTool: 'text-redact',
  areaRedactTool: 'area-redact',
  audioNote: 'audio-note',
  signature: 'signature',
  hyperlink: 'hyperlink',
  callout: 'callout',
  image: 'image',
  stamp: 'stamp',
  textHighlight: 'highlight-text',
  measureLength: 'measure-length',
  measureArea: 'measure-area',
  measurePerimeter: 'measure-perimeter',
  measureAngle: 'measure-angle',
  measurePolylength: 'measure-polylength',
  measureWallArea: 'measure-wall-area',
  measureVolume: 'measure-volume',
  snapshot: 'snapshot',
  counter: 'counter',
  select: 'select',
  pan: 'pan',
  textUnderline: 'text-underline',
  textStrikeout: 'text-strikeout',
  textSquiggly: 'text-squiggly',
  formatHyperlink: 'text-hyperlink',
  // The names Survey's History gives the same tools.
  highlighterTool: 'highlighter',
  tapeMeasure: 'measure-length',
  textHighlightTool: 'highlight-text',
  textUnderlineTool: 'text-underline',
  textStrikeTool: 'text-strikeout',
  textSquiggleTool: 'text-squiggly',
  shapes: 'shapes-group',
};

export const CHEVRON_DOWN_PATH = 'M6 9L12 15L18 9';

const PATHS = {
  // Drawn on a 24 by 19 box in Survey, so it sits 2.5 lower on this one.
  pages: (
    <g transform="translate(0 2.5)">
      <rect x="3" y="3" width="9" height="13" rx="1" />
      <rect x="12" y="3" width="9" height="13" rx="1" />
    </g>
  ),
  undo: (
    <g transform="matrix(1 0 0 -1 0.5 22.5)">
      <path d="M9 14H14C17.3137 14 20 11.3137 20 8C20 4.68629 17.3137 2 14 2H9" />
      <path d="M9 14V19L3 14L9 9V14Z" fill="currentColor" />
    </g>
  ),
  // The pinned tools' own button (Lucide pin).
  pin: (
    <>
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </>
  ),
  plus: <path d="M12 5V19M5 12H19" />,
  // A pinned tool's Settings (KAL-1066).
  openDrawer: suiteGlyph(iconOpenDrawer),
  retry: suiteGlyph(iconRetry),
  mic: <path d="M9 6A3 3 0 0 1 15 6V11A3 3 0 0 1 9 11ZM5.5 11A6.5 6.5 0 0 0 18.5 11M12 17.5V21" />,
  paperclip: <path d="M20 11.5L12 19.5A5 5 0 0 1 4.9 12.4L13.4 3.9A3.3 3.3 0 0 1 18.1 8.6L9.7 17A1.7 1.7 0 0 1 7.3 14.6L15 6.9" />,
  comment: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.2 3.4a.5.5 0 0 1-.8-.4V16h0a1 1 0 0 1-1-1V5.5Z" />
      <path d="M8 8.5h8M8 11.5h5" />
    </>
  ),
  copy: (
    <>
      <rect width="14" height="14" x="8" y="8" rx="1.56" ry="1.56" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  close: <path d="M18 6L6 18M6 6L18 18" />,
  check: <path d="M20 6L9 17L4 12" />,
  chevronUp: <path d="M18 15L12 9L6 15" />,
  chevronDown: <path d={CHEVRON_DOWN_PATH} />,
  chevronRight: <path d="M9 18L15 12L9 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="8" />
      <path d="M20 20L16 16" />
    </>
  ),
  duplicate: (
    <>
      <path d="M15 12V18M12 15H18" />
      <rect width="14" height="14" x="8" y="8" rx="1.56" ry="1.56" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  download: (
    <>
      <path d="M21 15V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V15" />
      <path d="M7 10L12 15L17 10" />
      <path d="M12 15V3" />
    </>
  ),
  arrowRight: <path d="M5 12H19M13 6L19 12L13 18" />,
  upload: (
    <>
      <path d="M21 15V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V15" />
      <path d="M7 10L12 5L17 10" />
      <path d="M12 5V15" />
    </>
  ),
  filter: <path d="M3 5H21M6 12H18M10 19H14" />,
  moveTo: (
    <>
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" strokeDasharray="1.5 3" />
      <rect width="14" height="14" x="8" y="8" rx="1.56" ry="1.56" />
      <path d="M11.5 15h6.5M15.5 12l3 3-3 3" />
    </>
  ),
  edit: (
    <>
      <path d="M11 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V20C2 20.5304 2.21071 21.0391 2.58579 21.4142C2.96086 21.7893 3.46957 22 4 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V13" />
      <path d="M18.5 2.5C18.8978 2.10217 19.4374 1.87868 20 1.87868C20.5626 1.87868 21.1022 2.10217 21.5 2.5C21.8978 2.89782 22.1213 3.43739 22.1213 4C22.1213 4.56261 21.8978 5.10217 21.5 5.5L12 15L8 16L9 12L18.5 2.5Z" />
    </>
  ),
  moreHorizontal: (
    <g fill="currentColor" stroke="none">
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
    </g>
  ),
  folder: <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.5L10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z" />,
  bookmark: <path d="M19 21L12 16L5 21V5C5 4.46957 5.21071 3.96086 5.58579 3.58579C5.96086 3.21071 6.46957 3 7 3H17C17.5304 3 18.0391 3.21071 18.4142 3.58579C18.7893 3.96086 19 4.46957 19 5V21Z" />,
  trash: (
    <>
      <path d="M3 6H5H21" />
      <path d="M8 6V4C8 3.46957 8.21071 2.96086 8.58579 2.58579C8.96086 2.21071 9.46957 2 10 2H14C14.5304 2 15.0391 2.21071 15.4142 2.58579C15.7893 2.96086 16 3.46957 16 4V6M19 6V20C19 20.5304 18.7893 21.0391 18.4142 21.4142C18.0391 21.7893 17.5304 22 17 22H7C6.46957 22 5.96086 21.7893 5.58579 21.4142C5.21071 21.0391 5 20.5304 5 20V6H19Z" />
      <path d="M10 11V17" />
      <path d="M14 11V17" />
    </>
  ),
  grip: (
    <>
      <circle cx="9" cy="5" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="15" cy="5" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="9" cy="19" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="15" cy="19" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  share: (
    <>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M8.6 13.5L15.4 17.5M15.4 6.5L8.6 10.5" />
    </>
  ),
  editList: (
    <>
      <path d="M3 6h18M3 12h9M3 18h5" />
      <path d="M12 21l.75-3 6.1-6.1a1.6 1.6 0 0 1 2.25 2.25L15 20.25z" />
    </>
  ),
  editListDone: (
    <>
      <path d="M3 6h18M3 12h9M3 18h5" />
      <path d="M13 17l3 3 5-6" />
    </>
  ),
  listChecks: (
    <>
      <path d="M3 7L5 9L9 5M3 17L5 19L9 15" />
      <path d="M13 6H21M13 12H21M13 18H21" />
    </>
  ),
  pushPin: (
    <>
      <path d="M9 4h6l-1 6 3 3H7l3-3-1-6Z" />
      <path d="M12 13v7" />
    </>
  ),
  stickyNote: (
    <>
      <path d="M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z" />
      <path d="M15 3v5a1 1 0 0 0 1 1h5" />
    </>
  ),
  camera: (
    <>
      <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7H7.5L9 4.5H15L16.5 7H19.5A1.5 1.5 0 0 1 21 8.5V18A1.5 1.5 0 0 1 19.5 19.5H4.5A1.5 1.5 0 0 1 3 18Z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  mic: (
    <>
      <path d="M9 6A3 3 0 0 1 15 6V11A3 3 0 0 1 9 11Z" />
      <path d="M5.5 11A6.5 6.5 0 0 0 18.5 11M12 17.5V21" />
    </>
  ),
  undo: (
    <g transform="rotate(180 12 12) matrix(-1 0 0 1 24 0) translate(0.5 1.5)">
      <path d="M9 14H14C17.3137 14 20 11.3137 20 8C20 4.68629 17.3137 2 14 2H9" />
      <path d="M9 14V19L3 14L9 9V14Z" fill="currentColor" />
    </g>
  ),
  redo: (
    <g transform="rotate(180 12 12) matrix(-1 0 0 1 24 0) translate(-0.5 1.5)">
      <path d="M15 14H10C6.68629 14 4 11.3137 4 8C4 4.68629 6.68629 2 10 2H15" />
      <path d="M15 14V19L21 14L15 9V14Z" fill="currentColor" />
    </g>
  ),
  rotateCcw: (
    <>
      <path d="M4 12A8 8 0 1 0 6.4 6.3" />
      <path d="M3 3V8H8" />
    </>
  ),
  // Walkthru's Node tool (viewer-toolbar.tsx "record-node").
  node: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
    </>
  ),
};

/** @param {{ name: string, size?: number, color?: string, className?: string, style?: import('react').CSSProperties }} props */
export default function Icon({ name, size = 16, color = 'currentColor', className, style }) {
  const file = TOOL_FILES[name];
  if (file) {
    const mask = toolIconMask(`${file}.svg`);
    return (
      <span
        aria-hidden="true"
        style={{ display: 'block', width: size, height: size, backgroundColor: color, mask, maskMode: 'alpha', WebkitMask: mask }}
      />
    );
  }
  const shared = SUITE[name];
  if (shared) return <SuiteIcon icon={shared} size={size} className={className} style={{ color, ...style }} />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={name === 'trash' ? `${className || ''} app-trash-icon`.trim() : className} style={color === 'currentColor' ? style : { ...style, color }} aria-hidden="true">
      {PATHS[name] ?? null}
    </svg>
  );
}

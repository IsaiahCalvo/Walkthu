import type { NodeLook } from "./node-look";
import type { TextTurn } from "@/lib/text-markup";
import type { AnnotationMeasure } from "@/lib/measure/measure-scale";
import type { TextFormat } from "@/lib/text-format";
// Normalized, storage-agnostic annotation model consumed by the pdf-export
// adapters. Walkthrough's on-disk shape (AnnotationStroke percent points,
// shape markers and post-erase outline rings) is mapped into
// these variants by ../pdf-export/annotation-mapping.ts BEFORE it reaches the
// writer, so the adapters below never touch storage concerns — they only turn
// a normalized annotation + page geometry into a native PDF annotation dict.
//
// All geometry here is in PERCENT-OF-DISPLAYED-PAGE space (xPct/yPct in [0,1],
// top-left origin) exactly like Walkthrough storage; the coordinate module
// performs the Y-flip and /Rotate compensation when each adapter writes.

import type { PctPoint } from "./coordinate-space";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import type { HatchPattern } from "@/lib/markup-geometry/hatch";
import type { HatchShape } from "@/lib/markup-geometry/hatch-lines";
import type { MarkWords } from "@/lib/mark-words";
import type { MarkMade } from "./mark-made";
import type { NativeShape } from "./native-shape";
import type { LinkRect, LinkStyle, MarkCounter } from "@/lib/survey-tool-marks";

export type ExportLineStyle = "solid" | "dashed" | "dotted" | "longDash" | "dashDot";

/** Freehand ink: one or more percent-space polylines (sub-paths). */
export type ExportInk = {
  type: "ink";
  id: string;
  paths: PctPoint[][];
  color: string;
  strokeWidthPx: number;
  opacity: number;
  lineStyle?: ExportLineStyle;
  /** Per-point width factors for Pro and Calligraphy variable-width pen strokes. */
  penWidths?: number[];
  /** Draw paths[0] as a revision cloud (Survey's engine, sized in points). */
  cloud?: {
    kind: "rect" | "ellipse" | "polygon" | "polyline";
    intensity: number;
    /** The scalloped inside, painted under the crowns. */
    fill?: { color: string; opacity: number };
  };
  /** Endings on paths[0]. */
  arrowheads?: { start?: ArrowheadStyle; end?: ArrowheadStyle };
  /**
   * Hatch fill: paths[0] is the shape's closed outline and the writer draws
   * the pattern's lines inside it, 0.75 pt wide, laid out in page points.
   */
  hatch?: HatchPattern;
  /** The hatched shape's turn, border and bumps: its lines are laid out from them. */
  hatchShape?: HatchShape;
  /** A rectangle: its outline is closed and its corners are square, as on screen. */
  squareCorners?: true;
  /** The outline of a rectangle, ellipse or polygon: its dashes have flat ends. */
  closed?: true;
  /** The tool it was drawn with: it goes out as that kind of PDF mark, not as ink. */
  shape?: NativeShape;
  /** PDF blend mode for the appearance ExtGState (e.g. "Multiply" for freehand highlighters). */
  blendMode?: "Multiply";
};

/** Post-erase outline with one ring. Hole-bearing outlines are rejected. */
export type ExportPolygon = {
  type: "polygon";
  id: string;
  /** Exactly one outer ring. */
  rings: PctPoint[][];
  color: string;
  fill: string | null;
  strokeWidthPx: number;
  opacity: number;
  /** Fill opacity when it differs from the line's (a filled shape). */
  fillOpacity?: number;
  /** Set for a filled shape's border; erased outlines have none. */
  stroke?: boolean;
  /** The tool a filled shape was drawn with (as for ink). */
  shape?: NativeShape;
  /** A rectangle's border has square corners, as on screen. */
  squareCorners?: true;
  lineStyle?: ExportLineStyle;
  /** PDF blend mode for the appearance ExtGState (e.g. "Multiply" for erased highlighters). */
  blendMode?: "Multiply";
};

/** Rectangle → PDF /Square. Percent box, top-left origin. */
export type ExportSquare = {
  type: "square";
  id: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  color: string;
  fill: string | null;
  strokeWidthPx: number;
  opacity: number;
};

/** Ellipse → PDF /Circle (bounding-box ellipse). Percent box. */
export type ExportCircle = {
  type: "circle";
  id: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  color: string;
  fill: string | null;
  strokeWidthPx: number;
  opacity: number;
  /** Point-sized circular Node pin. The centre is as the Node is saved: before the page's /Rotate. */
  pinMarker?: {
    center: PctPoint;
    /** Its Category's ring, fill, letters and picture, as on the page. */
    look: NodeLook;
  };
};

/** Line/arrow → PDF /Line. Arrow adds an OpenArrow ending on the second point. */
export type ExportLine = {
  type: "line";
  id: string;
  start: PctPoint;
  end: PctPoint;
  color: string;
  strokeWidthPx: number;
  opacity: number;
  arrow: boolean;
  lineStyle?: ExportLineStyle;
  blendMode?: "Multiply";
};

/** Highlight → PDF /Highlight with QuadPoints. Percent box. */
export type ExportHighlight = {
  type: "highlight";
  id: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  color: string;
  opacity: number;
  /** One band per line for a text highlight; the box above when absent. */
  bands?: Array<{ leftPct: number; topPct: number; widthPct: number; heightPct: number }>;
  /** Which way the highlighted words read, clockwise of level. */
  turn?: TextTurn;
  /** A line under or through the words, or a redaction's outline, instead of a colour band. */
  markupKind?: "underline" | "strikeout" | "squiggly" | "redact";
  /** The highlighted words, written as the annotation's contents. */
  contents?: string;
  /** Override the default "Multiply" blend mode for quad highlights (e.g. "Normal" for uniform mode). */
  blendMode?: "Multiply" | "Normal";
};

export type ExportText = {
  corners?: PctPoint[];
  type: "text";
  id: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  value: string;
  fontSizePx: number;
  color: string;
  opacity: number;
  callout: boolean;
  /** From one line to the next, times the font size (textLineHeight). */
  lineHeight?: number;
  /** A callout's leader: [arrow tip, knee, box anchor]. */
  leader?: Array<{ xPct: number; yPct: number }>;
  format?: TextFormat;
  /** Point-sized compact Node label anchored beside its pin, with a baked /AP stream. */
  nodeLabel?: {
    /** The Node's spot as it is saved: before the page's /Rotate. */
    anchor: PctPoint;
    note?: {
      title: string;
      text: string;
      /** JPEGs drawn under the note (#844). */
      photos?: ReadonlyArray<{ jpeg: Uint8Array; width: number; height: number }>;
      photosLeftOut?: number;
    };
  };
};

/**
 * A measurement's reading, written beside its line or inside its area as
 * the viewer shows it. The reading is worked out when the page's size is
 * known (in the adapter), from the same points and scale as the viewer.
 */
export type ExportMeasureLabel = {
  type: "measure-label";
  id: string;
  measure: AnnotationMeasure;
  points: PctPoint[];
  /** A curved run's points per clicked corner. */
  splineStep?: number;
  color: string;
  strokeWidthPx: number;
};

/** A straight Length: the dimension line, its arrows and its words in one mark. */
export type ExportDimension = {
  type: "dimension";
  id: string;
  points: [PctPoint, PctPoint];
  measure: AnnotationMeasure;
  color: string;
  opacity: number;
  strokeWidthPx: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot";
};

/** A stamp: boxed words, drawn as the viewer does (stamp-layout.ts). */
export type ExportStamp = {
  type: "stamp";
  id: string;
  borderPx: number;
  /** A turned stamp's corners: top-left, top-right, bottom-right, bottom-left. */
  corners?: PctPoint[];
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  value: string;
  fontSizePx: number;
  color: string;
  opacity: number;
};

/**
 * A picture placed on the page (Images on a page): drawn to fill its four
 * corners, given top-left, top-right, bottom-right, bottom-left.
 */
export type ExportImage = {
  type: "image";
  id: string;
  corners: [PctPoint, PctPoint, PctPoint, PctPoint];
  src: string;
  opacity: number;
};

/** A Counter pin: a filled drop with its number, as counter-pin.tsx draws it. */
export type ExportCounter = {
  type: "counter";
  id: string;
  points: PctPoint[];
  counter: MarkCounter;
  pinColor: string;
  pinOpacity: number;
  numberColor: string;
};

/** A Hyperlink mark: a link a PDF reader follows. Its fill is only for the screen. */
export type ExportLink = {
  type: "link";
  id: string;
  /** Top left, top right, bottom right, bottom left. */
  corners: [PctPoint, PctPoint, PctPoint, PctPoint];
  color: string;
  strokeWidthPx: number;
  style: LinkStyle;
  /** With a floorId it opens a page of another plan, which only a whole walk's file holds. */
  target: { href: string } | { floorId?: string; pageIndex: number; rect?: LinkRect };
};

export type ExportAnnotation = (
  | ExportInk
  | ExportImage
  | ExportStamp
  | ExportCounter
  | ExportLink
  | ExportMeasureLabel
  | ExportDimension
  | ExportPolygon
  | ExportSquare
  | ExportCircle
  | ExportLine
  | ExportText
  | ExportHighlight
) & {
  /** The mark's own Subject and Note: its /Subj, and its /Contents when it says nothing itself. */
  words?: MarkWords;
  /** Its maker, its date and its kind, for the lists of other PDF apps. */
  made?: MarkMade;
};

/** 1-indexed page → its annotations, matching the importer/exporter contract. */
export type ExportAnnotationsByPage = Record<number, ExportAnnotation[]>;

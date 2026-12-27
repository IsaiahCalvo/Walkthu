import {
  MEASURE_UNITS,
  isValidMeasureScale,
  type MeasureKind,
} from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { buildMeasureLabel } from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import { strokeMeasureMark, type PageSizePt } from "../stroke-layer/measure-tool";

/**
 * The Markups list, after Survey's (src/utils/markupList.js): every mark in
 * the walkthrough in one list, grouped by kind, page or person, with a search,
 * filters, measurement totals and a CSV copy. Pure part: annotations in, rows out.
 */
export const MARKUP_KINDS = [
  ["cloud", "Cloud", "Clouds"],
  ["callout", "Callout", "Callouts"],
  ["text", "Text box", "Text boxes"],
  ["rect", "Rectangle", "Rectangles"],
  ["ellipse", "Ellipse", "Ellipses"],
  ["polygon", "Polygon", "Polygons"],
  ["polyline", "Polyline", "Polylines"],
  ["line", "Line", "Lines"],
  ["arrow", "Arrow", "Arrows"],
  ["measure", "Measurement", "Measurements"],
  ["counter", "Counter", "Counters"],
  ["pen", "Pen", "Pen strokes"],
  ["highlighter", "Highlighter", "Highlighter strokes"],
  ["text-highlight", "Text highlight", "Text highlights"],
  ["text-underline", "Underline", "Underlines"],
  ["text-strikeout", "Strikethrough", "Strikethroughs"],
  ["text-squiggly", "Squiggle", "Squiggles"],
  ["redaction", "Redaction", "Redactions"],
  ["link", "Hyperlink", "Hyperlinks"],
  ["stamp", "Stamp", "Stamps"],
  ["signature", "Signature", "Signatures"],
  ["image", "Image", "Images"],
  ["audio", "Audio note", "Audio notes"],
] as const;

export type MarkupKind = (typeof MARKUP_KINDS)[number][0];

const KIND_ICON: Record<MarkupKind, string> = {
  cloud: "shapeCloud",
  callout: "callout",
  text: "textBox",
  stamp: "stamp",
  image: "image",
  audio: "audioNote",
  signature: "signature",
  "text-highlight": "textHighlight",
  "text-underline": "textUnderline",
  "text-strikeout": "textStrikeout",
  "text-squiggly": "textSquiggly",
  redaction: "textRedactTool",
  rect: "rect",
  ellipse: "ellipse",
  polygon: "polygon",
  polyline: "polyline",
  line: "line",
  arrow: "arrow",
  measure: "measureLength",
  counter: "counter",
  link: "hyperlink",
  pen: "pen",
  highlighter: "highlighter",
};

/** The glyph of the tool that draws this kind (vendor/survey-viewer/src/Icons.jsx). */
export const markupIcon = (kind: MarkupKind): string => KIND_ICON[kind];

const KIND_WORD = Object.fromEntries(MARKUP_KINDS.map(([key, one]) => [key, one])) as Record<
  MarkupKind,
  string
>;
const KIND_ORDER = Object.fromEntries(MARKUP_KINDS.map(([key], i) => [key, i])) as Record<
  MarkupKind,
  number
>;

/** Survey's names, in the order its totals stand in. */
const MEASURE_NAMES: Record<MeasureKind, string> = {
  length: "Length",
  perimeter: "Perimeter",
  polylength: "Polylength",
  area: "Area",
  wallArea: "Wall area",
  volume: "Volume",
  angle: "Angle",
};
const MEASURE_ORDER = Object.keys(MEASURE_NAMES);

export type MarkupMeasure = {
  kind: MeasureKind;
  name: string;
  /** The reading as the page shows it, like 17' 0". */
  text: string;
  /** A plain number in `unit`, so totals and spreadsheets can add it up. */
  quantity: number;
  unit: string;
};

export type MarkupRow = {
  id: string;
  floorId: string | null;
  pageIndex: number;
  pageKey: string;
  sheetNumber: number;
  kind: MarkupKind;
  kindLabel: string;
  /** The mark's own Subject and Note, empty when it has none. */
  subject: string;
  note: string;
  text: string;
  color: string | null;
  updatedAt: string;
  /** Who drew it: an account id, or OWN_AUTHOR. Empty when the mark doesn't say. */
  authorId: string;
  /** Null until the sheet's paper size is known (its page has loaded). */
  measure: MarkupMeasure | null;
  /** Where the mark sits, as a fraction of the page, to centre on it. */
  center: { xPct: number; yPct: number } | null;
  /** The mark's own box, as fractions of the page, to zoom to. */
  box: { xPct: number; yPct: number; wPct: number; hPct: number } | null;
  layerId: string;
  layerName: string;
};

// A stroke saved by an older or a broken client can name a shape or kind this
// list doesn't know (or carry a shape that isn't an object). It is listed as
// a Pen stroke rather than taking the whole viewer down.
export function markupKind(annotation: Pick<AnnotationRecord, "kind" | "stroke">): MarkupKind {
  const kind = rawMarkupKind(annotation);
  if (isMarkupKind(kind)) return kind;
  return isMarkupKind(annotation.kind) ? annotation.kind : "pen";
}

/** What one mark is called, such as "Rectangle" or "Image". */
export function markupKindLabel(annotation: Pick<AnnotationRecord, "kind" | "stroke">): string {
  return KIND_WORD[markupKind(annotation)];
}

const IMPORTED_KIND: Record<string, MarkupKind> = {
  square: "rect", circle: "ellipse", line: "line", polyline: "polyline", polygon: "polygon", ink: "pen",
  freetext: "text", stamp: "stamp",
  highlight: "text-highlight", underline: "text-underline", strikeout: "text-strikeout", squiggly: "text-squiggly", redact: "redaction",
};

/** The kind one of the PDF's own marks is, by its PDF name. */
export const importedMarkKind = (subtype: string): MarkupKind | null => IMPORTED_KIND[subtype.toLowerCase()] ?? null;

/** The same words for one of the PDF's own marks. */
export function importedMarkKindLabel(
  subtype: string,
  look?: { lineStyle?: string; arrowheadStyle?: string; startArrowheadStyle?: string },
): string {
  const kind = IMPORTED_KIND[subtype.toLowerCase()];
  if (look?.lineStyle === "cloud") return KIND_WORD.cloud;
  if (kind === "line" && (hasHead(look?.arrowheadStyle) || hasHead(look?.startArrowheadStyle))) return KIND_WORD.arrow;
  return kind ? KIND_WORD[kind] : subtype;
}

function isMarkupKind(kind: unknown): kind is MarkupKind {
  return typeof kind === "string" && Object.prototype.hasOwnProperty.call(KIND_ORDER, kind);
}

function rawMarkupKind(annotation: Pick<AnnotationRecord, "kind" | "stroke">): string {
  const stroke = annotation.stroke;
  if (stroke.measure) return "measure";
  if (stroke.textMarkup) {
    if (stroke.textMarkup.kind === "underline") return "text-underline";
    if (stroke.textMarkup.kind === "strikeout") return "text-strikeout";
    if (stroke.textMarkup.kind === "squiggly") return "text-squiggly";
    if (stroke.textMarkup.kind === "redact") return "redaction";
    return "text-highlight";
  }
  if (stroke.text) {
    if (stroke.text.kind === "callout" || stroke.text.kind === "stamp") return stroke.text.kind;
    return "text";
  }
  // A picture is drawn on a rect frame, but it is listed as what it is.
  if (stroke.audio) return "audio";
  if (stroke.image) return stroke.subject === "Signature" ? "signature" : "image";
  if (stroke.counter) return "counter";
  if (stroke.link) return "link";
  if (stroke.shape && typeof stroke.shape === "object") {
    // The Arrow tool draws a line whose end wears a head (as in Survey), so
    // a line with a head on either end is listed as the Arrow it looks like.
    if (stroke.shape.kind === "line" && (hasHead(stroke.shape.arrowheadStyle) || hasHead(stroke.shape.startArrowheadStyle))) {
      return "arrow";
    }
    // A shape with the Cloud line is a Cloud, whichever tool drew it (Survey).
    if (stroke.lineStyle === "cloud") return "cloud";
    return stroke.shape.kind;
  }
  return annotation.kind;
}

function hasHead(style: string | undefined): boolean {
  return Boolean(style) && style !== "none";
}

function markupPlace(annotation: AnnotationRecord) {
  const points = annotation.stroke.points.filter(
    (point) => Number.isFinite(point.xPct) && Number.isFinite(point.yPct),
  );
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.xPct);
    minY = Math.min(minY, point.yPct);
    maxX = Math.max(maxX, point.xPct);
    maxY = Math.max(maxY, point.yPct);
  }
  return {
    center: { xPct: (minX + maxX) / 2, yPct: (minY + maxY) / 2 },
    box: { xPct: minX, yPct: minY, wPct: maxX - minX, hPct: maxY - minY },
  };
}

export function markupMeasure(
  annotation: AnnotationRecord,
  size: PageSizePt | null,
): MarkupMeasure | null {
  if (!annotation.stroke.measure || !size) return null;
  const mark = strokeMeasureMark(annotation.stroke, annotation.stroke.points, size, 1);
  const measure = mark?.data.measure;
  const scale = measure?.scale && isValidMeasureScale(measure.scale) ? measure.scale : undefined;
  const label = mark && buildMeasureLabel(mark, scale);
  if (!measure || !label || !Number.isFinite(label.value)) return null;
  const { kind } = measure;
  // Without a scale the reading is in paper inches, as the label says.
  const per = scale ? scale.ptPerUnit : 72;
  const units = MEASURE_UNITS[scale ? scale.unit : "in"];
  // A Wall area's and a Volume's depth is a real size already.
  const quantity =
    kind === "angle"
      ? label.value
      : kind === "area" || kind === "volume"
        ? label.value / (per * per)
        : label.value / per;
  return {
    kind,
    name: MEASURE_NAMES[kind],
    text: label.reading ?? label.text,
    quantity: Math.round(quantity * 1000) / 1000,
    unit:
      kind === "angle"
        ? "degrees"
        : kind === "volume"
          ? units.volume
          : kind === "area" || kind === "wallArea"
            ? units.area
            : units.label,
  };
}

export function buildMarkupRows(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  {
    sheetNumbers,
    pageSizes,
    layerOf,
  }: {
    /** pageKey → sheet number as the rail counts it. Pages without one are skipped. */
    sheetNumbers: ReadonlyMap<string, number>;
    /** pageKey → paper size in PDF points, for measurement readings. */
    pageSizes?: ReadonlyMap<string, PageSizePt>;
    /** The layer a mark sits on. */
    layerOf?: (stroke: AnnotationRecord["stroke"]) => { id: string; name: string };
  },
): MarkupRow[] {
  const rows: MarkupRow[] = [];
  for (const [pageKey, annotations] of Object.entries(annotationsByPage)) {
    const sheetNumber = sheetNumbers.get(pageKey);
    if (sheetNumber === undefined) continue;
    const size = pageSizes?.get(pageKey) ?? null;
    for (const annotation of annotations) {
      if (annotation.stroke.pageScale) continue;
      const kind = markupKind(annotation);
      const place = markupPlace(annotation);
      const layer = layerOf?.(annotation.stroke);
      rows.push({
        id: annotation.id,
        floorId: annotation.floor_id,
        pageIndex: annotation.pageIndex,
        pageKey,
        sheetNumber,
        kind,
        kindLabel: KIND_WORD[kind],
        subject: annotation.stroke.subject ?? "",
        note: annotation.stroke.note ?? "",
        text: (annotation.stroke.text?.value ?? annotation.stroke.textMarkup?.text ?? "")
          .replace(/\s+/g, " ")
          .trim(),
        // A picture has no ink colour of its own (its frame colour is a
        // default), so its dot stays the quiet grey, as in Survey.
        color: kind === "image" ? null : annotation.stroke.color || null,
        updatedAt: annotation.updated_at,
        authorId: annotation.authorId ?? "",
        measure: markupMeasure(annotation, size),
        center: place?.center ?? null,
        box: place?.box ?? null,
        layerId: layer?.id ?? "",
        layerName: layer?.name ?? "",
      });
    }
  }
  return rows.sort((a, b) => a.sheetNumber - b.sheetNumber);
}

/**
 * Rows that match every search word (kind, subject, note, text, reading, person,
 * "p3" / "page 3") and the picked filters. Empty filters keep everything.
 */
export function filterMarkupRows(
  rows: ReadonlyArray<MarkupRow>,
  {
    query = "",
    kinds,
    author = null,
    layer = "",
    measuresOnly = false,
    labelFor,
  }: {
    query?: string;
    kinds?: ReadonlySet<MarkupKind>;
    /** An author id; "" is the marks that name no one, null is everyone. */
    author?: string | null;
    layer?: string;
    measuresOnly?: boolean;
    labelFor?: (authorId: string) => string;
  },
): MarkupRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (kinds && kinds.size > 0 && !kinds.has(row.kind)) return false;
    if (author !== null && row.authorId !== author) return false;
    if (layer && row.layerId !== layer) return false;
    if (measuresOnly && !row.measure) return false;
    if (words.length === 0) return true;
    const hay = [
      row.kindLabel,
      row.subject,
      row.note,
      row.text,
      row.measure?.name,
      row.measure?.text,
      row.measure?.unit,
      labelFor?.(row.authorId),
      `p${row.sheetNumber}`,
      `page ${row.sheetNumber}`,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}

export const MARKUP_GROUPINGS = [
  { value: "kind", label: "Kind" },
  { value: "page", label: "Page" },
  { value: "author", label: "Person" },
] as const;
export type MarkupGrouping = (typeof MARKUP_GROUPINGS)[number]["value"];

export type MarkupGroup = { key: string; label: string; rows: MarkupRow[] };

/** The rows in groups: by kind in kind order, by page in page order, or by person by name. */
export function groupMarkupRows(
  rows: ReadonlyArray<MarkupRow>,
  { by = "kind", labelFor = () => "Someone" }: { by?: MarkupGrouping; labelFor?: (authorId: string) => string } = {},
): MarkupGroup[] {
  const groups = new Map<string, MarkupRow[]>();
  for (const row of rows) {
    const key = by === "page" ? `page:${row.sheetNumber}` : by === "author" ? `author:${row.authorId}` : row.kind;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  const labelOf = (row: MarkupRow) =>
    by === "page" ? `Page ${row.sheetNumber}` : by === "author" ? labelFor(row.authorId) : MARKUP_KINDS[KIND_ORDER[row.kind]]![2];
  return [...groups]
    .map(([key, list]) => ({ key, label: labelOf(list[0]!), rows: list }))
    .sort((a, b) => {
      const [x, y] = [a.rows[0]!, b.rows[0]!];
      if (by === "page") return x.sheetNumber - y.sheetNumber;
      if (by === "author") return a.label.localeCompare(b.label);
      return KIND_ORDER[x.kind] - KIND_ORDER[y.kind];
    });
}

export type MarkupTotal = { kind: MeasureKind; name: string; unit: string; quantity: number; count: number };

/** Measurement totals, like with like (same kind, same unit). Angles added together say nothing. */
export function markupTotals(rows: ReadonlyArray<MarkupRow>): MarkupTotal[] {
  const totals = new Map<string, MarkupTotal>();
  for (const row of rows) {
    const measure = row.measure;
    if (!measure || measure.kind === "angle") continue;
    const key = `${measure.kind}|${measure.unit}`;
    const total = totals.get(key) ?? {
      kind: measure.kind,
      name: measure.name,
      unit: measure.unit,
      quantity: 0,
      count: 0,
    };
    total.quantity += measure.quantity;
    total.count += 1;
    totals.set(key, total);
  }
  return [...totals.values()]
    .map((total) => ({ ...total, quantity: Math.round(total.quantity * 100) / 100 }))
    .sort((a, b) => MEASURE_ORDER.indexOf(a.kind) - MEASURE_ORDER.indexOf(b.kind) || a.unit.localeCompare(b.unit));
}

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  // A leading = + - @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Header plus one line per mark; Quantity is a plain number in Unit. */
export function markupRowsToCsv(rows: ReadonlyArray<MarkupRow>, labelFor: (authorId: string) => string): string {
  const lines = [["Page", "Kind", "Subject", "Text", "Note", "Colour", "Author", "Updated", "Reading", "Quantity", "Unit"].join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.sheetNumber,
        row.kindLabel,
        row.subject || row.kindLabel,
        row.text,
        row.note,
        row.color ?? "",
        labelFor(row.authorId),
        row.updatedAt,
        row.measure?.text ?? "",
        row.measure?.quantity ?? "",
        row.measure?.unit ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}

export const ANCHOR_VERSION = 1;

export type AnchorBase = {
  version: typeof ANCHOR_VERSION;
  walkthroughId: string;
  label?: string;
  fallback?: AnchorRef;
};

export type DocumentAnchor = AnchorBase & {
  kind: "document";
};

export type PageAnchor = AnchorBase & {
  kind: "page";
  floorId: string;
  pageIndex: number;
};

export type PagePointAnchor = AnchorBase & {
  kind: "page_point";
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
};

export type PageRegionPoint = {
  xPct: number;
  yPct: number;
};

export type PageRegionRect = PageRegionPoint & {
  wPct: number;
  hPct: number;
};

export type PageRegionPath = PageRegionPoint[];

export type PdfSourceMetadata = {
  rects?: number[][];
  pageRotation?: 0 | 90 | 180 | 270;
  viewportScale?: number;
  subtype?: string;
  sourceAnnotationId?: string;
};

export type PageRegionAnchor = AnchorBase & {
  kind: "page_region";
  floorId: string;
  pageIndex: number;
  rects?: PageRegionRect[];
  paths?: PageRegionPath[];
  pdfSource?: PdfSourceMetadata;
};

export type PinAnchor = AnchorBase & {
  kind: "pin";
  nodeId: string;
  fallback: PagePointAnchor;
};

export type NoteTextAnchor = AnchorBase & {
  kind: "note_text";
  noteId: string;
  blockId?: string;
  startOffset?: number;
  endOffset?: number;
  fallback?: PinAnchor | DocumentAnchor | PageRegionAnchor;
};

export type TranscriptTextAnchor = AnchorBase & {
  kind: "transcript_text";
  transcriptId: string;
  cueId?: string;
  cueIndex?: number;
  startOffset?: number;
  endOffset?: number;
  fallback?: TimeRangeAnchor;
};

export type TimeRangeAnchor = AnchorBase & {
  kind: "time_range";
  recordingId: string;
  startMs: number;
  endMs?: number | null;
  fallback?: PinAnchor | TranscriptTextAnchor;
};

export type TtsSegmentAnchor = AnchorBase & {
  kind: "tts_segment";
  ttsRunId: string;
  segmentIndex: number;
  generatedAudio: TimeRangeAnchor;
  source: NoteTextAnchor | TranscriptTextAnchor | PageRegionAnchor | DocumentAnchor;
};

export type AnchorRef =
  | DocumentAnchor
  | PageAnchor
  | PagePointAnchor
  | PageRegionAnchor
  | PinAnchor
  | NoteTextAnchor
  | TranscriptTextAnchor
  | TimeRangeAnchor
  | TtsSegmentAnchor;

export type PageScopedAnchor = PageAnchor | PagePointAnchor | PageRegionAnchor;

export function normalizeAnchorCoordinate(value: number): number {
  return round4(clampUnit(assertFiniteNumber(value, "coordinate")));
}

export function normalizePagePointAnchor(anchor: PagePointAnchor): PagePointAnchor {
  return {
    ...anchor,
    pageIndex: assertPageIndex(anchor.pageIndex),
    xPct: normalizeUnit(anchor.xPct, "xPct"),
    yPct: normalizeUnit(anchor.yPct, "yPct"),
  };
}

export function normalizePageRegionRect(rect: PageRegionRect): PageRegionRect {
  assertFiniteNumber(rect.xPct, "xPct");
  assertFiniteNumber(rect.yPct, "yPct");
  assertFiniteNumber(rect.wPct, "wPct");
  assertFiniteNumber(rect.hPct, "hPct");

  const left = clampUnit(rect.xPct);
  const top = clampUnit(rect.yPct);
  const right = clampUnit(rect.xPct + Math.max(0, rect.wPct));
  const bottom = clampUnit(rect.yPct + Math.max(0, rect.hPct));

  return {
    xPct: round4(left),
    yPct: round4(top),
    wPct: round4(Math.max(0, right - left)),
    hPct: round4(Math.max(0, bottom - top)),
  };
}

export function normalizePageRegionAnchor(anchor: PageRegionAnchor): PageRegionAnchor {
  return {
    ...anchor,
    pageIndex: assertPageIndex(anchor.pageIndex),
    rects: anchor.rects?.map(normalizePageRegionRect),
    paths: anchor.paths?.map((path) =>
      path.map((point) => ({
        xPct: normalizeUnit(point.xPct, "xPct"),
        yPct: normalizeUnit(point.yPct, "yPct"),
      })),
    ),
  };
}

export function pageKeyForAnchor(anchor: PageScopedAnchor): string {
  return `${anchor.floorId}:${assertPageIndex(anchor.pageIndex)}`;
}

export function anchorToStableKey(anchor: AnchorRef): string {
  switch (anchor.kind) {
    case "document":
      return stableKey("document", anchor.walkthroughId);
    case "page":
      return stableKey("page", anchor.walkthroughId, anchor.floorId, assertPageIndex(anchor.pageIndex));
    case "page_point": {
      const normalized = normalizePagePointAnchor(anchor);
      return stableKey(
        "page_point",
        normalized.walkthroughId,
        normalized.floorId,
        normalized.pageIndex,
        normalized.xPct,
        normalized.yPct,
      );
    }
    case "page_region": {
      const normalized = normalizePageRegionAnchor(anchor);
      return stableKey(
        "page_region",
        normalized.walkthroughId,
        normalized.floorId,
        normalized.pageIndex,
        stableStringify({
          paths: normalized.paths,
          pdfSource: normalized.pdfSource,
          rects: normalized.rects,
        }),
      );
    }
    case "pin":
      return stableKey("pin", anchor.walkthroughId, anchor.nodeId);
    case "note_text":
      return stableKey(
        "note_text",
        anchor.walkthroughId,
        anchor.noteId,
        anchor.blockId,
        normalizeOptionalInteger(anchor.startOffset, "startOffset"),
        normalizeOptionalInteger(anchor.endOffset, "endOffset"),
      );
    case "transcript_text":
      return stableKey(
        "transcript_text",
        anchor.walkthroughId,
        anchor.transcriptId,
        anchor.cueId,
        normalizeOptionalInteger(anchor.cueIndex, "cueIndex"),
        normalizeOptionalInteger(anchor.startOffset, "startOffset"),
        normalizeOptionalInteger(anchor.endOffset, "endOffset"),
      );
    case "time_range":
      return stableKey(
        "time_range",
        anchor.walkthroughId,
        anchor.recordingId,
        normalizeMilliseconds(anchor.startMs, "startMs"),
        anchor.endMs == null ? "open" : normalizeMilliseconds(anchor.endMs, "endMs"),
      );
    case "tts_segment":
      return stableKey(
        "tts_segment",
        anchor.walkthroughId,
        anchor.ttsRunId,
        normalizeNonNegativeInteger(anchor.segmentIndex, "segmentIndex"),
      );
  }
}

export function isPageScopedAnchor(anchor: unknown): anchor is PageScopedAnchor {
  return (
    isAnchorRef(anchor) &&
    (anchor.kind === "page" || anchor.kind === "page_point" || anchor.kind === "page_region")
  );
}

export function isAnchorRef(anchor: unknown): anchor is AnchorRef {
  return isAnchorRefAtDepth(anchor, 0);
}

type UnknownRecord = Record<string, unknown>;

const MAX_ANCHOR_VALIDATION_DEPTH = 8;

function isAnchorRefAtDepth(anchor: unknown, depth: number): anchor is AnchorRef {
  if (depth > MAX_ANCHOR_VALIDATION_DEPTH || !isRecord(anchor) || !hasAnchorBaseFields(anchor)) {
    return false;
  }

  switch (anchor.kind) {
    case "document":
      return hasGenericFallback(anchor, depth);
    case "page":
      return hasPageFields(anchor) && hasGenericFallback(anchor, depth);
    case "page_point":
      return (
        hasPageFields(anchor) &&
        isUnitNumber(anchor.xPct) &&
        isUnitNumber(anchor.yPct) &&
        hasGenericFallback(anchor, depth)
      );
    case "page_region":
      return (
        hasPageFields(anchor) &&
        hasPageRegionGeometry(anchor) &&
        isPdfSourceMetadata(anchor.pdfSource) &&
        hasGenericFallback(anchor, depth)
      );
    case "pin":
      return (
        isNonEmptyString(anchor.nodeId) &&
        isAnchorRefAtDepth(anchor.fallback, depth + 1) &&
        anchor.fallback.kind === "page_point"
      );
    case "note_text":
      return (
        isNonEmptyString(anchor.noteId) &&
        hasTextOffsets(anchor) &&
        hasSpecificFallback(anchor, depth, ["pin", "document", "page_region"])
      );
    case "transcript_text":
      return (
        isNonEmptyString(anchor.transcriptId) &&
        (isNonEmptyString(anchor.cueId) || isNonNegativeInteger(anchor.cueIndex)) &&
        hasTextOffsets(anchor) &&
        hasSpecificFallback(anchor, depth, ["time_range"])
      );
    case "time_range":
      return (
        isNonEmptyString(anchor.recordingId) &&
        isNonNegativeInteger(anchor.startMs) &&
        isValidEndMs(anchor.endMs, anchor.startMs) &&
        hasSpecificFallback(anchor, depth, ["pin", "transcript_text"])
      );
    case "tts_segment": {
      const generatedAudio = anchor.generatedAudio;
      const source = anchor.source;
      return (
        isNonEmptyString(anchor.ttsRunId) &&
        isNonNegativeInteger(anchor.segmentIndex) &&
        isAnchorRefAtDepth(generatedAudio, depth + 1) &&
        generatedAudio.kind === "time_range" &&
        isAnchorRefAtDepth(source, depth + 1) &&
        (source.kind === "note_text" ||
          source.kind === "transcript_text" ||
          source.kind === "page_region" ||
          source.kind === "document")
      );
    }
    default:
      return false;
  }
}

function hasAnchorBaseFields(anchor: UnknownRecord): boolean {
  return (
    anchor.version === ANCHOR_VERSION &&
    isNonEmptyString(anchor.walkthroughId) &&
    (anchor.label === undefined || typeof anchor.label === "string")
  );
}

function hasPageFields(anchor: UnknownRecord): boolean {
  return isNonEmptyString(anchor.floorId) && isNonNegativeInteger(anchor.pageIndex);
}

function hasGenericFallback(anchor: UnknownRecord, depth: number): boolean {
  return anchor.fallback === undefined || isAnchorRefAtDepth(anchor.fallback, depth + 1);
}

function hasSpecificFallback(
  anchor: UnknownRecord,
  depth: number,
  allowedKinds: readonly AnchorRef["kind"][],
): boolean {
  if (anchor.fallback === undefined) return true;
  return (
    isAnchorRefAtDepth(anchor.fallback, depth + 1) &&
    allowedKinds.includes(anchor.fallback.kind)
  );
}

function hasPageRegionGeometry(anchor: UnknownRecord): boolean {
  const hasRects =
    anchor.rects !== undefined &&
    Array.isArray(anchor.rects) &&
    anchor.rects.length > 0 &&
    anchor.rects.every(isPageRegionRect);
  const hasPaths =
    anchor.paths !== undefined &&
    Array.isArray(anchor.paths) &&
    anchor.paths.length > 0 &&
    anchor.paths.every(isPageRegionPath);

  return hasRects || hasPaths;
}

function isPageRegionRect(rect: unknown): rect is PageRegionRect {
  return (
    isRecord(rect) &&
    isUnitNumber(rect.xPct) &&
    isUnitNumber(rect.yPct) &&
    isUnitNumber(rect.wPct) &&
    isUnitNumber(rect.hPct)
  );
}

function isPageRegionPath(path: unknown): path is PageRegionPath {
  return Array.isArray(path) && path.length > 0 && path.every(isPageRegionPoint);
}

function isPageRegionPoint(point: unknown): point is PageRegionPoint {
  return isRecord(point) && isUnitNumber(point.xPct) && isUnitNumber(point.yPct);
}

function isPdfSourceMetadata(value: unknown): value is PdfSourceMetadata | undefined {
  if (value === undefined) return true;
  if (!isRecord(value)) return false;
  if (value.rects !== undefined) {
    if (!Array.isArray(value.rects)) return false;
    if (!value.rects.every((rect) => Array.isArray(rect) && rect.every(isFiniteNumber))) {
      return false;
    }
  }
  if (
    value.pageRotation !== undefined &&
    value.pageRotation !== 0 &&
    value.pageRotation !== 90 &&
    value.pageRotation !== 180 &&
    value.pageRotation !== 270
  ) {
    return false;
  }
  if (value.viewportScale !== undefined && !isFiniteNumber(value.viewportScale)) return false;
  if (value.subtype !== undefined && typeof value.subtype !== "string") return false;
  if (value.sourceAnnotationId !== undefined && typeof value.sourceAnnotationId !== "string") {
    return false;
  }
  return true;
}

function hasTextOffsets(anchor: UnknownRecord): boolean {
  if (anchor.startOffset !== undefined && !isNonNegativeInteger(anchor.startOffset)) return false;
  if (anchor.endOffset !== undefined && !isNonNegativeInteger(anchor.endOffset)) return false;
  if (
    typeof anchor.startOffset === "number" &&
    typeof anchor.endOffset === "number" &&
    anchor.endOffset < anchor.startOffset
  ) {
    return false;
  }
  return true;
}

function isValidEndMs(endMs: unknown, startMs: unknown): boolean {
  return (
    endMs === undefined ||
    endMs === null ||
    (isNonNegativeInteger(endMs) && typeof startMs === "number" && endMs > startMs)
  );
}

function normalizeUnit(value: number, fieldName: string): number {
  return round4(clampUnit(assertFiniteNumber(value, fieldName)));
}

function normalizeOptionalInteger(value: number | undefined, fieldName: string): number | undefined {
  if (value === undefined) return undefined;
  return normalizeNonNegativeInteger(value, fieldName);
}

function normalizeMilliseconds(value: number, fieldName: string): number {
  return normalizeNonNegativeInteger(value, fieldName);
}

function normalizeNonNegativeInteger(value: number, fieldName: string): number {
  return Math.max(0, Math.round(assertFiniteNumber(value, fieldName)));
}

function assertPageIndex(pageIndex: number): number {
  if (!isNonNegativeInteger(pageIndex)) {
    throw new RangeError("pageIndex must be a non-negative integer");
  }
  return pageIndex;
}

function assertFiniteNumber(value: number, fieldName: string): number {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${fieldName} must be a finite number`);
  }
  return value;
}

function stableKey(kind: AnchorRef["kind"], ...parts: Array<number | string | undefined>): string {
  return [kind, ...parts].map((part) => encodeURIComponent(String(part ?? ""))).join(":");
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;

  const entries = Object.entries(value)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return `{${entries
    .map(([entryKey, entryValue]) => `${JSON.stringify(entryKey)}:${stableStringify(entryValue)}`)
    .join(",")}}`;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function clampUnit(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnitNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0 && value <= 1;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value >= 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

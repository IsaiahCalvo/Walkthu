import {
  ANCHOR_VERSION,
  isAnchorRef,
  normalizePagePointAnchor,
  normalizePageRegionAnchor,
  type AnchorRef,
  type DocumentAnchor,
  type NoteTextAnchor,
  type PageAnchor,
  type PagePointAnchor,
  type PageRegionAnchor,
  type PageRegionPath,
  type PageRegionRect,
  type PdfSourceMetadata,
  type PinAnchor,
  type TimeRangeAnchor,
  type TranscriptTextAnchor,
} from "./anchors";

export type AnchorAdapterBaseInput = {
  walkthroughId: string;
  label?: string;
};

export type PageAnchorInput = AnchorAdapterBaseInput & {
  floorId: string;
  pageIndex: number;
};

export type PagePointAnchorInput = PageAnchorInput & {
  xPct: number;
  yPct: number;
};

export type PinAnchorInput = PagePointAnchorInput & {
  nodeId: string;
};

export type PageRegionAnchorInput = PageAnchorInput & {
  rects?: PageRegionRect[];
  paths?: PageRegionPath[];
  pdfSource?: PdfSourceMetadata;
  fallback?: AnchorRef;
};

export type InheritedPinAnchorInput = Omit<PinAnchorInput, "walkthroughId"> & {
  walkthroughId?: string;
};

export type TimeRangeAnchorInput = AnchorAdapterBaseInput & {
  recordingId: string;
  startMs: number;
  endMs?: number | null;
  fallback?: PinAnchor | TranscriptTextAnchor;
  pinFallback?: PinAnchor | InheritedPinAnchorInput;
};

export type InheritedTimeRangeAnchorInput = Omit<TimeRangeAnchorInput, "walkthroughId"> & {
  walkthroughId?: string;
};

export type TranscriptTextAnchorInput = AnchorAdapterBaseInput & {
  transcriptId: string;
  cueId?: string;
  cueIndex?: number;
  startOffset?: number;
  endOffset?: number;
  fallback?: TimeRangeAnchor;
  timeRangeFallback?: TimeRangeAnchor | InheritedTimeRangeAnchorInput;
};

export type NoteTextAnchorInput = AnchorAdapterBaseInput & {
  noteId: string;
  blockId?: string;
  startOffset?: number;
  endOffset?: number;
  fallback?: PinAnchor | DocumentAnchor | PageRegionAnchor;
};

export function createDocumentAnchor(input: AnchorAdapterBaseInput): DocumentAnchor {
  return validateAnchor(
    {
      kind: "document",
      ...createAnchorBase(input),
    },
    "document",
  );
}

export function createPageAnchor(input: PageAnchorInput): PageAnchor {
  return validateAnchor(
    {
      kind: "page",
      ...createAnchorBase(input),
      floorId: assertNonEmptyString(input.floorId, "floorId"),
      pageIndex: assertPageIndex(input.pageIndex),
    },
    "page",
  );
}

export function createPagePointAnchor(input: PagePointAnchorInput): PagePointAnchor {
  return validateAnchor(
    normalizePagePointAnchor({
      kind: "page_point",
      ...createAnchorBase(input),
      floorId: assertNonEmptyString(input.floorId, "floorId"),
      pageIndex: input.pageIndex,
      xPct: input.xPct,
      yPct: input.yPct,
    }),
    "page_point",
  );
}

export function createPinAnchor(input: PinAnchorInput): PinAnchor {
  return validateAnchor(
    {
      kind: "pin",
      ...createAnchorBase(input),
      nodeId: assertNonEmptyString(input.nodeId, "nodeId"),
      fallback: createPagePointAnchor({
        walkthroughId: input.walkthroughId,
        floorId: input.floorId,
        pageIndex: input.pageIndex,
        xPct: input.xPct,
        yPct: input.yPct,
      }),
    },
    "pin",
  );
}

export function createPageRegionAnchor(input: PageRegionAnchorInput): PageRegionAnchor {
  const fallback =
    input.fallback ??
    createPageAnchor({
      walkthroughId: input.walkthroughId,
      floorId: input.floorId,
      pageIndex: input.pageIndex,
    });

  return validateAnchor(
    omitUndefined(
      normalizePageRegionAnchor({
        kind: "page_region",
        ...createAnchorBase(input),
        floorId: assertNonEmptyString(input.floorId, "floorId"),
        pageIndex: input.pageIndex,
        rects: input.rects,
        paths: input.paths,
        pdfSource: input.pdfSource,
        fallback,
      }),
    ),
    "page_region",
  );
}

export function createTimeRangeAnchor(input: TimeRangeAnchorInput): TimeRangeAnchor {
  const startMs = normalizeNonNegativeInteger(input.startMs, "startMs");
  const endMs = normalizeEndMs(input.endMs, startMs);
  const fallback =
    input.fallback ??
    (input.pinFallback === undefined
      ? undefined
      : coercePinFallback(input.pinFallback, input.walkthroughId));

  return validateAnchor(
    {
      kind: "time_range",
      ...createAnchorBase(input),
      recordingId: assertNonEmptyString(input.recordingId, "recordingId"),
      startMs,
      ...(input.endMs !== undefined ? { endMs } : {}),
      ...(fallback !== undefined ? { fallback } : {}),
    },
    "time_range",
  );
}

export function createTranscriptTextAnchor(input: TranscriptTextAnchorInput): TranscriptTextAnchor {
  const cueId =
    input.cueId === undefined ? undefined : assertNonEmptyString(input.cueId, "cueId");
  const cueIndex = normalizeOptionalNonNegativeInteger(input.cueIndex, "cueIndex");
  if (cueId === undefined && cueIndex === undefined) {
    throw new TypeError("cueId or cueIndex is required");
  }

  const fallback =
    input.fallback ??
    (input.timeRangeFallback === undefined
      ? undefined
      : coerceTimeRangeFallback(input.timeRangeFallback, input.walkthroughId));

  return validateAnchor(
    {
      kind: "transcript_text",
      ...createAnchorBase(input),
      transcriptId: assertNonEmptyString(input.transcriptId, "transcriptId"),
      ...(cueId !== undefined ? { cueId } : {}),
      ...(cueIndex !== undefined ? { cueIndex } : {}),
      ...normalizeTextOffsets(input),
      ...(fallback !== undefined ? { fallback } : {}),
    },
    "transcript_text",
  );
}

export function createNoteTextAnchor(input: NoteTextAnchorInput): NoteTextAnchor {
  return validateAnchor(
    {
      kind: "note_text",
      ...createAnchorBase(input),
      noteId: assertNonEmptyString(input.noteId, "noteId"),
      ...(input.blockId !== undefined ? { blockId: assertString(input.blockId, "blockId") } : {}),
      ...normalizeTextOffsets(input),
      ...(input.fallback !== undefined ? { fallback: input.fallback } : {}),
    },
    "note_text",
  );
}

function createAnchorBase(input: AnchorAdapterBaseInput): AnchorAdapterBaseInput & {
  version: typeof ANCHOR_VERSION;
} {
  return {
    version: ANCHOR_VERSION,
    walkthroughId: assertNonEmptyString(input.walkthroughId, "walkthroughId"),
    ...(input.label !== undefined ? { label: assertString(input.label, "label") } : {}),
  };
}

function coercePinFallback(
  input: PinAnchor | InheritedPinAnchorInput,
  walkthroughId: string,
): PinAnchor {
  if (hasAnchorKind(input, "pin")) {
    return validateAnchor(
      {
        ...input,
        fallback: normalizePagePointAnchor(input.fallback),
      },
      "pin",
    );
  }

  return createPinAnchor({
    ...input,
    walkthroughId: input.walkthroughId ?? walkthroughId,
  });
}

function coerceTimeRangeFallback(
  input: TimeRangeAnchor | InheritedTimeRangeAnchorInput,
  walkthroughId: string,
): TimeRangeAnchor {
  if (hasAnchorKind(input, "time_range")) {
    return validateAnchor(input, "time_range");
  }

  return createTimeRangeAnchor({
    ...input,
    walkthroughId: input.walkthroughId ?? walkthroughId,
  });
}

function normalizeTextOffsets(input: {
  startOffset?: number;
  endOffset?: number;
}): { startOffset?: number; endOffset?: number } {
  const startOffset = normalizeOptionalNonNegativeInteger(input.startOffset, "startOffset");
  const endOffset = normalizeOptionalNonNegativeInteger(input.endOffset, "endOffset");
  if (startOffset !== undefined && endOffset !== undefined && endOffset < startOffset) {
    throw new RangeError("endOffset must be greater than or equal to startOffset");
  }
  return {
    ...(startOffset !== undefined ? { startOffset } : {}),
    ...(endOffset !== undefined ? { endOffset } : {}),
  };
}

function normalizeEndMs(
  value: number | null | undefined,
  startMs: number,
): number | null | undefined {
  if (value === undefined || value === null) return value;
  const endMs = normalizeNonNegativeInteger(value, "endMs");
  if (endMs <= startMs) {
    throw new RangeError("endMs must be greater than startMs");
  }
  return endMs;
}

function normalizeOptionalNonNegativeInteger(
  value: number | undefined,
  fieldName: string,
): number | undefined {
  if (value === undefined) return undefined;
  return normalizeNonNegativeInteger(value, fieldName);
}

function normalizeNonNegativeInteger(value: number, fieldName: string): number {
  const normalized = Math.round(assertFiniteNumber(value, fieldName));
  if (normalized < 0) {
    throw new RangeError(`${fieldName} must be a non-negative integer`);
  }
  return normalized === 0 ? 0 : normalized;
}

function assertPageIndex(pageIndex: number): number {
  if (!Number.isInteger(pageIndex) || pageIndex < 0) {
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

function assertNonEmptyString(value: string, fieldName: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string`);
  }
  return value;
}

function assertString(value: string, fieldName: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`${fieldName} must be a string`);
  }
  return value;
}

function validateAnchor<TKind extends AnchorRef["kind"]>(
  anchor: Extract<AnchorRef, { kind: TKind }>,
  kind: TKind,
): Extract<AnchorRef, { kind: TKind }> {
  if (!isAnchorRef(anchor) || anchor.kind !== kind) {
    throw new TypeError(`Invalid ${kind} anchor`);
  }
  return anchor;
}

function hasAnchorKind<TKind extends AnchorRef["kind"]>(
  value: unknown,
  kind: TKind,
): value is Extract<AnchorRef, { kind: TKind }> {
  return isRecord(value) && value.kind === kind;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function omitUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entryValue]) => entryValue !== undefined),
  ) as T;
}

import type { MeasureKind } from "@/lib/measure/measure-scale";
import type { HatchPattern } from "@/lib/markup-geometry/hatch";
import type { PenType } from "@/lib/markup-geometry/pen-types";
import type { TextFormat, TextFormatPatch } from "@/lib/text-format";
import type { TextMarkup } from "@/lib/text-markup";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import type { UserPreferences } from "@/lib/user-preferences";
import type { FloorDriveLink } from "@/app/actions/floor-drive-actions";
import type { LiveWalkContent } from "@/lib/live-walk-content";
import type { AnnotationRecord, AudioRangeRecord, NodeRecord, NodeTypeRecord, WalkthroughDetails } from "@/lib/walkthroughs";

type WalkthroughNodeStatDeltaPayload = {
  walkthroughId?: string;
  nodeId?: string;
};

type WalkthroughMediaKind = "photo" | "video" | "audio";

type WalkthroughMediaStatDeltaPayload = {
  walkthroughId?: string;
  nodeId?: string;
  localId?: string;
  mediaId?: string;
  kind?: WalkthroughMediaKind;
  counted?: boolean;
  durationMs?: number | null;
};

type WalkthroughNotesPayload = {
  walkthroughId?: string;
  scope?: "node" | "walkthrough";
  id?: string;
  delta?: number;
};

type WalkthroughRecordingCompletedPayload = {
  walkthroughId?: string;
  recordingId?: string;
  durationMs?: number | null;
};

type WalkthroughNodeUpdatedPayload = {
  walkthroughId?: string;
  nodeId: string;
  fields: {
    title?: string;
    nodeTypeId?: string | null;
    location?: string | null;
  };
};

type WalkthroughNodeTypeUpdatedPayload = {
  id: string;
  color?: string | null;
  fill_color?: string | null;
  text_color?: string | null;
  glyph?: string | null;
  icon_mode?: "inset" | "fullbleed" | null;
  icon_offset_x?: number | null;
  icon_offset_y?: number | null;
  icon_scale?: number | null;
  icon_storage_path?: string | null;
  iconSignedUrl?: string | null;
};

type WalkthroughTabActivatedPayload =
  | {
      kind: "home";
      cached: boolean;
      path: string;
    }
  | {
      kind: "walkthrough";
      walkthroughId: string;
      cached: boolean;
      path: string;
    };

type WalkthroughAnnotationSelectionPayload = {
  walkthroughId: string;
  annotationIds?: string[];
  pageKey?: string;
  subtype?: string | null;
  selectionMode?: "replace" | "add" | "subtract";
};

type WalkthroughPdfAnnotationSelectionPayload =
  WalkthroughAnnotationSelectionPayload;

export type WalkthroughStrokeSelectionStyle = {
  kind: "pen" | "highlighter";
  color: string;
  widthPx: number;
  /** 0–1. */
  opacity?: number;
  /** Set for a mark on a sheet's words, which has a colour and Blend alone. */
  textMark?: Pick<TextMarkup, "kind" | "overlapMode">;
  /** Freehand pen strokes: Basic, Pro, or Calligraphy (matches Survey). */
  penType?: PenType;
  /** Set for a saved shape, whose line style and endings can change too. */
  shapeKind?: string;
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
  startArrowhead?: ArrowheadStyle;
  endArrowhead?: ArrowheadStyle;
  /** "none" when a closed shape has no fill. */
  fillColor?: string;
  fillOpacity?: number;
  /** A cloud's bump size, 1–20. */
  cloudIntensity?: number;
  /** "none" when a rect, ellipse or polygon has no hatch. */
  hatch?: HatchPattern | "none";
  /** A polyline drawn as a curve through its corners. */
  curved?: boolean;
  /** Measurements keep a plain line: no cloud. */
  measure?: boolean;
  measureKind?: MeasureKind;
  /** A hyperlink: a rectangle with no hatch. */
  link?: boolean;
  /** Set for a text box or callout, whose words can be formatted. */
  textKind?: "text" | "callout";
  /** Text box or callout font size in page px (converted to pt in the bar). */
  fontSizePx?: number;
  textFormat?: TextFormat;
  /** False when the box is no taller than its words, so they can't sit higher or lower in it. */
  canMoveUpDown?: boolean;
  /** The picked boxes don't agree on where their words sit. */
  alignMixed?: boolean;
  /** Its words are open for typing, so the style row works on it whatever the tool. */
  editing?: boolean;
};

export type WalkthroughStrokeStylePatch = {
  color?: string;
  widthPx?: number;
  /** 0–1. */
  opacity?: number;
  /** A text highlight's Blend: See-through or Solid. */
  overlapMode?: "layered" | NonNullable<TextMarkup["overlapMode"]>;
  penType?: PenType;
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
  startArrowhead?: ArrowheadStyle;
  endArrowhead?: ArrowheadStyle;
  fillColor?: string;
  fillOpacity?: number;
  cloudIntensity?: number;
  /** "none" clears the hatch. */
  hatch?: HatchPattern | "none";
  curved?: boolean;
  /** Text box or callout font size in page px (6–200). */
  fontSizePx?: number;
  textFormat?: TextFormatPatch;
};

export type WalkthroughBrowserEventPayloads = {
  "walkthrough.open": { walkthroughId: string; name: string };
  "walkthrough.renamed": { walkthroughId: string; name: string };
  "walkthrough.close": { walkthroughId: string };
  /** Moved to Archive while its tab may be open: the tab stays and says so. */
  "walkthrough.archived": { walkthroughId: string };
  "walkthrough.preferences.updated": { preferences: UserPreferences };
  "walkthrough.tab.activated": WalkthroughTabActivatedPayload;
  "walkthrough.payload": WalkthroughDetails;
  /** The server added rows (a page copy); load the walkthrough's content again. */
  "walkthrough.content.reload": { walkthroughId: string };
  /** How often a floor saves back to OneDrive changed in Settings, maybe over the open walk. */
  "walkthrough.drive-link.changed": { walkthroughId: string; link: FloorDriveLink };
  /** Notes, photos and audio other people saved on an open walk. */
  "walkthrough.content.live": { walkthroughId: string } & LiveWalkContent;
  /**
   * Templates or Categories changed. Open walks loaded their Category list
   * when they opened, so each loads its content again (Walkthu #349).
   */
  "walkthrough.templates.changed": Record<string, never>;
  "walkthrough.node.placed": WalkthroughNodeStatDeltaPayload;
  /** The History panel brought a deleted Node back; the pins show it. */
  "walkthrough.node.restored": { walkthroughId: string; nodeId: string };
  "walkthrough.node.created": WalkthroughNodeStatDeltaPayload & {
    counted?: boolean;
    /** Client-side placeholder id the node had before the server saved it. */
    tempId?: string;
  };
  "walkthrough.node.createFailed": WalkthroughNodeStatDeltaPayload;
  "walkthrough.node.deleted": WalkthroughNodeStatDeltaPayload;
  "walkthrough.node.updated": WalkthroughNodeUpdatedPayload;
  /** Bring this Node into view on the plan. */
  "walkthrough.node.show": { walkthroughId: string; node: NodeRecord };
  "walkthrough.nodeType.updated": WalkthroughNodeTypeUpdatedPayload;
  /** A Category was made on this walk: add it to its list at once. */
  "walkthrough.nodeType.created": { walkthroughId: string; nodeType: NodeTypeRecord };
  "walkthrough.notes.changed": WalkthroughNotesPayload;
  "walkthrough.notes.saved": Omit<WalkthroughNotesPayload, "delta">;
  "walkthrough.media.started": WalkthroughMediaStatDeltaPayload;
  "walkthrough.media.confirmed": WalkthroughMediaStatDeltaPayload;
  "walkthrough.media.failed": WalkthroughMediaStatDeltaPayload;
  "walkthrough.recording.completed": WalkthroughRecordingCompletedPayload;
  /** Undo/redo of a walkthrough-wide (not node) media delete. */
  "walkthrough.globalMedia.visibility": {
    walkthroughId: string;
    mediaId: string;
    deleted: boolean;
  };
  /** A range mark was marked, deleted, or brought back by undo/redo. */
  "walkthrough.audioRange.visibility": {
    walkthroughId: string;
    range: AudioRangeRecord;
    deleted: boolean;
  };
  /** Open the Audio panel at this recording and play it from here, as far as
   *  `untilMs` when it is given (a Node's marked range). */
  "walkthrough.recording.play": {
    walkthroughId: string;
    recordingId: string;
    ms: number;
    untilMs?: number;
  };
  "walkthrough.global-media.open": {
    walkthroughId?: string;
    nodeId?: string;
  };
  "walkthrough.annotations.selection.changed": WalkthroughAnnotationSelectionPayload & { directPick?: true };
  "walkthrough.annotations.available.changed": WalkthroughAnnotationSelectionPayload;
  "walkthrough.annotations.deleted": WalkthroughAnnotationSelectionPayload;
  /** The History panel brought deleted marks back; the stroke layer shows them, one Undo each. */
  "walkthrough.annotations.restored": {
    walkthroughId: string;
    annotations: readonly AnnotationRecord[];
  };
  /** Ask the stroke layer to delete these saved annotations as one undo step. */
  "walkthrough.annotations.delete.requested": WalkthroughAnnotationSelectionPayload & {
    historyGroupId?: string | null;
  };
  /** Ask for the whole pick to go, Nodes and marks, as the Delete key takes it. */
  "walkthrough.pick.delete.requested": { walkthroughId: string };
  "walkthrough.pdfAnnotations.selection.changed": WalkthroughPdfAnnotationSelectionPayload;
  "walkthrough.pdfAnnotations.paste.requested": {
    walkthroughId: string;
    pageKey: string;
    at?: { xPct: number; yPct: number } | null;
  };
  "walkthrough.stroke.opacity.preview": {
    walkthroughId: string;
    channel: "opacity" | "fillOpacity";
    value: number | null;
  };
  "walkthrough.stroke.opacity.commit": {
    walkthroughId: string;
    channel: "opacity" | "fillOpacity";
    value: number;
    annotations: readonly AnnotationRecord[];
  };
  "walkthrough.stroke.style.requested": {
    walkthroughId: string;
    patch: WalkthroughStrokeStylePatch;
    /** A drag in the colour picker: "preview" only shows, "cancel" drops what it showed, the rest save. */
    phase?: "preview" | "commit" | "cancel";
    /**
     * For a pick of several marks. "box": `color` and the rest are the line and
     * fill of a text box, as in the small bar over the pick. "words": they are
     * its words', and only text boxes and callouts take them.
     */
    several?: "box" | "words";
  };
  /** Opens the picked text box or callout for typing. */
  "walkthrough.stroke.text.edit.requested": {
    walkthroughId: string;
  };
  "walkthrough.stroke.selectionStyle.changed": {
    walkthroughId: string;
    selection: WalkthroughStrokeSelectionStyle | null;
  };
  "walkthrough.annotations.history.requested": {
    walkthroughId: string;
    direction: "undo" | "redo";
  };
  "walkthrough.annotations.history.state.changed": {
    walkthroughId: string;
    canUndo: boolean;
    canRedo: boolean;
    busy: boolean;
  };
  /**
   * The server confirmed a change that shows on the exported plan (a mark, a
   * Node, an imported PDF mark or the page order), or an undo or redo of
   * one. Save back to OneDrive starts its timer on it (KAL-754).
   */
  "walkthrough.plan.edited": { walkthroughId: string };
};

export function isWalkthroughPdfAnnotationSelectionPayload(
  value: unknown,
): value is WalkthroughBrowserEventPayloads["walkthrough.pdfAnnotations.selection.changed"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  try {
    const detail = value as Record<string, unknown>;
    if (
      typeof detail.walkthroughId !== "string" ||
      detail.walkthroughId.trim().length === 0
    ) {
      return false;
    }
    if (
      detail.annotationIds !== undefined &&
      (!Array.isArray(detail.annotationIds) ||
        !Array.from(detail.annotationIds).every(
          (id) => typeof id === "string" && id.trim().length > 0,
        ))
    ) {
      return false;
    }
    if (
      detail.pageKey !== undefined &&
      (typeof detail.pageKey !== "string" || detail.pageKey.trim().length === 0)
    ) {
      return false;
    }
    if (
      detail.subtype !== undefined &&
      detail.subtype !== null &&
      typeof detail.subtype !== "string"
    ) {
      return false;
    }
    if (
      detail.selectionMode !== undefined &&
      detail.selectionMode !== "replace" &&
      detail.selectionMode !== "add" &&
      detail.selectionMode !== "subtract"
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export type WalkthroughBrowserEventType = keyof WalkthroughBrowserEventPayloads;

export const WALKTHROUGH_VIEWER_INTERACTION_EVENT =
  "walkthrough:viewer-interaction" as const;
export const WALKTHROUGH_NODE_DOCK_ORDER_CHANGED_EVENT =
  "walkthrough:node-dock-order-changed" as const;

export const walkthroughBrowserSignalTypes = [
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  WALKTHROUGH_NODE_DOCK_ORDER_CHANGED_EVENT,
] as const;

export type WalkthroughBrowserSignalType =
  (typeof walkthroughBrowserSignalTypes)[number];

export type WalkthroughBrowserEvent<
  TType extends WalkthroughBrowserEventType = WalkthroughBrowserEventType,
> = {
  [TName in TType]: CustomEvent<WalkthroughBrowserEventPayloads[TName]> & {
    readonly type: TName;
  };
}[TType];

export type WalkthroughBrowserSignal<
  TType extends WalkthroughBrowserSignalType = WalkthroughBrowserSignalType,
> = Event & {
  readonly type: TType;
};

export const walkthroughHomeStatDeltaEventTypes = [
  "walkthrough.node.placed",
  "walkthrough.node.createFailed",
  "walkthrough.node.deleted",
  "walkthrough.notes.changed",
  "walkthrough.media.started",
  "walkthrough.media.confirmed",
  "walkthrough.media.failed",
  "walkthrough.recording.completed",
] as const satisfies readonly WalkthroughBrowserEventType[];

export type WalkthroughHomeStatDeltaEventType =
  (typeof walkthroughHomeStatDeltaEventTypes)[number];

export type WalkthroughHomeStatDeltaEvent =
  WalkthroughBrowserEvent<WalkthroughHomeStatDeltaEventType>;

export function createWalkthroughEvent<
  TType extends WalkthroughBrowserEventType,
>(
  type: TType,
  detail: WalkthroughBrowserEventPayloads[TType],
): WalkthroughBrowserEvent<TType> {
  return new CustomEvent(type, { detail }) as WalkthroughBrowserEvent<TType>;
}

export function createWalkthroughSignal<
  TType extends WalkthroughBrowserSignalType,
>(type: TType): WalkthroughBrowserSignal<TType> {
  return new Event(type) as WalkthroughBrowserSignal<TType>;
}

export function dispatchWalkthroughEvent<
  TType extends WalkthroughBrowserEventType,
>(
  type: TType,
  detail: WalkthroughBrowserEventPayloads[TType],
  target: EventTarget | undefined = typeof window === "undefined"
    ? undefined
    : window,
) {
  return target?.dispatchEvent(createWalkthroughEvent(type, detail)) ?? false;
}

export function dispatchWalkthroughSignal<
  TType extends WalkthroughBrowserSignalType,
>(
  type: TType,
  target: EventTarget | undefined = typeof window === "undefined"
    ? undefined
    : window,
) {
  return target?.dispatchEvent(createWalkthroughSignal(type)) ?? false;
}

export function addWalkthroughEventListener<
  TType extends WalkthroughBrowserEventType,
>(
  type: TType,
  listener: (event: WalkthroughBrowserEvent<TType>) => void,
  options?: boolean | AddEventListenerOptions,
  target: EventTarget | undefined = typeof window === "undefined"
    ? undefined
    : window,
) {
  if (!target) return () => {};
  const eventListener = listener as EventListener;
  target.addEventListener(type, eventListener, options);
  return () => target.removeEventListener(type, eventListener, options);
}

export function addWalkthroughSignalListener<
  TType extends WalkthroughBrowserSignalType,
>(
  type: TType,
  listener: (event: WalkthroughBrowserSignal<TType>) => void,
  options?: boolean | AddEventListenerOptions,
  target: EventTarget | undefined = typeof window === "undefined"
    ? undefined
    : window,
) {
  if (!target) return () => {};
  const eventListener = listener as EventListener;
  target.addEventListener(type, eventListener, options);
  return () => target.removeEventListener(type, eventListener, options);
}

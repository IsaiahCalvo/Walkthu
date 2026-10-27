import type { UserPreferences } from "@/lib/user-preferences";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

type WalkthroughNodeStatDeltaPayload = {
  walkthroughId?: string;
  nodeId?: string;
};

type WalkthroughMediaKind = "photo" | "video";

type WalkthroughMediaStatDeltaPayload = {
  walkthroughId?: string;
  nodeId?: string;
  localId?: string;
  mediaId?: string;
  kind?: WalkthroughMediaKind;
  counted?: boolean;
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
  toolbarGroup?:"selection"|"draw"|"shapes"|"text";
  paintSwatch?:boolean;
  mixed?:{color?:boolean;width?:boolean;opacity?:boolean;lineStyle?:boolean;fillColor?:boolean;fillOpacity?:boolean};
  kind: "pen" | "highlighter";
  tool?: "text-markup" | "pen" | "highlighter" | "text" | "callout" | "shape-line" | "shape-arrow" | "shape-rect" | "shape-ellipse" | "shape-polygon" | "shape-polyline" | "measure-length" | "measure-area";
  color: string;
  widthPx: number;
  opacity?: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "cloud";
  shapeStyle?: import("./annotation-shape").ShapeStyle;
  textFormat?: import("./annotation-text").AnnotationTextFormat;
};

export type WalkthroughBrowserEventPayloads = {
  "walkthrough.pages.selection.changed": { walkthroughId: string; pageKeys: string[] };
  "walkthrough.export.requested": { walkthroughId: string };
  "walkthrough.open": { walkthroughId: string; name: string };
  "walkthrough.renamed": { walkthroughId: string; name: string };
  "walkthrough.close": { walkthroughId: string };
  "walkthrough.preferences.updated": { preferences: UserPreferences };
  "walkthrough.tab.activated": WalkthroughTabActivatedPayload;
  "walkthrough.payload": WalkthroughDetails;
  "walkthrough.content.refreshed":WalkthroughDetails;
  "walkthrough.node.placed": WalkthroughNodeStatDeltaPayload;
  "walkthrough.node.created": WalkthroughNodeStatDeltaPayload & {
    counted?: boolean;
  };
  "walkthrough.node.createFailed": WalkthroughNodeStatDeltaPayload;
  "walkthrough.node.deleted": WalkthroughNodeStatDeltaPayload;
  "walkthrough.node.updated": WalkthroughNodeUpdatedPayload;
  "walkthrough.nodeType.updated": WalkthroughNodeTypeUpdatedPayload;
  "walkthrough.notes.flush-requested": { keys: readonly string[] };
  "walkthrough.notes.changed": WalkthroughNotesPayload;
  "walkthrough.notes.saved": Omit<WalkthroughNotesPayload, "delta">;
  "walkthrough.media.started": WalkthroughMediaStatDeltaPayload;
  "walkthrough.media.confirmed": WalkthroughMediaStatDeltaPayload;
  "walkthrough.media.failed": WalkthroughMediaStatDeltaPayload;
  "walkthrough.recording.completed": WalkthroughRecordingCompletedPayload;
  "walkthrough.global-media.open": {
    walkthroughId?: string;
    nodeId?: string;
  };
  "walkthrough.annotations.selection.changed": WalkthroughAnnotationSelectionPayload;
  "walkthrough.annotations.available.changed": WalkthroughAnnotationSelectionPayload;
  "walkthrough.selection.mutation.failed": {walkthroughId:string;reason:string};
  "walkthrough.selection.mutation.confirmed": {walkthroughId:string;annotations:import("./walkthroughs").AnnotationRecord[];deletedIds:string[]};
  "walkthrough.annotations.deleted": WalkthroughAnnotationSelectionPayload;
  "walkthrough.nodes.erase.requested": { walkthroughId: string; nodeIds: string[] };
  "walkthrough.pdfAnnotations.selection.changed": WalkthroughPdfAnnotationSelectionPayload;
  "walkthrough.measure.scale.state.changed": {walkthroughId:string;floorId:string;pageIndex:number;open:boolean;calibrating:boolean};
  "walkthrough.measure.scale.requested": {walkthroughId:string;floorId:string;pageIndex:number};
  "walkthrough.text.edit.requested": {walkthroughId:string;show:boolean};
  "walkthrough.stroke.style.requested": {
    walkthroughId: string;
    preview?: boolean;
    patch: { color?: string; widthPx?: number; opacity?: number; lineStyle?: "solid" | "dashed" | "dotted" | "cloud"; shapeStyle?: import("./annotation-shape").ShapeStyle; textFormat?: import("./annotation-text").AnnotationTextFormat };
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

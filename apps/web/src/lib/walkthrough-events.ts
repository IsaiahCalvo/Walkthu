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
  annotationIds?: string[];
  pageKey?: string;
  subtype?: string | null;
};

export type WalkthroughBrowserEventPayloads = {
  "walkthrough.open": { walkthroughId: string; name: string };
  "walkthrough.renamed": { walkthroughId: string; name: string };
  "walkthrough.close": { walkthroughId: string };
  "walkthrough.preferences.updated": { preferences: UserPreferences };
  "walkthrough.tab.activated": WalkthroughTabActivatedPayload;
  "walkthrough.payload": WalkthroughDetails;
  "walkthrough.node.placed": WalkthroughNodeStatDeltaPayload;
  "walkthrough.node.created": WalkthroughNodeStatDeltaPayload & {
    counted?: boolean;
  };
  "walkthrough.node.createFailed": WalkthroughNodeStatDeltaPayload;
  "walkthrough.node.deleted": WalkthroughNodeStatDeltaPayload;
  "walkthrough.node.updated": WalkthroughNodeUpdatedPayload;
  "walkthrough.nodeType.updated": WalkthroughNodeTypeUpdatedPayload;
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
  "walkthrough.annotations.deleted": WalkthroughAnnotationSelectionPayload;
  "walkthrough.pdfAnnotations.selection.changed": WalkthroughAnnotationSelectionPayload;
};

export type WalkthroughBrowserEventType =
  keyof WalkthroughBrowserEventPayloads;

export type WalkthroughBrowserEvent<
  TType extends WalkthroughBrowserEventType = WalkthroughBrowserEventType,
> = {
  [TName in TType]: CustomEvent<WalkthroughBrowserEventPayloads[TName]> & {
    readonly type: TName;
  };
}[TType];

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

export function createWalkthroughEvent<TType extends WalkthroughBrowserEventType>(
  type: TType,
  detail: WalkthroughBrowserEventPayloads[TType],
): WalkthroughBrowserEvent<TType> {
  return new CustomEvent(type, { detail }) as WalkthroughBrowserEvent<TType>;
}

export function dispatchWalkthroughEvent<
  TType extends WalkthroughBrowserEventType,
>(
  type: TType,
  detail: WalkthroughBrowserEventPayloads[TType],
  target: Window | undefined =
    typeof window === "undefined" ? undefined : window,
) {
  return target?.dispatchEvent(createWalkthroughEvent(type, detail)) ?? false;
}

export function addWalkthroughEventListener<
  TType extends WalkthroughBrowserEventType,
>(
  type: TType,
  listener: (event: WalkthroughBrowserEvent<TType>) => void,
  options?: boolean | AddEventListenerOptions,
  target: Window | undefined =
    typeof window === "undefined" ? undefined : window,
) {
  if (!target) return () => {};
  const eventListener = listener as EventListener;
  target.addEventListener(type, eventListener, options);
  return () => target.removeEventListener(type, eventListener, options);
}

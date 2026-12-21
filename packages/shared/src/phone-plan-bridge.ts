// The phone plan screen's message bridge (KAL-953 step 2, Nightly flag
// "phone-plan-engine").
//
// The phone app shows a walk's plan in a WebView that runs an app-bundled
// web page (apps/web/phone-plan.html): Survey's page engine with Walkthru's
// Node and mark layers. Native keeps capture, recording, the Node sheet,
// Home and the offline store; the page asks native for every save. Both
// sides speak only through these messages, one JSON string each:
//
//   { v: 1, type: "node.tap", payload: { nodeId: "..." } }
//
// A message that wants an answer carries an `id`; the answer is a "reply"
// with the same id. Places on a page are page fractions (0..1, the page
// upright, as Walkthru stores Nodes and marks) with the page's key
// ("floorId:pageIndex").
//
// The version is bumped only when a message changes in a way an older
// reader would misread. The page says its version in "ready"; native falls
// back to its own plan screen when it doesn't speak that version.
//
// Adding a message type, or an optional field an older reader can leave
// out, keeps the version: each side drops a type it doesn't know
// (parseNativeToWeb / parseWebToNative) and ignores a field it doesn't
// read. The tools round (KAL-953) added style.set, view.focusMark,
// measure.setScale, select.multiple, marks.restyle, marks.add, page.tap, marks.selected, the measure tools, and the look, style and
// comment fields marked "since the tools round" below, all that way.

export const PHONE_PLAN_BRIDGE_VERSION = 1;

/** A Node on the plan, as the page draws it. */
export type BridgeNode = {
  id: string;
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  title: string;
  nodeTypeId: string | null;
  updatedAt: string;
};

/** A Category's look, as the page draws its Nodes. */
export type BridgeNodeType = {
  id: string;
  name: string;
  templateId: string | null;
  color: string | null;
  fillColor: string | null;
  textColor: string | null;
  glyph: string | null;
  iconUrl: string | null;
  iconMode: "inset" | "fullbleed" | null;
  iconOffsetX: number | null;
  iconOffsetY: number | null;
  iconScale: number | null;
};

/** A saved mark (Walkthru's annotation row; `stroke` is the stored stroke). */
export type BridgeMark = {
  id: string;
  floorId: string;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: unknown;
  revision: number;
  updatedAt: string;
};

/** One page of the open floor, in the order the plan shows them. */
export type BridgePage =
  | { key: string; kind: "pdf"; floorId: string; pageIndex: number; sourcePageIndex: number; turn?: number }
  | {
      key: string;
      kind: "blank";
      floorId: string;
      pageIndex: number;
      widthPt?: number;
      heightPt?: number;
      sourcePageIndex?: number;
      turn?: number;
    }
  | { key: string; kind: "image"; floorId: string; pageIndex: number; turn?: number };

/** Where the floor's drawing comes from, best first. */
export type BridgeSource = {
  /** The floor's PDF: a file:// copy on the phone, or a signed link online. */
  pdfUrl?: string | null;
  /** A photo floor's picture. */
  imageUrl?: string | null;
  /** The floor's id of the file (for caches). */
  assetId?: string | null;
};

// The web viewer's own tool names (viewer-toolbar.tsx ToolId); native maps
// its tools onto these.
export type BridgeTool =
  | "select"
  | "pan"
  | "place-node"
  | "pen"
  | "highlighter"
  | "eraser"
  | "text"
  | "callout"
  | "shape-rect"
  | "shape-ellipse"
  | "shape-line"
  | "shape-arrow"
  | "shape-polyline"
  | "shape-polygon"
  | "shape-cloud"
  // Since the tools round.
  | "measure-length"
  | "measure-area"
  | "measure-perimeter"
  | "measure-angle"
  | "counter";

export const BRIDGE_TOOLS: readonly BridgeTool[] = [
  "select",
  "pan",
  "place-node",
  "pen",
  "highlighter",
  "eraser",
  "text",
  "callout",
  "shape-rect",
  "shape-ellipse",
  "shape-line",
  "shape-arrow",
  "shape-polyline",
  "shape-polygon",
  "shape-cloud",
  "measure-length",
  "measure-area",
  "measure-perimeter",
  "measure-angle",
  "counter",
];

export type BridgeFit = "page" | "width";

/**
 * The measure tools (the web viewer's MeasureToolId). Since the tools round.
 * Native's Length and Polylength are both "measure-length" (the web's Length
 * takes as many corners as you tap).
 */
export const BRIDGE_MEASURE_TOOLS = ["measure-length", "measure-area", "measure-perimeter", "measure-angle"] as const;
export type BridgeMeasureTool = (typeof BRIDGE_MEASURE_TOOLS)[number];

/**
 * True for a tool this side knows. A page reads tool.set and walk.open's tool
 * through it and keeps its own tool for one it doesn't know (a tool added
 * after it was built), rather than run an unknown name as a web tool.
 */
export function isBridgeTool(value: unknown): value is BridgeTool {
  return typeof value === "string" && (BRIDGE_TOOLS as readonly string[]).includes(value);
}

/**
 * Native's Counter (numbered text by tap). The web has no such tool: the page
 * pans, and sends each tap on a page as "page.tap" for native to number.
 * Since the tools round.
 */
export const BRIDGE_COUNTER_TOOL = "counter";

/** The tools whose look native's palette sets (the web's stroke style store keys). Since the tools round. */
export type BridgeStyleTool =
  | "pen"
  | "highlighter"
  | "text"
  | "callout"
  | "shape-rect"
  | "shape-ellipse"
  | "shape-line"
  | "shape-arrow"
  | "shape-polyline"
  | "shape-polygon"
  | "shape-cloud"
  | "measure-length"
  | "measure-area"
  | "measure-perimeter"
  | "measure-angle";

export const BRIDGE_STYLE_TOOLS: readonly BridgeStyleTool[] = [
  "pen",
  "highlighter",
  "text",
  "callout",
  "shape-rect",
  "shape-ellipse",
  "shape-line",
  "shape-arrow",
  "shape-polyline",
  "shape-polygon",
  "shape-cloud",
  // Since KAL-959: the measure tools' line (the Measure strip, as Survey's).
  "measure-length",
  "measure-area",
  "measure-perimeter",
  "measure-angle",
];

export type BridgeLineStyle = "solid" | "dashed" | "dotted" | "longDash" | "dashDot";

/**
 * One tool's look from native's palette, in the web's stroke style terms
 * (stroke-style-store.ts StrokeToolStyle). Text and callout carry their
 * words' size in `fontSizePx`; a callout's `widthPx` is its frame. Since the
 * tools round.
 */
export type BridgeToolStyle = {
  color: string;
  widthPx: number;
  opacity?: number;
  lineStyle?: BridgeLineStyle;
  fillColor?: string;
  fillOpacity?: number;
  startArrowhead?: string;
  endArrowhead?: string;
  fontSizePx?: number;
  /** A callout's frame colour when it isn't its words' colour. */
  borderColor?: string;
  /** Text and callout words: the web's text format keys (bold, italic, ..., fontFamily, textAlign). */
  textFormat?: Record<string, unknown>;
};

/** Native's eraser: Walkthru's phone eraser takes whole marks ("entire"). Since the tools round. */
export type BridgeEraser = { radiusPx: number; mode: "partial" | "entire" };

/** Every palette look native has, sent whole each time one changes. Since the tools round. */
export type BridgeStyles = {
  tools: Partial<Record<BridgeStyleTool, BridgeToolStyle>>;
  eraser: BridgeEraser;
};

/** Survey's Thin PDF lines levels (thinLines.js), as the web and the phone save them. */
export type BridgeThinLines = "off" | "thin" | "medium" | "thick";

/**
 * The View card's page looks. Since the tools round (darkPages before).
 * `paper` is a web paper id (paper-overlays.ts), "none" for a plain page.
 */
export type BridgeLook = {
  darkPages: boolean;
  thinLines?: BridgeThinLines;
  paper?: string;
  /**
   * Since KAL-962: how many points native's own floating bars (the pinned
   * tools bar) cover at the page's foot, so the page's docked selection bar
   * stands on them rather than under them. 0 when nothing floats there.
   */
  footInset?: number;
  /**
   * Since KAL-959: points the phone's on-screen keyboard covers at the
   * page's foot, measured by native. 0 when the keyboard is down. The page
   * keeps a box you type in above it.
   */
  keyboardInset?: number;
};

/**
 * How long the page waits on "node.delete": native may ask the person first
 * (a Node with photos, notes or audio), so it is a person's answer, not a save.
 * Native answers `{ deleted: false }` when they keep the Node.
 */
export const NODE_DELETE_TIMEOUT_MS = 10 * 60_000;

/** The tool the page runs: with marks view only, every mark tool is Pan; Place Node stays. */
export function bridgeToolFor(tool: BridgeTool, readOnly: boolean | undefined): BridgeTool {
  if (!readOnly) return tool;
  return tool === "place-node" ? "place-node" : "pan";
}

export type WalkOpenPayload = {
  walkthroughId: string;
  floorId: string;
  pages: BridgePage[];
  source: BridgeSource;
  nodes: BridgeNode[];
  nodeTypes: BridgeNodeType[];
  marks: BridgeMark[];
  tool: BridgeTool;
  nodeTypeId: string | null;
  /** Open on this page (its key), else the first. */
  pageKey?: string | null;
  /**
   * Marks are view only here (native lets only the walkthrough's owner edit
   * marks on the phone). Nodes still place and move, as on native's own plan
   * screen. See bridgeToolFor.
   */
  readOnly?: boolean;
  darkPages?: boolean;
  /** Only a pen draws; one finger pans (Survey's Annotate with: Stylus only). */
  penOnly?: boolean;
  /** Since the tools round: Thin PDF lines and Paper (BridgeLook). */
  thinLines?: BridgeThinLines;
  paper?: string;
  /** Since KAL-962: BridgeLook's footInset. */
  footInset?: number;
  /** Since the tools round: native's palette (BridgeStyles). */
  styles?: BridgeStyles;
};

/** Messages native sends to the page. */
export type NativeToWebPayloads = {
  "walk.open": WalkOpenPayload;
  "walk.close": Record<string, never>;
  "nodes.set": { floorId: string; nodes: BridgeNode[] };
  "nodes.select": { nodeId: string | null };
  "nodeTypes.set": { nodeTypes: BridgeNodeType[] };
  "marks.set": { floorId: string; marks: BridgeMark[] };
  "tool.set": { tool: BridgeTool; nodeTypeId?: string | null; penOnly?: boolean };
  "view.fit": { fit: BridgeFit };
  "view.zoom": { percent: number };
  "view.page": { pageKey: string };
  "view.focusNode": { nodeId: string };
  "look.set": BridgeLook;
  /** Since the tools round: native's palette, whole. */
  "style.set": BridgeStyles;
  /** Since the tools round: pick this mark and bring it into view (native's Annotations list). */
  "view.focusMark": { annotationId: string };
  /** Since the tools round: native's Measure "Page scale" (the web's Measure menu Set scale). */
  "measure.setScale": Record<string, never>;
  /**
   * Since the tools round: native's More "Select multiple marks": the web's
   * Select with its lasso, so a finger drag picks marks instead of panning.
   */
  "select.multiple": Record<string, never>;
  /**
   * Since the tools round: native's strip changed the picked mark's look; the
   * page takes the look (colour, width, fill, ends, words' size and format)
   * from this stroke onto the mark as it has it now, and saves that as one of
   * its own changes (one Undo step).
   */
  "marks.restyle": { annotationId: string; stroke: unknown };
  /**
   * Since the tools round: a finished mark native built (its Counter's
   * number); the page saves it as one of its own new marks, through its own
   * save, so the page's Undo takes it back.
   */
  "marks.add": { floorId: string; pageIndex: number; kind: "pen" | "highlighter"; stroke: unknown };
  "history.undo": Record<string, never>;
  "history.redo": Record<string, never>;
  reply: BridgeReply;
};

/** Messages the page sends to native. */
export type WebToNativePayloads = {
  ready: { bridgeVersion: number; engine: "survey"; build: string };
  "walk.opened": { floorId: string; pageCount: number };
  "page.firstPaint": { pageKey: string };
  "view.changed": { pageKey: string | null; percent: number; fit: BridgeFit | null };
  "node.tap": { nodeId: string };
  /** Request: place a Node. Reply value: the saved BridgeNode. */
  "node.place": {
    floorId: string;
    pageIndex: number;
    xPct: number;
    yPct: number;
    nodeTypeId: string | null;
    clientId: string;
  };
  /** Request: move a Node (a drag keeps its page). Reply value: the saved BridgeNode. */
  "node.move": { nodeId: string; floorId?: string; pageIndex?: number; xPct: number; yPct: number };
  /** Request: delete a Node (the eraser). */
  "node.delete": { nodeId: string };
  /** Request: bring a deleted Node back (Undo). */
  "node.restore": { nodeId: string };
  /** Request: save one new mark. Reply value: the saved BridgeMark. */
  "marks.create": {
    walkthroughId: string;
    annotationId?: string;
    mutationId?: string;
    floorId: string;
    pageIndex: number;
    kind: "pen" | "highlighter";
    stroke: unknown;
  };
  /**
   * Request: change saved marks (Walkthru's annotation mutation: create,
   * update, delete, restore operations). Reply value: the rows as saved.
   */
  "marks.mutate": { walkthroughId: string; mutationId: string; operations: unknown[] };
  /** floorId and pageIndex since the tools round (a mark native hasn't read back yet). */
  "mark.comment": { annotationId: string; floorId?: string; pageIndex?: number };
  /** Since the tools round: the marks picked on the page (native's strip shows one picked mark's look). */
  "marks.selected": { annotationIds: string[] };
  /**
   * Since the tools round: a tap on a page while native's Counter is the
   * tool. `widthPx`/`heightPx` are the page's size at native's 100% (its width
   * fits the screen), so native sizes the number as its own plan does.
   */
  "page.tap": { floorId: string; pageIndex: number; xPct: number; yPct: number; widthPx: number; heightPx: number };
  "history.state": { canUndo: boolean; canRedo: boolean };
  haptic: { kind: "light" | "medium" | "success" | "warning" };
  error: { message: string; fatal: boolean };
  reply: BridgeReply;
};

export type NativeToWebType = keyof NativeToWebPayloads;
export type WebToNativeType = keyof WebToNativePayloads;

export type BridgeReply =
  | { ok: true; value: unknown }
  | { ok: false; reason: string; unreachable?: boolean };

export type BridgeEnvelope<T extends string = string, P = unknown> = {
  v: number;
  type: T;
  id?: string;
  payload: P;
};

export type NativeToWebMessage = {
  [K in NativeToWebType]: BridgeEnvelope<K, NativeToWebPayloads[K]>;
}[NativeToWebType];

export type WebToNativeMessage = {
  [K in WebToNativeType]: BridgeEnvelope<K, WebToNativePayloads[K]>;
}[WebToNativeType];

const NATIVE_TO_WEB: ReadonlySet<string> = new Set<NativeToWebType>([
  "walk.open",
  "walk.close",
  "nodes.set",
  "nodes.select",
  "nodeTypes.set",
  "marks.set",
  "tool.set",
  "view.fit",
  "view.zoom",
  "view.page",
  "view.focusNode",
  "look.set",
  "style.set",
  "view.focusMark",
  "measure.setScale",
  "select.multiple",
  "marks.restyle",
  "marks.add",
  "history.undo",
  "history.redo",
  "reply",
]);

const WEB_TO_NATIVE: ReadonlySet<string> = new Set<WebToNativeType>([
  "ready",
  "walk.opened",
  "page.firstPaint",
  "view.changed",
  "node.tap",
  "node.place",
  "node.move",
  "node.delete",
  "node.restore",
  "marks.create",
  "marks.mutate",
  "mark.comment",
  "page.tap",
  "marks.selected",
  "history.state",
  "haptic",
  "error",
  "reply",
]);

/** A message is at most this long; the page never sends a PDF over the bridge. */
export const BRIDGE_MAX_MESSAGE_BYTES = 4 * 1024 * 1024;

export function encodeBridgeMessage<T extends string>(type: T, payload: unknown, id?: string): string {
  const envelope: BridgeEnvelope = { v: PHONE_PLAN_BRIDGE_VERSION, type, payload: payload ?? {} };
  if (id) envelope.id = id;
  return JSON.stringify(envelope);
}

function parseEnvelope(raw: unknown, known: ReadonlySet<string>): BridgeEnvelope | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length > BRIDGE_MAX_MESSAGE_BYTES) return null;
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const envelope = value as Partial<BridgeEnvelope>;
  if (typeof envelope.v !== "number" || !Number.isInteger(envelope.v) || envelope.v < 1) return null;
  if (typeof envelope.type !== "string" || !known.has(envelope.type)) return null;
  if (envelope.id !== undefined && (typeof envelope.id !== "string" || !envelope.id || envelope.id.length > 128)) {
    return null;
  }
  const payload = envelope.payload ?? {};
  if (!payload || typeof payload !== "object") return null;
  if (envelope.type === "reply" && !isBridgeReply(payload)) return null;
  if (envelope.type === "reply" && !envelope.id) return null;
  return { v: envelope.v, type: envelope.type, id: envelope.id, payload };
}

/** A message from native, or null when it isn't one this page reads. */
export function parseNativeToWeb(raw: unknown): NativeToWebMessage | null {
  return parseEnvelope(raw, NATIVE_TO_WEB) as NativeToWebMessage | null;
}

/** A message from the page, or null when it isn't one native reads. */
export function parseWebToNative(raw: unknown): WebToNativeMessage | null {
  return parseEnvelope(raw, WEB_TO_NATIVE) as WebToNativeMessage | null;
}

function isBridgeReply(value: unknown): value is BridgeReply {
  if (!value || typeof value !== "object") return false;
  const reply = value as { ok?: unknown; reason?: unknown };
  if (reply.ok === true) return true;
  return reply.ok === false && typeof reply.reason === "string";
}

/** True when the page that said `ready` speaks this native's bridge. */
export function bridgeVersionSupported(ready: unknown, supported: number = PHONE_PLAN_BRIDGE_VERSION): boolean {
  const version = (ready as { bridgeVersion?: unknown } | null)?.bridgeVersion;
  return typeof version === "number" && version === supported;
}

const isFraction = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

/** A place on a page as the bridge carries it, checked (a page touch can't land outside 0..1). */
export function bridgePagePoint(
  payload: unknown,
): { floorId: string; pageIndex: number; xPct: number; yPct: number } | null {
  const point = payload as { floorId?: unknown; pageIndex?: unknown; xPct?: unknown; yPct?: unknown } | null;
  if (!point || typeof point.floorId !== "string" || !point.floorId) return null;
  if (typeof point.pageIndex !== "number" || !Number.isInteger(point.pageIndex) || point.pageIndex < 0) return null;
  if (!isFraction(point.xPct) || !isFraction(point.yPct)) return null;
  return { floorId: point.floorId, pageIndex: point.pageIndex, xPct: point.xPct, yPct: point.yPct };
}

/** A Counter tap as the bridge carries it, checked (a place on a page and the page's positive size). */
export function bridgePageTap(
  payload: unknown,
): { floorId: string; pageIndex: number; xPct: number; yPct: number; widthPx: number; heightPx: number } | null {
  const point = bridgePagePoint(payload);
  const size = payload as { widthPx?: unknown; heightPx?: unknown } | null;
  if (!point || !size) return null;
  const positive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
  if (!positive(size.widthPx) || !positive(size.heightPx)) return null;
  return { ...point, widthPx: size.widthPx, heightPx: size.heightPx };
}

const THIN_LINES: ReadonlySet<string> = new Set(["off", "thin", "medium", "thick"]);

/** A Thin PDF lines level, or "off" for anything else. */
export function bridgeThinLines(value: unknown): BridgeThinLines {
  return typeof value === "string" && THIN_LINES.has(value) ? (value as BridgeThinLines) : "off";
}

export function bridgePageKey(floorId: string, pageIndex: number): string {
  return `${floorId}:${pageIndex}`;
}

export function parseBridgePageKey(key: string): { floorId: string; pageIndex: number } | null {
  const cut = key.lastIndexOf(":");
  if (cut <= 0) return null;
  const pageIndex = Number(key.slice(cut + 1));
  if (!Number.isInteger(pageIndex) || pageIndex < 0) return null;
  return { floorId: key.slice(0, cut), pageIndex };
}

export type BridgeRequester = {
  /** Send a request and wait for its reply (or the timeout). */
  request: (type: string, payload: unknown, timeoutMs?: number) => Promise<BridgeReply>;
  /** Hand a received "reply" to its waiting request. True when one was waiting. */
  settle: (message: BridgeEnvelope) => boolean;
  /** Fail every waiting request (the other side went away). */
  failAll: (reason: string) => void;
  pending: () => number;
};

/**
 * Requests over a one-way `send`: each gets an id, and its reply settles it.
 * A request that gets no reply in time settles `{ ok: false, unreachable }`,
 * which the page treats as "kept, saves later" where its own code does.
 */
export function createBridgeRequester(
  send: (message: string) => void,
  options: { timeoutMs?: number; prefix?: string; setTimer?: typeof setTimeout; clearTimer?: typeof clearTimeout } = {},
): BridgeRequester {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const prefix = options.prefix ?? "r";
  const setTimer = options.setTimer ?? setTimeout;
  const clearTimer = options.clearTimer ?? clearTimeout;
  const waiting = new Map<string, { resolve: (reply: BridgeReply) => void; timer: ReturnType<typeof setTimeout> }>();
  let next = 0;
  return {
    request(type, payload, ms = timeoutMs) {
      next += 1;
      const id = `${prefix}${next}`;
      return new Promise<BridgeReply>((resolve) => {
        const timer = setTimer(() => {
          waiting.delete(id);
          resolve({ ok: false, reason: "No answer from the app.", unreachable: true });
        }, ms);
        waiting.set(id, { resolve, timer });
        try {
          send(encodeBridgeMessage(type, payload, id));
        } catch (error) {
          clearTimer(timer);
          waiting.delete(id);
          resolve({ ok: false, reason: error instanceof Error ? error.message : "Send failed.", unreachable: true });
        }
      });
    },
    settle(message) {
      if (message.type !== "reply" || !message.id) return false;
      const entry = waiting.get(message.id);
      if (!entry) return false;
      waiting.delete(message.id);
      clearTimer(entry.timer);
      entry.resolve(message.payload as BridgeReply);
      return true;
    },
    failAll(reason) {
      for (const [id, entry] of waiting) {
        clearTimer(entry.timer);
        entry.resolve({ ok: false, reason, unreachable: true });
        waiting.delete(id);
      }
    },
    pending: () => waiting.size,
  };
}

export function bridgeReply(id: string, reply: BridgeReply): string {
  return encodeBridgeMessage("reply", reply, id);
}

"use client";

import {
  createPinnedToolsStore,
  makePin,
  setPinKinds,
} from "@/vendor/survey-viewer/src/pinnedTools/pinnedTools";
import { usePinnedTools as usePinnedToolsJs } from "@/vendor/survey-viewer/src/pinnedTools/pinnedToolsShared";
import { DEFAULT_FONT, patchTextFormat, type TextFormatPatch } from "@/lib/text-format";
import { getCounterTool, setCounterTool } from "./counter/counter-store";
import { pagePxToPt, ptToPagePx } from "./markup-units";
import {
  DEFAULT_STROKE_STYLE_STATE,
  isShapeStyleTool,
  styleForTool,
  type StrokeStyleState,
  type StrokeStyleStore,
  type StrokeToolStyle,
} from "./stroke-layer/stroke-style-store";
import type { ToolId } from "./viewer-toolbar";

/**
 * Walkthru's side of the pinned tools bar. The bar is Survey's own
 * (vendor/survey-viewer PinnedToolsDock.jsx, KAL-990): this file names
 * Walkthru's tools for it, turns Walkthru's saved styles into the settings a
 * pin keeps, and brings over the pins saved by Walkthru's earlier bar.
 */

export type PinStyle = {
  strokeColor?: string;
  strokeOpacity?: number;
  strokeWidth?: number;
  fillColor?: string;
  fillOpacity?: number;
  lineStyle?: string;
  /** The rest of the tool's settings, by Walkthru's own names (KAL-1066). */
  more?: PinMore;
};
type PinMore = Record<string, string | number | boolean | null>;
/** The Category a Node pin drops. A null id is the Default node. */
export type NodePinRef = { nodeTypeId: string | null; name: string | null; color: string | null };
export type PinnedTool = { id: string; kind: string; style: PinStyle; ref?: NodePinRef };
export type PinnedToolsPlacement = "left" | "right" | "bottom";
export type PinnedToolsState = {
  visible: boolean;
  placement: PinnedToolsPlacement;
  compact: boolean;
  pins: PinnedTool[];
  presetBars: { name: string; pins: Omit<PinnedTool, "id">[] }[];
};
export type PinnedToolsStore = {
  getState: () => PinnedToolsState;
  subscribe: (listener: () => void) => () => void;
  addPin: (pin: PinnedTool | null, index?: number) => PinnedTool | null;
  removePin: (id: string) => void;
  setPlacement: (placement: PinnedToolsPlacement) => void;
  setVisible: (visible: boolean) => void;
};
/** What the bar reads from the open walk (Survey's viewer API, the parts it uses). */
export type PinnedToolsApi = {
  __ownerToken: object;
  lineStylePerTool: true;
  activeTool: ToolId | "laser";
  lineBorderStyle: string | undefined;
  setActiveTool: (tool: ToolId) => void;
  readToolStyle: (tool: ToolId) => PinStyle;
  writeToolStyle: (tool: ToolId, style: PinStyle) => void;
  node: NodePinRef;
  pickNodeType: (nodeTypeId: string | null) => void;
  /** Puts the tool in hand down and opens the Insert row, for a card that places from it. */
  holdInsertRow: () => void;
};

const PINNED_TOOLS_KEY = "walkthru:pinned-tools.v1";
const EARLIER_KEY = "walkthrough.viewer.favoriteTools.v1";

const DEFAULT_NODE: NodePinRef = { nodeTypeId: null, name: null, color: null };
let nodeTypesHere = new Map<string, { name: string; color: string | null }>();

/** The open walk's Categories, so a Node pin shows today's name and colour. */
export function setPinNodeTypes(nodeTypes: readonly { id: string; name: string; color: string | null }[]) {
  nodeTypesHere = new Map(nodeTypes.map(({ id, name, color }) => [id, { name, color }]));
}

export function nodePinRef(nodeTypeId: string | null): NodePinRef {
  const here = nodeTypeId ? nodeTypesHere.get(nodeTypeId) : undefined;
  return { nodeTypeId, name: here?.name ?? null, color: here?.color ?? null };
}

const nodeFace = (pin: { ref?: NodePinRef }) => {
  const ref = pin.ref ?? DEFAULT_NODE;
  return (ref.nodeTypeId ? nodeTypesHere.get(ref.nodeTypeId) : undefined) ?? ref;
};

const NODE_KIND = {
  id: "node",
  tool: "place-node",
  label: "Node",
  iconName: "node",
  group: "Insert",
  words: "device pin marker category camera place",
  plain: true,
  cleanRef(raw: Partial<NodePinRef> | null | undefined): NodePinRef {
    const text = (value: unknown) => (typeof value === "string" && value ? value.slice(0, 200) : null);
    return {
      nodeTypeId: text(raw?.nodeTypeId),
      name: text(raw?.name),
      color: typeof raw?.color === "string" && /^#[0-9a-f]{3,8}$/i.test(raw.color) ? raw.color : null,
    };
  },
  currentRef: (api: PinnedToolsApi | null | undefined) => api?.node ?? DEFAULT_NODE,
  describe(pin: { ref?: NodePinRef }) {
    const { name } = nodeFace(pin);
    return name ? `Node, ${name}` : "Node";
  },
  color: (pin: { ref?: NodePinRef }) => nodeFace(pin).color,
  onArm: (pin: { ref?: NodePinRef }, api: PinnedToolsApi) => api.pickNodeType(pin.ref?.nodeTypeId ?? null),
  isArmed: (pin: { ref?: NodePinRef }, api: PinnedToolsApi) =>
    (pin.ref?.nodeTypeId ?? null) === api.node.nodeTypeId,
};

/** Survey's list (pinnedTools.js, morePinKinds.js) by Walkthru's tool names, and the Node. */
const PIN_KINDS = [
  { id: "pen", tool: "pen", label: "Pen", iconName: "pen", group: "Draw" },
  { id: "highlighter", tool: "highlighter", label: "Highlighter", iconName: "highlighter", group: "Draw" },
  { id: "eraser", tool: "eraser", label: "Eraser", iconName: "eraser", group: "Draw" },
  { id: "rect", tool: "shape-rect", label: "Rectangle", iconName: "rect", group: "Shapes" },
  { id: "ellipse", tool: "shape-ellipse", label: "Ellipse", iconName: "ellipse", group: "Shapes" },
  { id: "polygon", tool: "shape-polygon", label: "Polygon", iconName: "polygon", group: "Shapes" },
  { id: "cloud", tool: "shape-cloud", label: "Cloud", iconName: "shapeCloud", group: "Shapes" },
  { id: "polyline", tool: "shape-polyline", label: "Polyline", iconName: "polyline", group: "Shapes" },
  { id: "line", tool: "shape-line", label: "Line", iconName: "line", group: "Shapes" },
  { id: "arrow", tool: "shape-arrow", label: "Arrow", iconName: "arrow", group: "Shapes" },
  { id: "counter", tool: "counter", label: "Counter", iconName: "counter", group: "Shapes" },
  { id: "text", tool: "text", label: "Text box", iconName: "textBox", group: "Text" },
  { id: "callout", tool: "callout", label: "Callout", iconName: "callout", group: "Text" },
  { id: "area-redact", tool: "area-redact", label: "Redact area", iconName: "areaRedactTool", group: "Text", words: "black out hide cover", plain: true },
  NODE_KIND,
  { id: "note", tool: "sticky-note", label: "Page comment", iconName: "pagePin", group: "Insert", words: "note comment sticky page", action: "note" },
  { id: "hyperlink", tool: "hyperlink", label: "Hyperlink", iconName: "hyperlink", group: "Insert", words: "link web address url", plain: true },
  { id: "audio-note", tool: "audio-note", label: "Audio note", iconName: "audioNote", group: "Insert", words: "voice sound record", action: "audio-note" },
  { id: "snapshot", tool: "snapshot", label: "Copy area", iconName: "snapshot", group: "Insert", words: "image picture snapshot screenshot", plain: true },
  { id: "signature", tool: "signature", label: "Signature", iconName: "signature", group: "Insert", words: "sign initials", action: "signature" },
  { id: "stamp", tool: "stamp", label: "Stamp", iconName: "stamp", group: "Insert", words: "approved symbol", plain: true },
  { id: "measure-length", tool: "measure-length", label: "Length", iconName: "measureLength", group: "Measure", words: "measure dimension distance ruler", plain: true },
  { id: "measure-polylength", tool: "measure-polylength", label: "Polylength", iconName: "measurePolylength", group: "Measure", words: "measure dimension distance run path", plain: true },
  { id: "measure-area", tool: "measure-area", label: "Area", iconName: "measureArea", group: "Measure", words: "measure dimension square feet size", plain: true },
  { id: "measure-perimeter", tool: "measure-perimeter", label: "Perimeter", iconName: "measurePerimeter", group: "Measure", words: "measure dimension around edge", plain: true },
  { id: "measure-angle", tool: "measure-angle", label: "Angle", iconName: "measureAngle", group: "Measure", words: "measure dimension degrees protractor", plain: true },
  { id: "measure-wallArea", tool: "measure-wall-area", label: "Wall area", iconName: "measureWallArea", group: "Measure", words: "measure dimension height square feet", plain: true },
  { id: "measure-volume", tool: "measure-volume", label: "Volume", iconName: "measureVolume", group: "Measure", words: "measure dimension depth cubic", plain: true },
  { id: "ruler", tool: "ruler", label: "Ruler", iconName: "ruler", group: "Measure", words: "straight edge", action: "ruler" },
];

/** Tools Walkthru's earlier bar could pin. Those pins stay; nobody adds a new one, as in Survey. */
const KEPT_PIN_KINDS = [
  { id: "text-highlight", tool: "text-highlight", label: "Highlight text", iconName: "textHighlight", group: "Text", plain: true },
  { id: "select", tool: "select", label: "Select", iconName: "select", group: "Select", plain: true },
  { id: "pan", tool: "pan", label: "Pan", iconName: "pan", group: "Select", plain: true },
];

// Before any store loads: a saved pin of a kind the bar doesn't know is dropped.
setPinKinds(PIN_KINDS as never, KEPT_PIN_KINDS as never);

/** Survey's settings for a tool: points and percent, and a text box's line is its border. */
export function pinStyleFromTool(tool: string, style: StrokeToolStyle): PinStyle {
  const percent = (value: number) => Math.round(value * 100);
  if (tool === "text" || tool === "callout") {
    const format = style.textFormat ?? {};
    const filled = Boolean(format.fillColor && format.fillColor !== "transparent");
    return {
      strokeColor: format.borderColor ?? "#000000",
      strokeOpacity: percent(format.borderOpacity ?? 1),
      strokeWidth: pagePxToPt(format.borderWidth ?? 1),
      fillColor: filled ? format.fillColor : "#ffffff",
      fillOpacity: filled ? percent(format.fillOpacity ?? 1) : 0,
      lineStyle: format.lineStyle ?? "solid",
      more: moreFromTool(tool, style),
    };
  }
  return {
    strokeColor: style.color,
    strokeOpacity: percent(style.opacity),
    strokeWidth: pagePxToPt(style.widthPx),
    fillColor: style.fillColor ?? "#ffffff",
    fillOpacity: style.fillColor ? percent(style.fillOpacity ?? 1) : 0,
    lineStyle: style.lineStyle ?? "solid",
    more: moreFromTool(tool, style),
  };
}

/**
 * What a tool has beyond colour, width, fill and line style, so two pins of one
 * tool can differ in it too. A setting that is off is written down as off:
 * putting the pin on must turn it off again.
 */
function moreFromTool(tool: string, style: StrokeToolStyle): PinMore {
  if (tool === "text" || tool === "callout") {
    const format = style.textFormat ?? {};
    return {
      color: style.color,
      opacity: style.opacity,
      widthPx: style.widthPx,
      bold: format.bold === true,
      italic: format.italic === true,
      underline: format.underline === true,
      strike: format.strike === true,
      textAlign: format.textAlign ?? "left",
      verticalAlign: format.verticalAlign ?? (tool === "callout" ? "middle" : "top"),
      fontFamily: format.fontFamily ?? DEFAULT_FONT,
      arrowheadStyle: format.arrowheadStyle ?? null,
      cloudIntensity: format.cloudIntensity ?? null,
    };
  }
  if (tool === "highlighter") return { penType: style.penType ?? "basic", blendMode: style.blendMode ?? null };
  if (!isShapeStyleTool(tool)) return { penType: style.penType ?? "basic" };
  return {
    startArrowhead: style.startArrowhead ?? "none",
    endArrowhead: style.endArrowhead ?? "none",
    hatch: style.hatch ?? null,
    curved: style.curved === true,
    cloudIntensity: style.cloudIntensity ?? null,
  };
}

export function readPinStyle(state: StrokeStyleState, tool: string): PinStyle {
  if (tool === "eraser") return { strokeWidth: state.eraser.radiusPx * 2, more: { mode: state.eraser.mode } };
  // A Counter keeps its look in its own store: the pin is its fill, the number
  // its line colour, and its size stands where other tools have a width.
  if (tool === "counter") {
    const counter = getCounterTool();
    return {
      strokeColor: counter.numberColor,
      strokeOpacity: 100,
      strokeWidth: counter.sizePt,
      fillColor: counter.pinColor,
      fillOpacity: Math.round(counter.pinOpacity * 100),
    };
  }
  return pinStyleFromTool(tool, styleForTool(state, tool));
}

export function writePinStyle(store: StrokeStyleStore, tool: string, pin: PinStyle) {
  if (tool === "eraser") {
    const { mode } = pin.more ?? {};
    store.setEraserSettings({
      ...(pin.strokeWidth !== undefined ? { radiusPx: pin.strokeWidth / 2 } : {}),
      ...(mode === "partial" || mode === "entire" ? { mode } : {}),
    });
    return;
  }
  if (tool === "counter") {
    // Pins saved before Dec 27 held the pen's settings, with no fill.
    if (!pin.fillColor || !((pin.fillOpacity ?? 100) > 0)) return;
    setCounterTool({
      pinColor: pin.fillColor,
      pinOpacity: (pin.fillOpacity ?? 100) / 100,
      ...(pin.strokeColor !== undefined ? { numberColor: pin.strokeColor } : {}),
      ...(pin.strokeWidth !== undefined ? { sizePt: pin.strokeWidth } : {}),
    });
    return;
  }
  const current = styleForTool(store.getState(), tool);
  const filled = (pin.fillOpacity ?? 100) > 0;
  if (tool === "text" || tool === "callout") {
    const border = pin.strokeOpacity === 0 ? "none" : pin.strokeColor;
    let format = patchTextFormat(current.textFormat, {
      ...(border !== undefined ? { borderColor: border } : {}),
      ...(pin.strokeWidth !== undefined ? { borderWidth: ptToPagePx(pin.strokeWidth) } : {}),
      ...(pin.fillColor !== undefined ? { fillColor: filled ? pin.fillColor : null } : {}),
      ...(pin.lineStyle !== undefined ? { lineStyle: pin.lineStyle as StrokeToolStyle["lineStyle"] } : {}),
    });
    format = patchTextFormat(format, {
      ...(border !== "none" && pin.strokeOpacity !== undefined ? { borderOpacity: pin.strokeOpacity / 100 } : {}),
      ...(filled && pin.fillOpacity !== undefined ? { fillOpacity: pin.fillOpacity / 100 } : {}),
    });
    const { color, opacity, widthPx, ...words } = pin.more ?? {};
    // The store checks each value again, so a damaged pin can't break the tool.
    store.setToolStyle(tool, {
      textFormat: patchTextFormat(format, words as TextFormatPatch),
      ...(pin.more ? ({ color, opacity, widthPx } as Partial<StrokeToolStyle>) : {}),
    });
    return;
  }
  store.setToolStyle(tool, {
    ...(pin.more as Partial<StrokeToolStyle> | undefined),
    ...(pin.strokeColor !== undefined ? { color: pin.strokeColor } : {}),
    ...(pin.strokeOpacity !== undefined ? { opacity: pin.strokeOpacity / 100 } : {}),
    ...(pin.strokeWidth !== undefined ? { widthPx: ptToPagePx(pin.strokeWidth) } : {}),
    ...(pin.fillColor !== undefined && isShapeStyleTool(tool)
      ? filled
        ? { fillColor: pin.fillColor, fillOpacity: (pin.fillOpacity ?? 100) / 100 }
        : { fillColor: undefined, fillOpacity: undefined }
      : {}),
    ...(pin.lineStyle !== undefined ? { lineStyle: pin.lineStyle as StrokeToolStyle["lineStyle"] } : {}),
  });
}

type EarlierPin = {
  id?: unknown;
  tool?: unknown;
  strokeStyle?: StrokeToolStyle;
  eraserSettings?: { radiusPx?: number; mode?: unknown };
  nodeTypeId?: string | null;
};
type EarlierSet = { id?: unknown; name?: unknown; favorites?: EarlierPin[] };

function pinFromEarlier(raw: EarlierPin): PinnedTool | null {
  const kind = [...PIN_KINDS, ...KEPT_PIN_KINDS].find((entry) => entry.tool === raw?.tool);
  if (!kind) return null;
  const style =
    raw.tool === "eraser"
      ? { strokeWidth: Number(raw.eraserSettings?.radiusPx ?? DEFAULT_STROKE_STYLE_STATE.eraser.radiusPx) * 2, more: { mode: raw.eraserSettings?.mode === "entire" ? "entire" : "partial" } }
      : pinStyleFromTool(kind.tool, {
          ...styleForTool(DEFAULT_STROKE_STYLE_STATE, kind.tool),
          ...(raw.strokeStyle && typeof raw.strokeStyle === "object" ? raw.strokeStyle : {}),
        });
  const id = typeof raw.id === "string" && raw.id ? raw.id : undefined;
  return makePin(kind.id, style, id, nodePinRef(raw.nodeTypeId ?? null) as never) as PinnedTool | null;
}

/** Walkthru's earlier bar put one Pen there itself; untouched, it was nobody's choice. */
function isStarterPen(pins: EarlierPin[]) {
  const { color, widthPx, opacity } = DEFAULT_STROKE_STYLE_STATE.pen;
  const [pen] = pins;
  return (
    pins.length === 1 &&
    pen?.id === "default-pen" &&
    (!pen.strokeStyle ||
      (pen.strokeStyle.color === color && pen.strokeStyle.widthPx === widthPx && pen.strokeStyle.opacity === opacity))
  );
}

/** The earlier bar's saved state as this one's; its tool sets become preset bars. */
export function pinnedToolsFromEarlier(raw: unknown): object | null {
  if (!raw || typeof raw !== "object") return null;
  const earlier = raw as {
    visible?: unknown;
    placement?: unknown;
    floatingPosition?: { xPct?: unknown };
    favorites?: EarlierPin[];
    toolSets?: EarlierSet[];
    activeToolSetId?: unknown;
  };
  const sets = (Array.isArray(earlier.toolSets) ? earlier.toolSets : []).filter((set) =>
    Array.isArray(set?.favorites),
  );
  const active = sets.find((set) => set.id === earlier.activeToolSetId) ?? sets[0];
  const favorites = active?.favorites ?? (Array.isArray(earlier.favorites) ? earlier.favorites : []);
  const convert = (pins: EarlierPin[]) =>
    isStarterPen(pins) ? [] : pins.map(pinFromEarlier).filter((pin): pin is PinnedTool => pin !== null);
  return {
    visible: earlier.visible !== false,
    placement:
      earlier.placement === "floating"
        ? Number(earlier.floatingPosition?.xPct) < 0.5
          ? "left"
          : "right"
        : earlier.placement,
    pins: convert(favorites),
    presetBars:
      sets.length > 1
        ? sets.map((set) => ({ name: set.name, pins: convert(set.favorites ?? []) }))
        : [],
  };
}

function bringOverEarlierPins(storage: Storage) {
  if (storage.getItem(PINNED_TOOLS_KEY) !== null) return;
  const saved = storage.getItem(EARLIER_KEY);
  if (!saved) return;
  const next = pinnedToolsFromEarlier(JSON.parse(saved));
  if (next) storage.setItem(PINNED_TOOLS_KEY, JSON.stringify(next));
}

export function createWalkthruPinnedToolsStore(): PinnedToolsStore {
  try {
    bringOverEarlierPins(window.localStorage);
  } catch {
    // Blocked storage or an unreadable save: the bar starts empty.
  }
  return createPinnedToolsStore({ key: PINNED_TOOLS_KEY }) as unknown as PinnedToolsStore;
}

let sharedStore: PinnedToolsStore | null = null;
export function getPinnedToolsStore(): PinnedToolsStore {
  sharedStore ??= createWalkthruPinnedToolsStore();
  return sharedStore;
}

export function usePinnedTools(store: PinnedToolsStore = getPinnedToolsStore()): PinnedToolsState {
  return usePinnedToolsJs(store as never) as unknown as PinnedToolsState;
}

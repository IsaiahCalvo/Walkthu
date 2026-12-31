// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCounterTool, setCounterTool } from "./counter/counter-store";
import { PinnedToolsDock } from "./pinned-tools-dock";
import { createWalkthruPinnedToolsStore, readPinStyle, writePinStyle, type PinnedToolsStore } from "./pinned-tools";
import {
  DEFAULT_STROKE_STYLE_STATE,
  createStrokeStyleStore,
  getStrokeStyleStore,
} from "./stroke-layer/stroke-style-store";
import type { ToolId } from "./viewer-toolbar";

const CAMERA = { id: "cam", name: "Camera", color: "#3b82f6" } as never;

function Harness({ store }: { store: PinnedToolsStore }) {
  const [tool, setTool] = useState<ToolId>("pan");
  const [nodeType, setNodeType] = useState<string | null>(null);
  return (
    <>
      <output>{`${tool} ${nodeType}`}</output>
      <button type="button" onClick={() => setTool("highlighter")}>Other tool</button>
      <PinnedToolsDock
        nodeTypes={[CAMERA]}
        activeTool={tool}
        onToolChange={setTool}
        selectedNodeTypeId={nodeType}
        onNodeTypeChange={setNodeType}
        store={store}
      />
    </>
  );
}
const state = () => screen.getByRole("status").textContent;
const pinButton = (name: RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  window.localStorage.clear();
  getStrokeStyleStore().setToolStyle("shape-rect", DEFAULT_STROKE_STYLE_STATE.shapes["shape-rect"]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the pinned tools bar (Survey's, KAL-990)", () => {
  it("starts empty on the right with Survey's picker and Walkthru's Node", () => {
    render(<Harness store={createWalkthruPinnedToolsStore()} />);
    expect(screen.getByRole("toolbar", { name: "Pinned tools" }).dataset.placement).toBe("right");
    fireEvent.click(screen.getByRole("button", { name: "Pin a tool" }));
    // One tab for each tool group (KAL-1064).
    const tabs = within(screen.getByRole("tablist", { name: "Tool groups" })).getAllByRole("tab");
    const kinds = tabs.flatMap((tab) => {
      fireEvent.click(tab);
      return [...document.querySelectorAll<HTMLElement>("[data-pin-kind]")].map((el) => el.dataset.pinKind);
    });
    expect(kinds).toEqual([
      "pen", "highlighter", "eraser", "rect", "ellipse", "polygon", "cloud", "polyline", "line", "arrow",
      "counter", "text", "callout", "area-redact",
      "image", "node", "note", "hyperlink", "audio-note", "snapshot", "signature", "stamp",
      "measure-length", "measure-polylength", "measure-area", "measure-perimeter", "measure-angle",
      "measure-wallArea", "measure-volume", "ruler",
    ]);
  });

  it("lends the tool the pin's settings, and gives its own back after", () => {
    const store = createWalkthruPinnedToolsStore();
    store.addPin({ id: "r", kind: "rect", style: { strokeColor: "#0000ff", strokeWidth: 6, lineStyle: "dashed", fillColor: "#ffff00", fillOpacity: 40 } });
    const own = getStrokeStyleStore().getState().shapes["shape-rect"];
    render(<Harness store={store} />);
    fireEvent.click(pinButton(/^Pinned Rectangle/));
    expect(state()).toBe("shape-rect null");
    expect(getStrokeStyleStore().getState().shapes["shape-rect"]).toMatchObject({
      color: "#0000ff", widthPx: 8, lineStyle: "dashed", fillColor: "#ffff00", fillOpacity: 0.4,
    });
    expect(pinButton(/^Pinned Rectangle/).getAttribute("aria-pressed")).toBe("true");

    act(() => getStrokeStyleStore().setToolStyle("shape-rect", { color: "#00ff00" }));
    expect(store.getState().pins[0]!.style.strokeColor).toBe("#00ff00");

    fireEvent.click(screen.getByRole("button", { name: "Other tool" }));
    expect(getStrokeStyleStore().getState().shapes["shape-rect"]).toEqual(own);
    expect(store.getState().pins[0]!.style).toMatchObject({ strokeColor: "#00ff00", strokeWidth: 6 });
  });

  it("a Node pin holds its Category, and is lit only while that one is picked", () => {
    const store = createWalkthruPinnedToolsStore();
    store.addPin({ id: "n", kind: "node", style: {}, ref: { nodeTypeId: "cam", name: "Old name", color: null } });
    store.addPin({ id: "d", kind: "node", style: {}, ref: { nodeTypeId: null, name: null, color: null } });
    render(<Harness store={store} />);
    fireEvent.click(pinButton(/^Pinned Node, Camera$/));
    expect(state()).toBe("place-node cam");
    expect(pinButton(/^Pinned Node, Camera$/).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(pinButton(/^Pinned Node$/));
    expect(state()).toBe("place-node null");
    expect(pinButton(/^Pinned Node, Camera$/).getAttribute("aria-pressed")).toBe("false");
  });

  it("a press only picks a pin; its row has three icons, and Settings asks for the tool's own (KAL-1066)", () => {
    const store = createWalkthruPinnedToolsStore();
    store.addPin({ id: "p", kind: "pen", style: { strokeColor: "#ff0000", strokeWidth: 3 } });
    store.addPin({ id: "n", kind: "node", style: {}, ref: { nodeTypeId: null, name: null, color: null } });
    const asked = vi.fn();
    const onAsk = (event: Event) => asked((event as CustomEvent).detail);
    window.addEventListener("kv-open-tool-settings", onAsk);
    render(<Harness store={store} />);
    fireEvent.click(pinButton(/^Pinned Pen/));
    expect(screen.queryAllByRole("menuitem")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Other tool" }));

    fireEvent.contextMenu(pinButton(/^Pinned Pen/));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual(["Duplicate", "Unpin", "Settings"]);
    // Each one is drawn: the bar's icons come from Walkthru's own list.
    for (const item of items) expect(item.querySelector("svg path"), item.getAttribute("aria-label")!).not.toBeNull();
    fireEvent.click(items[2]!);
    expect(state()).toBe("pen null");
    expect(asked).toHaveBeenCalledWith(expect.objectContaining({ tool: "pen" }));
    window.removeEventListener("kv-open-tool-settings", onAsk);

    fireEvent.contextMenu(pinButton(/^Pinned Node/));
    expect(screen.getAllByRole("menuitem").map((item) => item.getAttribute("aria-label"))).toEqual(["Duplicate", "Unpin"]);
  });

  it("on a phone it is a small bar at the foot that folds to a pin", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    }));
    const store = createWalkthruPinnedToolsStore();
    render(<Harness store={store} />);
    const bar = screen.getByRole("toolbar", { name: "Pinned tools" });
    expect(bar.dataset.placement).toBe("bottom");
    expect(bar.hasAttribute("data-viewer-occluder")).toBe(true);
    expect(screen.queryByRole("button", { name: "Move pinned tools" })).toBeNull();
    cleanup();
    store.setVisible(false);
    render(<Harness store={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Show pinned tools" }));
    expect(store.getState().visible).toBe(true);
  });
});

describe("a pin's settings", () => {
  it.each(["pen", "highlighter", "eraser", "shape-rect", "shape-line", "shape-cloud", "text", "callout"])(
    "come back the same after a trip through %s",
    (tool) => {
      const store = createStrokeStyleStore();
      const before = store.getState();
      writePinStyle(store, tool, readPinStyle(before, tool));
      expect(readPinStyle(store.getState(), tool)).toEqual(readPinStyle(before, tool));
      const pin = { ...readPinStyle(before, tool), strokeWidth: 12 };
      writePinStyle(store, tool, pin);
      expect(readPinStyle(store.getState(), tool)).toEqual(pin);
    },
  );
});

describe("two pins of one tool", () => {
  it("each keep their own pen type, arrowheads, words and eraser mode (KAL-1066)", () => {
    const store = createStrokeStyleStore();
    const trip = (tool: string, set: () => void) => {
      const before = readPinStyle(store.getState(), tool);
      set();
      const after = readPinStyle(store.getState(), tool);
      expect(after).not.toEqual(before);
      writePinStyle(store, tool, before);
      expect(readPinStyle(store.getState(), tool)).toEqual(before);
      writePinStyle(store, tool, after);
      expect(readPinStyle(store.getState(), tool)).toEqual(after);
    };
    trip("pen", () => store.setPenStyle({ penType: "pro" }));
    trip("highlighter", () => store.setHighlighterStyle({ blendMode: "uniform" }));
    trip("eraser", () => store.setEraserSettings({ mode: "entire" }));
    trip("shape-arrow", () => store.setToolStyle("shape-arrow", { startArrowhead: "square", endArrowhead: "none" }));
    trip("shape-polyline", () => store.setToolStyle("shape-polyline", { curved: true }));
    trip("shape-cloud", () => store.setToolStyle("shape-cloud", { cloudIntensity: 9 }));
    trip("text", () => store.setToolStyle("text", {
      color: "#0000ff", widthPx: 32, textFormat: { bold: true, textAlign: "center", verticalAlign: "bottom", borderColor: "#000000" },
    }));
    trip("callout", () => store.setToolStyle("callout", { textFormat: { ...store.getState().callout.textFormat, arrowheadStyle: "square" } }));
  });

  it("a pin saved before it kept these leaves them alone", () => {
    const store = createStrokeStyleStore();
    store.setPenStyle({ penType: "pro" });
    writePinStyle(store, "pen", { strokeColor: "#0000ff", strokeWidth: 3 });
    expect(store.getState().pen).toMatchObject({ color: "#0000ff", penType: "pro" });
  });
});

describe("a pinned Counter", () => {
  it("shows and keeps the Counter's own colours and size, not the pen's", () => {
    const strokes = createStrokeStyleStore();
    setCounterTool({ pinColor: "#22c55e", numberColor: "#111111", sizePt: 20, pinOpacity: 1 });
    const pin = readPinStyle(strokes.getState(), "counter");
    expect(pin).toEqual({ fillColor: "#22c55e", fillOpacity: 100, strokeColor: "#111111", strokeOpacity: 100, strokeWidth: 20 });
    setCounterTool({ pinColor: "#ef4444", numberColor: "#ffffff", sizePt: 14 });
    writePinStyle(strokes, "counter", pin);
    expect(getCounterTool()).toMatchObject({ pinColor: "#22c55e", numberColor: "#111111", sizePt: 20 });
    // A pin saved before it had the Counter's own look changes nothing.
    writePinStyle(strokes, "counter", { strokeColor: "#ff0000", strokeWidth: 3, fillColor: "#ffffff", fillOpacity: 0 });
    expect(getCounterTool()).toMatchObject({ pinColor: "#22c55e", sizePt: 20 });
  });
});

describe("pins saved by the earlier bar", () => {
  const save = (value: object) =>
    window.localStorage.setItem("walkthrough.viewer.favoriteTools.v1", JSON.stringify(value));
  const pen = { id: "default-pen", tool: "pen", label: "Pen", strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen };

  it("come over with their colours, their place and their tool sets", () => {
    save({
      visible: false,
      placement: "left",
      activeToolSetId: "b",
      toolSets: [
        { id: "a", name: "Site", favorites: [{ id: "1", tool: "eraser", eraserSettings: { radiusPx: 12, mode: "partial" } }] },
        { id: "b", name: "Red lines", favorites: [
          { id: "2", tool: "shape-cloud", strokeStyle: { color: "#0000ff", widthPx: 4, opacity: 0.5 } },
          { id: "3", tool: "place-node", nodeTypeId: "cam" },
          { id: "4", tool: "stamp" },
        ] },
      ],
    });
    const state = createWalkthruPinnedToolsStore().getState();
    expect(state).toMatchObject({ visible: false, placement: "left" });
    expect(state.pins.map((pin) => pin.kind)).toEqual(["cloud", "node", "stamp"]);
    expect(state.pins[0]!.style).toMatchObject({ strokeColor: "#0000ff", strokeWidth: 3, strokeOpacity: 50 });
    expect(state.pins[1]!.ref?.nodeTypeId).toBe("cam");
    expect(state.presetBars.map((bar) => [bar.name, bar.pins.length])).toEqual([["Site", 1], ["Red lines", 3]]);
    expect(state.presetBars[0]!.pins[0]!.style.strokeWidth).toBe(24);
  });

  it("leaves out the Pen it put there itself, and never overwrites the new list", () => {
    save({ visible: true, placement: "right", favorites: [pen] });
    const store = createWalkthruPinnedToolsStore();
    expect(store.getState().pins).toEqual([]);
    store.addPin({ id: "x", kind: "line", style: {} });
    expect(createWalkthruPinnedToolsStore().getState().pins.map((pin) => pin.kind)).toEqual(["line"]);
  });

  it("starts empty when the save can't be read", () => {
    window.localStorage.setItem("walkthrough.viewer.favoriteTools.v1", "{oops");
    expect(createWalkthruPinnedToolsStore().getState().pins).toEqual([]);
  });
});

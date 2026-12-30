// @vitest-environment jsdom
// The plan screen on Survey's engine (KAL-953 step 2), with the WebView as a
// stand-in that records what native injects and lets the test speak as the
// page: the page says ready, native opens the floor, saves go through the
// handlers and their replies go back; without a pack, with another bridge
// version or after two lost page processes the screen goes back to native.
import { act, createElement as h, type ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { encodeBridgeMessage, parseNativeToWeb, type NativeToWebMessage } from "@walkthrough/shared";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const page = vi.hoisted(() => ({
  props: null as null | Record<string, unknown>,
  injected: [] as string[],
  mounts: 0,
}));
vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  return {
    View: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
    ActivityIndicator: () => createElement("progress"),
    Platform: { OS: "ios" },
    Keyboard: { addListener: () => ({ remove: () => {} }) },
  };
});
vi.mock("react-native-webview", async () => {
  const React = await import("react");
  const WebView = React.forwardRef((props: Record<string, unknown>, ref) => {
    page.props = props;
    React.useEffect(() => {
      page.mounts += 1;
    }, []);
    React.useImperativeHandle(ref, () => ({ injectJavaScript: (code: string) => page.injected.push(code) }));
    return React.createElement("iframe");
  });
  return { WebView };
});
vi.mock("@/appearance", () => ({ useTheme: () => ({ colors: new Proxy({}, { get: (_t, name) => String(name) }) }) }));
vi.mock("@/lib/releaseChannel", () => ({ mobileReleaseChannel: () => "nightly" }));
const fx = vi.hoisted(() => ({ bundle: vi.fn(), source: vi.fn() }));
vi.mock("@/lib/phonePlanBundle", () => ({ phonePlanBundle: fx.bundle }));
vi.mock("@/lib/planSource", () => ({ planSource: fx.source }));
vi.mock("@/lib/phonePlanIcons", () => ({
  iconsForPage: async (urls: Record<string, string>, root: string) =>
    Object.fromEntries(Object.entries(urls).map(([path]) => [path, `${root}icons/${path}`])),
}));

import { EnginePlanView, type EnginePlanViewProps } from "./EnginePlanView";

const bundle = {
  root: "file:///docs/phone-plan-root/",
  folder: "file:///docs/phone-plan-root/page/abc/",
  entry: "file:///docs/phone-plan-root/page/abc/phone-plan.html",
  manifest: { hash: "abc", bridgeVersion: 1, entry: "phone-plan.html", files: 1, bytes: 1, build: "b" },
};
const node = {
  id: "n1", walkthrough_id: "w", floor_id: "f", title: "C-1", x: 50, y: 25, page_index: 0, recording_ms: 0,
  synced: 1, base_updated_at: "t", deleted_at: null, node_type_id: null, location: null,
};

function props(overrides: Partial<EnginePlanViewProps> = {}): EnginePlanViewProps {
  return {
    userId: "u", walkthroughId: "w", floorId: "f", assetId: "a", photo: false,
    sheets: [{ pageIndex: 0 }, { pageIndex: 1, rotation: 90 }], pageIndex: 1,
    nodes: [node], nodeTypes: [], iconUrls: {}, marks: [], marksHidden: false,
    tool: "select", nodeTypeId: null, penOnly: false, readOnly: false, darkPages: false, selectedNodeId: null,
    thinLines: "off", paper: "none",
    styles: { tools: { pen: { color: "#000000", widthPx: 2 } }, eraser: { radiusPx: 10, mode: "entire" } },
    jump: null, focus: null, history: null,
    onTapNode: vi.fn(),
    onPlaceNode: vi.fn(async (p) => ({ ...node, id: "n2", page_index: p.pageIndex, x: p.xPct * 100, y: p.yPct * 100 })),
    onMoveNode: vi.fn(async () => node),
    onDeleteNode: vi.fn(async () => true),
    onMutateMarks: vi.fn(async (m) => ({ ok: true as const, mutationId: m.mutationId, annotations: [], marks: [] })),
    onFallback: vi.fn(),
    ...overrides,
  };
}

/** What native injected into the page, read back as bridge messages. */
function received(): NativeToWebMessage[] {
  return page.injected.map((code) => {
    const raw = JSON.parse(code.slice(code.indexOf("receive(") + 8, code.lastIndexOf(");true;"))) as string;
    return parseNativeToWeb(raw)!;
  });
}

async function fromPage(type: string, payload: unknown, id?: string, url = bundle.entry) {
  await act(async () => {
    (page.props!.onMessage as (e: { nativeEvent: { data: string; url: string } }) => void)({
      nativeEvent: { data: encodeBridgeMessage(type, payload, id), url },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  page.props = null;
  page.injected = [];
  page.mounts = 0;
  fx.bundle.mockResolvedValue(bundle);
  fx.source.mockResolvedValue({ kind: "pdf", url: "file:///docs/phone-plan-root/plans/f/source-a.pdf", local: true });
});
afterEach(cleanup);

async function mount(p = props()) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(h(EnginePlanView, p));
  });
  return view;
}

it("loads the page from the phone's files and opens the floor once the page says ready", async () => {
  const p = props();
  await mount(p);
  expect(page.props).toMatchObject({
    source: { uri: bundle.entry },
    allowFileAccess: true,
    allowFileAccessFromFileURLs: true,
    // The page reads its own root, never the rest of the app's files.
    allowingReadAccessToURL: "file:///docs/phone-plan-root/",
    setSupportMultipleWindows: false,
    injectedJavaScriptBeforeContentLoaded: 'window.__WALKTHRU_RELEASE_CHANNEL__="nightly";true;',
  });
  expect(page.props).not.toHaveProperty("allowUniversalAccessFromFileURLs");
  const stay = page.props!.onShouldStartLoadWithRequest as (r: { url: string }) => boolean;
  expect(stay({ url: bundle.entry })).toBe(true);
  expect(stay({ url: "https://example.com/" })).toBe(false);
  expect(received()).toEqual([]);

  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  const open = received().find((m) => m.type === "walk.open");
  expect(open?.payload).toMatchObject({
    walkthroughId: "w",
    floorId: "f",
    source: { pdfUrl: "file:///docs/phone-plan-root/plans/f/source-a.pdf", assetId: "a" },
    pageKey: "f:1",
    tool: "select",
    pages: [
      { key: "f:0", kind: "pdf", sourcePageIndex: 0 },
      { key: "f:1", kind: "pdf", sourcePageIndex: 1, turn: 90 },
    ],
    nodes: [{ id: "n1", floorId: "f", pageIndex: 0, xPct: 0.5, yPct: 0.25 }],
  });
  expect(p.onFallback).not.toHaveBeenCalled();
});

it("places a Node through native and replies to the page with it", async () => {
  const p = props();
  await mount(p);
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  await fromPage("node.place", { floorId: "f", pageIndex: 1, xPct: 0.2, yPct: 0.4, nodeTypeId: null, clientId: "k" }, "w9");
  expect(p.onPlaceNode).toHaveBeenCalledWith({ floorId: "f", pageIndex: 1, xPct: 0.2, yPct: 0.4, nodeTypeId: null });
  const reply = received().find((m) => m.type === "reply" && m.id === "w9");
  expect(reply?.payload).toMatchObject({ ok: true, value: { id: "n2", pageIndex: 1 } });

  await fromPage("node.tap", { nodeId: "n1" });
  expect(p.onTapNode).toHaveBeenCalledWith("n1");
  // A message from anywhere but the bundled page is not read.
  await fromPage("node.tap", { nodeId: "n7" }, undefined, "https://example.com/");
  expect(p.onTapNode).not.toHaveBeenCalledWith("n7");
});

it("follows native's tool and Undo once the floor is open", async () => {
  const p = props();
  const view = await mount(p);
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, tool: "pen", history: { direction: "undo", key: 1 } }));
  });
  const types = received().map((m) => m.type);
  expect(types).toContain("tool.set");
  expect(types).toContain("history.undo");
  expect(received().find((m) => m.type === "tool.set")?.payload).toMatchObject({ tool: "pen" });
});

it("goes back to the native plan screen without a pack, for another bridge, or with no PDF", async () => {
  fx.bundle.mockResolvedValueOnce(null);
  const none = props();
  await mount(none);
  expect(none.onFallback).toHaveBeenCalledWith("no-pack", undefined);
  cleanup();

  const other = props();
  await mount(other);
  await fromPage("ready", { bridgeVersion: 2, engine: "survey", build: "b" });
  expect(other.onFallback).toHaveBeenCalledWith("bridge-version", undefined);
  cleanup();

  fx.source.mockResolvedValueOnce({ kind: "none", reason: "Couldn’t open the plan. Check your connection and access." });
  const offline = props();
  await mount(offline);
  expect(offline.onFallback).toHaveBeenCalledWith("no-source", "Couldn’t open the plan. Check your connection and access.");
});

it("reloads the page after a lost page process, and gives up after two in a minute", async () => {
  const p = props();
  await mount(p);
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  const mountsBefore = page.mounts;
  await act(async () => {
    (page.props!.onContentProcessDidTerminate as () => void)();
  });
  expect(page.mounts).toBe(mountsBefore + 1);
  expect(p.onFallback).not.toHaveBeenCalled();
  await act(async () => {
    (page.props!.onContentProcessDidTerminate as () => void)();
  });
  expect(p.onFallback).toHaveBeenCalledWith("crashed", undefined);
});

it("goes back to the native plan screen when the page opens the floor but never paints", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const p = props();
    await mount(p);
    await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
    expect(received().some((m) => m.type === "walk.open")).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(14_000);
    });
    expect(p.onFallback).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    expect(p.onFallback).toHaveBeenCalledWith("timeout", "The plan didn't draw in time.");
    cleanup();

    // A page that paints in time stays.
    const drawn = props();
    await mount(drawn);
    await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
    await fromPage("page.firstPaint", { pageKey: "f:1" });
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(drawn.onFallback).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("draws Category icons from copies under the page's root, and keeps Place Node with view-only marks", async () => {
  const p = props({
    readOnly: true,
    tool: "place-node",
    iconUrls: { "cam.png": "file:///docs/category-icons/cam.png" },
    nodeTypes: [{ id: "c", walkthrough_id: null, template_id: "t", name: "Camera", color: "#f00", sort_order: 0, icon_storage_path: "cam.png" }],
  });
  const view = await mount(p);
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  const open = received().find((m) => m.type === "walk.open");
  expect(open?.payload).toMatchObject({ tool: "place-node", readOnly: true });
  const icons = received()
    .filter((m) => m.type === "walk.open" || m.type === "nodeTypes.set")
    .map((m) => (m.payload as { nodeTypes: Array<{ iconUrl: string | null }> }).nodeTypes[0]?.iconUrl);
  expect(icons.at(-1)).toBe("file:///docs/phone-plan-root/icons/cam.png");
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, tool: "pen" }));
  });
  expect(received().filter((m) => m.type === "tool.set").at(-1)?.payload).toMatchObject({ tool: "pan" });
});

it("opens with native's palette, page looks and Stylus only, and sends each change", async () => {
  const p = props({ penOnly: true, darkPages: true, thinLines: "medium", paper: "notebook" });
  const view = await mount(p);
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  expect(received().find((m) => m.type === "walk.open")?.payload).toMatchObject({
    penOnly: true,
    darkPages: true,
    thinLines: "medium",
    paper: "notebook",
    styles: { tools: { pen: { color: "#000000", widthPx: 2 } }, eraser: { radiusPx: 10, mode: "entire" } },
  });
  page.injected = [];
  // The same palette in a new object sends nothing.
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, styles: JSON.parse(JSON.stringify(p.styles)) }));
  });
  expect(received().some((m) => m.type === "style.set")).toBe(false);
  const styles = { tools: { pen: { color: "#ef4444", widthPx: 4 } }, eraser: { radiusPx: 16, mode: "entire" as const } };
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, styles, thinLines: "off", paper: "graph-quarter-in", penOnly: false }));
  });
  expect(received().find((m) => m.type === "style.set")?.payload).toEqual(styles);
  expect(received().find((m) => m.type === "look.set")?.payload).toEqual({ darkPages: true, thinLines: "off", paper: "graph-quarter-in" });
  expect(received().find((m) => m.type === "tool.set")?.payload).toMatchObject({ penOnly: false });
});

it("asks the page to pick a listed mark, set the page scale and pick several, once per ask", async () => {
  const p = props();
  const view = await mount(p);
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  const asks = { focusMark: { annotationId: "m1", key: 1 }, measureScale: { key: 1 }, selectMultiple: { key: 1 } };
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, ...asks }));
  });
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, ...asks, tool: "pen" }));
  });
  expect(received().filter((m) => m.type === "view.focusMark").map((m) => m.payload)).toEqual([{ annotationId: "m1" }]);
  expect(received().filter((m) => m.type === "measure.setScale")).toHaveLength(1);
  expect(received().filter((m) => m.type === "select.multiple")).toHaveLength(1);
});

it("lets the iOS keyboard come up for the page's text boxes", async () => {
  await mount();
  expect(page.props).toMatchObject({ keyboardDisplayRequiresUserAction: false });
});

it("hands a Comment, a Counter tap and a Node's Undo to native", async () => {
  const onCommentMark = vi.fn();
  const onCountTap = vi.fn();
  const onRestoreNode = vi.fn(async () => node);
  const p = props({ onCommentMark, onCountTap, onRestoreNode });
  await mount(p);
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  await fromPage("mark.comment", { annotationId: "m1", floorId: "f", pageIndex: 1 });
  expect(onCommentMark).toHaveBeenCalledWith({ annotationId: "m1", floorId: "f", pageIndex: 1 });
  const tap = { floorId: "f", pageIndex: 1, xPct: 0.5, yPct: 0.5, widthPx: 390, heightPx: 505 };
  await fromPage("page.tap", tap);
  // A tap on another floor's page isn't this screen's.
  await fromPage("page.tap", { ...tap, floorId: "other" });
  expect(onCountTap.mock.calls).toEqual([[tap]]);
  await fromPage("node.restore", { nodeId: "n1" }, "w5");
  expect(onRestoreNode).toHaveBeenCalledWith("n1");
  expect(received().find((m) => m.type === "reply" && m.id === "w5")?.payload).toMatchObject({
    ok: true,
    value: { id: "n1", floorId: "f", xPct: 0.5, yPct: 0.25 },
  });
});

it("refuses a Node's Undo where native has none", async () => {
  await mount();
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  await fromPage("node.restore", { nodeId: "n1" }, "w6");
  expect(received().find((m) => m.type === "reply" && m.id === "w6")?.payload).toMatchObject({ ok: false });
});

it("tells native which marks the page picked, and sends native's strip change for the page to save", async () => {
  const onMarksSelected = vi.fn();
  const p = props({ onMarksSelected });
  const view = await mount(p);
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  await fromPage("marks.selected", { annotationIds: ["m1"] });
  await fromPage("marks.selected", { annotationIds: ["m1", 7, ""] });
  expect(onMarksSelected.mock.calls).toEqual([[["m1"]], [["m1"]]]);
  const stroke = { points: [], color: "#ef4444", widthPx: 4 };
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, restyle: { annotationId: "m1", stroke, key: 1 } }));
  });
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, restyle: { annotationId: "m1", stroke, key: 1 }, tool: "pen" }));
  });
  expect(received().filter((m) => m.type === "marks.restyle").map((m) => m.payload)).toEqual([{ annotationId: "m1", stroke }]);
});


it("sends each Counter number native built once, for the page to save as its own mark", async () => {
  const p = props();
  const stroke = (n: number) => ({ points: [{ xPct: 0.5, yPct: 0.5 }], color: "#000000", widthPx: 2, text: { kind: "text", value: `#${n}`, fontSizePx: 21 } });
  const add = (key: number) => ({ key, floorId: "f1", pageIndex: 0, kind: "pen" as const, stroke: stroke(key) });
  // Made before this opening: not sent to it.
  const view = await mount({ ...p, adds: [add(1)] });
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, adds: [add(1), add(2), add(3)] }));
  });
  await act(async () => {
    view.rerender(h(EnginePlanView, { ...p, adds: [add(1), add(2), add(3)], tool: "pen" }));
  });
  expect(received().filter((m) => m.type === "marks.add").map((m) => m.payload)).toEqual([
    { floorId: "f1", pageIndex: 0, kind: "pen", stroke: stroke(2) },
    { floorId: "f1", pageIndex: 0, kind: "pen", stroke: stroke(3) },
  ]);
});

it("shows the phone's own plan until the page has drawn, never an empty screen", async () => {
  const view = await mount(props({ standIn: h("img", { alt: "plan" }) }));
  expect(view.container.querySelector("img")).not.toBeNull();
  expect(view.container.querySelector("progress")).toBeNull();
  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  expect(view.container.querySelector("img")).not.toBeNull();
  await fromPage("page.firstPaint", { pageKey: "f:1" });
  expect(view.container.querySelector("img")).toBeNull();
});

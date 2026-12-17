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

import { EnginePlanView, type EnginePlanViewProps } from "./EnginePlanView";

const bundle = {
  documents: "file:///docs/",
  folder: "file:///docs/phone-plan/abc/",
  entry: "file:///docs/phone-plan/abc/phone-plan.html",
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
    jump: null, focus: null, history: null,
    onTapNode: vi.fn(),
    onPlaceNode: vi.fn(async (p) => ({ ...node, id: "n2", page_index: p.pageIndex, x: p.xPct * 100, y: p.yPct * 100 })),
    onMoveNode: vi.fn(async () => node),
    onDeleteNode: vi.fn(async () => undefined),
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
  fx.source.mockResolvedValue({ kind: "pdf", url: "file:///docs/plans/f/source-a.pdf", local: true });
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
    allowingReadAccessToURL: "file:///docs/",
    injectedJavaScriptBeforeContentLoaded: 'window.__WALKTHRU_RELEASE_CHANNEL__="nightly";true;',
  });
  const stay = page.props!.onShouldStartLoadWithRequest as (r: { url: string }) => boolean;
  expect(stay({ url: bundle.entry })).toBe(true);
  expect(stay({ url: "https://example.com/" })).toBe(false);
  expect(received()).toEqual([]);

  await fromPage("ready", { bridgeVersion: 1, engine: "survey", build: "b" });
  const open = received().find((m) => m.type === "walk.open");
  expect(open?.payload).toMatchObject({
    walkthroughId: "w",
    floorId: "f",
    source: { pdfUrl: "file:///docs/plans/f/source-a.pdf", assetId: "a" },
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

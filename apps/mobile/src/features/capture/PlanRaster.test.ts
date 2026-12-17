// @vitest-environment jsdom
import { createElement as h, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PlanTransform } from "./planDetail";
import { PlanRaster } from "./PlanRaster";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
const fx = vi.hoisted(() => ({ open: vi.fn(), edits: vi.fn(), inject: vi.fn() }));
vi.mock("./pdfDocument", () => ({ openPdf: fx.open, pageEdits: fx.edits }));
vi.mock("./pdfEditorUrl", () => ({
  editor: new URL("https://example.test/editor"), trusted: (url: string) => url === "https://example.test/editor",
}));
vi.mock("./editedPlanCache", () => ({ validJpeg: (uri: string) => uri?.startsWith("data:image/jpeg;base64,/9j/") }));
const os = vi.hoisted(() => ({ name: "android" }));
// Filters and blend modes as attributes, so a test can see which picture is dark.
const looks = vi.hoisted(() => (style: unknown) => {
  const flat = Object.assign({}, ...[style].flat(3).filter(Boolean)) as { filter?: unknown; mixBlendMode?: string };
  return { "data-filter": flat.filter ? JSON.stringify(flat.filter) : undefined, "data-blend": flat.mixBlendMode };
});
vi.mock("react-native", () => ({
  View: ({ children, style }: { children: ReactNode; style?: unknown }) => h("div", looks(style), children),
  Image: ({ source, onLoad }: { source: { uri: string }; onLoad: () => void }) => h("img", { src: source.uri, onLoad, "data-plain": "" }),
  StyleSheet: { absoluteFill: {} },
  Platform: { get OS() { return os.name; } },
  PixelRatio: { get: () => 3 },
}));
let move: (next: PlanTransform) => void;
vi.mock("react-native-worklets", () => ({ scheduleOnRN: (fn: typeof move, next: PlanTransform) => fn(next) }));
vi.mock("react-native-reanimated", () => ({
  useAnimatedReaction: (_read: unknown, react: typeof move) => { move = react; },
  useAnimatedStyle: () => ({}),
  default: {
    Image: ({ source, onLoad, style }: { source: { uri: string }; onLoad: () => void; style?: unknown }) =>
      h("img", { src: source.uri, onLoad, ...looks(style) }),
    View: ({ children, style }: { children: ReactNode; style?: unknown }) => h("section", looks(style), children),
  },
}));
let send: (message: object, url?: string) => void;
let terminate: () => void;
vi.mock("react-native-webview", () => ({
  WebView: ({ ref, onMessage, onContentProcessDidTerminate }: {
    ref: Ref<object>; onMessage: (e: object) => void; onContentProcessDidTerminate: () => void;
  }) => {
    useImperativeHandle(ref, () => ({ injectJavaScript: fx.inject }));
    send = (message, url = "https://example.test/editor") =>
      act(() => onMessage({ nativeEvent: { url, data: JSON.stringify(message) } }));
    terminate = () => act(onContentProcessDidTerminate);
    return null;
  },
}));
const scope = { userId: "one", walkthroughId: "walk", floorId: "floor", assetId: "asset" };
const frame = { width: 320, height: 240 };
const view = { scale: 4, x: -90, y: -100 };
const props = {
  uri: "preview", frame, box: frame, source: { width: 2400, height: 1800 }, scope, pageIndex: 8,
  sourceIndex: 2, rotation: 0, transform: { value: view } as Parameters<typeof PlanRaster>[0]["transform"],
};
const reply = { pageIndex: 8, detail: { width: 1248, height: 1008, aspect: 4 / 3 }, preview: "data:image/png;base64,iVBORw0KGgoAA" };
const pan = async (x: number) => act(async () => { move({ ...view, x }); await vi.advanceTimersByTimeAsync(70); });
beforeEach(() => {
  os.name = "android";
  vi.useFakeTimers();
  vi.clearAllMocks();
  fx.open.mockResolvedValue({ url: "signed", scope: { ...scope, sourceAssetId: "current" } });
  fx.edits.mockResolvedValue([{ source_asset_id: "old" }, { source_asset_id: "current" }]);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("keeps the decoded crop through a pan and swaps only once the newer one loads", async () => {
  const { container, rerender } = render(h(PlanRaster, props));
  expect(fx.open).not.toHaveBeenCalled();
  await act(async () => move(view));
  send({ ready: true });
  expect(fx.inject).toHaveBeenCalledOnce();
  const script = fx.inject.mock.calls[0][0];
  expect(script).toContain('"sourcePageIndex":2');
  expect(script).toContain('"liveDetail":true');
  expect(script).not.toContain('"old"');
  const photos = () => Array.from(container.querySelectorAll("img"));
  send(reply, "https://unexpected.test/");
  expect(photos()).toHaveLength(1);
  send(reply);
  const first = photos()[1]!;
  fireEvent.load(first);
  await pan(-102);
  expect(fx.inject).toHaveBeenCalledOnce();
  await pan(-202);
  expect(fx.inject).toHaveBeenCalledTimes(2);
  await pan(-258);
  expect(fx.inject).toHaveBeenCalledTimes(2);
  send({ ...reply, preview: "data:image/jpeg;base64,/9j/AA" });
  const second = photos()[2]!;
  expect(photos()[1]).toBe(first);
  fireEvent.load(second);
  expect(photos()).toHaveLength(2);
  expect(photos()[1]).toBe(second);
  expect(fx.inject).toHaveBeenCalledTimes(3);
  expect(fx.open).toHaveBeenCalledOnce();
  rerender(h(PlanRaster, { ...props, scope: { ...scope, userId: "two" } }));
  expect(photos()).toHaveLength(1);
  await act(async () => {});
});

it("preserves the sharp crop across process recovery and rejects a wrong-page image", async () => {
  const { container } = render(h(PlanRaster, props));
  await act(async () => move(view));
  send({ ready: true });
  send(reply);
  const first = container.querySelectorAll("img")[1]!;
  fireEvent.load(first);
  terminate();
  await act(async () => { await vi.advanceTimersByTimeAsync(600); });
  expect(fx.open).toHaveBeenCalledTimes(2);
  send({ ready: true });
  await pan(-200);
  send({ ...reply, pageIndex: 3 });
  expect(container.querySelectorAll("img")).toHaveLength(2);
  expect(container.querySelectorAll("img")[1]).toBe(first);
});

it("sharpens a thumbnail at fit and reuses the PDF on first pinch", async () => {
  const { container } = render(h(PlanRaster, { ...props, source: { width: 320, height: 240 } }));
  await act(async () => move({ x: 0, y: 0, scale: 1 }));
  send({ ready: true });
  expect(fx.inject.mock.calls[0][0]).toContain('"pixels":960');
  send(reply);
  fireEvent.load(container.querySelectorAll("img")[1]!);
  await pan(-80);
  expect(fx.inject).toHaveBeenCalledTimes(2);
  expect(fx.open).toHaveBeenCalledOnce();
});

it("keeps a full-resolution fit view local", async () => {
  render(h(PlanRaster, props));
  await act(async () => move({ x: 0, y: 0, scale: 1 }));
  expect(fx.open).not.toHaveBeenCalled();
});

// Review (KAL-950): a page that became the one in use redrew its picture at a
// new size, so it blanked for a frame. The picture it had stays under the new
// one, the same view, until the new one has decoded.
it("keeps a page's picture under the denser one until that one loads", async () => {
  const { container, rerender } = render(h(PlanRaster, { ...props, scope: undefined, lite: true }));
  const photos = () => Array.from(container.querySelectorAll("img"));
  const light = photos()[0]!;
  expect(photos()).toHaveLength(1);
  rerender(h(PlanRaster, { ...props, scope: undefined, lite: false }));
  expect(photos()).toHaveLength(2);
  // The light picture is the same element, under the new one.
  expect(photos()[0]).toBe(light);
  fireEvent.load(photos()[1]!);
  expect(photos()).toHaveLength(1);
  expect(photos()[0]).not.toBe(light);
  // And back: the dense picture stays till the light one loads.
  const dense = photos()[0]!;
  rerender(h(PlanRaster, { ...props, scope: undefined, lite: true }));
  expect(photos()[0]).toBe(dense);
  fireEvent.load(photos()[1]!);
  expect(photos()).toHaveLength(1);
});

// KAL-951: Survey's Thin PDF lines are drawn by the PDF host, which hears the
// level with every picture it is asked for, the page at rest included.
it("asks the PDF host for the page at rest with the Thin PDF lines level", async () => {
  render(h(PlanRaster, { ...props, thinLines: "medium" }));
  await act(async () => move({ x: 0, y: 0, scale: 1 }));
  expect(fx.open).toHaveBeenCalledOnce();
  send({ ready: true });
  const script = fx.inject.mock.calls[0][0];
  expect(script).toContain('"thinLines":"medium"');
  expect(script).toContain('"pixels":960');
});

it("leaves the level out with Thin PDF lines off, and asks again from the start for a new level", async () => {
  const { rerender } = render(h(PlanRaster, props));
  await act(async () => move(view));
  send({ ready: true });
  expect(fx.inject.mock.calls[0][0]).not.toContain("thinLines");
  rerender(h(PlanRaster, { ...props, thinLines: "thick" }));
  await act(async () => { await Promise.resolve(); });
  expect(fx.open).toHaveBeenCalledTimes(2);
  send({ ready: true });
  expect(fx.inject.mock.calls.at(-1)![0]).toContain('"thinLines":"thick"');
});

// KAL-951: Dark pages filter the page's picture only, and the light picture
// stays under the dark one till that one has decoded, so the page never blanks.
it("draws Survey's dark filter on the picture on Android, keeping the light one till it loads", () => {
  const { container, rerender } = render(h(PlanRaster, { ...props, scope: undefined }));
  const photos = () => Array.from(container.querySelectorAll("img"));
  const light = photos()[0]!;
  expect(light.getAttribute("data-filter")).toBeNull();
  rerender(h(PlanRaster, { ...props, scope: undefined, dark: true }));
  expect(photos()).toHaveLength(2);
  expect(photos()[0]).toBe(light);
  expect(JSON.parse(photos()[1]!.getAttribute("data-filter")!)).toEqual([{ invert: 0.9 }, { hueRotate: "180deg" }]);
  fireEvent.load(photos()[1]!);
  expect(photos()).toHaveLength(1);
  expect(photos()[0]!.getAttribute("data-filter")).not.toBeNull();
});

it("builds the dark page on iOS from a hue turn and two blended layers, laid only once the picture loads", () => {
  os.name = "ios";
  const { container } = render(h(PlanRaster, { ...props, scope: undefined, dark: true }));
  const picture = container.querySelector("img[data-plain]")!;
  expect(JSON.parse(picture.parentElement!.getAttribute("data-filter")!)).toEqual([{ hueRotate: "180deg" }]);
  const blends = () => Array.from(container.querySelectorAll("[data-blend]")).map(layer => layer.getAttribute("data-blend"));
  expect(blends()).toEqual([]);
  fireEvent.load(picture);
  expect(blends()).toEqual(["multiply", "difference"]);
});

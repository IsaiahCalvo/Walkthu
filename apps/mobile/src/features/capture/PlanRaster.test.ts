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
vi.mock("react-native", () => ({
  View: ({ children }: { children: ReactNode }) => h("div", {}, children),
  PixelRatio: { get: () => 3 },
}));
let move: (next: PlanTransform) => void;
vi.mock("react-native-worklets", () => ({ scheduleOnRN: (fn: typeof move, next: PlanTransform) => fn(next) }));
vi.mock("react-native-reanimated", () => ({
  useAnimatedReaction: (_read: unknown, react: typeof move) => { move = react; },
  useAnimatedStyle: () => ({}),
  default: { Image: ({ source, onLoad }: { source: { uri: string }; onLoad: () => void }) =>
    h("img", { src: source.uri, onLoad }) },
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

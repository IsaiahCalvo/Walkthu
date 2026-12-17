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
  const flat = Object.assign({}, ...[style].flat(3).filter(Boolean)) as { filter?: unknown; mixBlendMode?: string; opacity?: number };
  return { "data-filter": flat.filter ? JSON.stringify(flat.filter) : undefined, "data-blend": flat.mixBlendMode,
    "data-opacity": flat.opacity === undefined ? undefined : String(flat.opacity) };
});
vi.mock("react-native", () => ({
  View: ({ children, style }: { children: ReactNode; style?: unknown }) => h("div", looks(style), children),
  Image: ({ source, onLoad }: { source: { uri: string }; onLoad: () => void }) => h("img", { src: source.uri, onLoad, "data-plain": "" }),
  StyleSheet: { absoluteFill: {} },
  Platform: { get OS() { return os.name; } },
  PixelRatio: { get: () => 3 },
}));
let move: (next: PlanTransform | null, previous?: PlanTransform | null) => void;
let read: () => PlanTransform | null;
vi.mock("react-native-worklets", () => ({ scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args) }));
vi.mock("react-native-reanimated", () => ({
  useAnimatedReaction: (prepare: typeof read, react: typeof move) => { read = prepare; move = react; },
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
const pan = async (x: number) => act(async () => { move({ ...view, x }, view); await vi.advanceTimersByTimeAsync(70); });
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
  expect(script).toContain('thinLines:"medium"');
  expect(script).toContain('"pixels":960');
});

// Review (KAL-951): a new level remounted the host and reloaded the PDF.
it("sends a new level to the running host and keeps the crop drawn at the old one till the new one loads", async () => {
  const { container, rerender } = render(h(PlanRaster, props));
  await act(async () => move(view));
  send({ ready: true });
  expect(fx.inject.mock.calls[0][0]).not.toContain("thinLines");
  send(reply);
  const photos = () => Array.from(container.querySelectorAll("img"));
  const plain = photos()[1]!;
  fireEvent.load(plain);
  rerender(h(PlanRaster, { ...props, thinLines: "thick" }));
  await act(async () => { await Promise.resolve(); });
  expect(fx.open).toHaveBeenCalledOnce();
  expect(fx.inject).toHaveBeenCalledTimes(2);
  expect(fx.inject.mock.calls[1][0]).toContain('thinLines:"thick"');
  send({ ...reply, preview: "data:image/png;base64,iVBORw0KGgoBB" });
  expect(photos()[1]).toBe(plain);
  expect(photos()).toHaveLength(3);
  fireEvent.load(photos()[2]!);
  expect(photos()).toHaveLength(2);
  expect(photos()[1]!.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgoBB");
  // Settled at the new level: nothing more to ask.
  await pan(-92);
  expect(fx.inject).toHaveBeenCalledTimes(2);
});

const near = { pageIndex: 9, sourceIndex: 3, pixels: 960, stamp: "nine", aspect: 4 / 3 };
const own = { pageIndex: 8, sourceIndex: 2, pixels: 960, stamp: "eight", aspect: 4 / 3 };
const whole = { pageIndex: 9, detail: { width: 960, height: 720, aspect: 4 / 3 }, preview: "data:image/jpeg;base64,/9j/NINE" };

// Review (KAL-951): only the page in use was thickened, so lines thickened
// visibly after each scroll settled. The running host draws its neighbours
// (and the page itself) whole when the view needs nothing.
it("draws the pages near the one in use whole with Thin PDF lines, in the same host, when the view needs nothing", async () => {
  const got = vi.fn();
  const { rerender } = render(h(PlanRaster, { ...props, thinLines: "medium", thinPages: [own, near], onThinPage: got }));
  // At rest the page comes from its whole picture, not a rest crop.
  await act(async () => move({ x: 0, y: 0, scale: 1 }));
  send({ ready: true });
  expect(fx.inject).toHaveBeenCalledOnce();
  const first = fx.inject.mock.calls[0][0];
  expect(first).toContain('"pageIndex":8');
  expect(first).toContain('"liveDetail":false');
  expect(first).toContain('thinLines:"medium"');
  send({ ...whole, pageIndex: 8, preview: "data:image/jpeg;base64,/9j/EIGHT" });
  expect(got).toHaveBeenLastCalledWith(expect.objectContaining({ pageIndex: 8, level: "medium", stamp: "eight",
    uri: "data:image/jpeg;base64,/9j/EIGHT", source: { width: 960, height: 720 } }));
  // The neighbour's own edits are read before it is drawn.
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(fx.edits).toHaveBeenLastCalledWith(expect.objectContaining({ sourceAssetId: "current" }), 9);
  expect(fx.inject).toHaveBeenCalledTimes(2);
  expect(fx.inject.mock.calls[1][0]).toContain('"sourcePageIndex":3');
  // A wrong page or shape is dropped without taking the host down.
  send({ ...whole, detail: { width: 960, height: 960, aspect: 1 } });
  expect(got).toHaveBeenCalledOnce();
  expect(fx.open).toHaveBeenCalledOnce();
  // Asked once per page and level, whatever came back.
  await act(async () => {});
  expect(fx.inject).toHaveBeenCalledTimes(2);
  // Everything drawn, the host stays up: a new level is one more message.
  rerender(h(PlanRaster, { ...props, thinLines: "medium", thinPages: [], onThinPage: got }));
  rerender(h(PlanRaster, { ...props, thinLines: "thick", thinPages: [own], onThinPage: got }));
  await act(async () => {});
  expect(fx.open).toHaveBeenCalledOnce();
  expect(fx.inject).toHaveBeenCalledTimes(3);
  expect(fx.inject.mock.calls[2][0]).toContain('thinLines:"thick"');
});

it("shows the page's whole Thin lines picture over the saved one, and the old one till a new level's loads", () => {
  const picture = (id: number, uri: string, level: "thin" | "thick") =>
    ({ ...own, id, uri, level, source: { width: 960, height: 720 } });
  const base = { ...props, scope: undefined, thinLines: "thin" as const, onThinPage: () => {} };
  const { container, rerender } = render(h(PlanRaster, { ...base, thick: picture(1, "one", "thin") }));
  const photos = () => Array.from(container.querySelectorAll("img")).map(img => img.getAttribute("src"));
  expect(photos()).toEqual(["preview", "one"]);
  fireEvent.load(container.querySelectorAll("img")[1]!);
  rerender(h(PlanRaster, { ...base, thinLines: "thick", thick: picture(2, "two", "thick") }));
  expect(photos()).toEqual(["preview", "one", "two"]);
  fireEvent.load(container.querySelectorAll("img")[2]!);
  expect(photos()).toEqual(["preview", "two"]);
  rerender(h(PlanRaster, { ...base, thinLines: "off", thick: picture(2, "two", "thick") }));
  expect(photos()).toEqual(["preview"]);
});

// Review (KAL-951): on Android the column's pictures share one dark layer
// (ColumnPictures), so toggling Dark pages redraws no picture at all.
it("leaves the picture alone on Android when Dark pages toggles", () => {
  const { container, rerender } = render(h(PlanRaster, { ...props, scope: undefined }));
  const light = container.querySelector("img")!;
  rerender(h(PlanRaster, { ...props, scope: undefined, dark: true }));
  expect(container.querySelectorAll("img")).toHaveLength(1);
  expect(container.querySelector("img")).toBe(light);
  expect(light.getAttribute("data-filter")).toBeNull();
});

// Review (KAL-951): on iOS the hue-turned picture showed for a frame before
// its layers (a white flash), and a new picture kept the old one's layers.
it("builds the dark page on iOS from a hue turn and two blended layers, all shown together once the picture loads", () => {
  os.name = "ios";
  const { container, rerender } = render(h(PlanRaster, { ...props, scope: undefined, dark: true }));
  const picture = () => container.querySelector("img[data-plain]")!;
  expect(JSON.parse(picture().parentElement!.getAttribute("data-filter")!)).toEqual([{ hueRotate: "180deg" }]);
  const blends = () => Array.from(container.querySelectorAll("[data-blend]")).map(layer => layer.getAttribute("data-blend"));
  expect(blends()).toEqual([]);
  expect(picture().parentElement!.getAttribute("data-opacity")).toBe("0");
  fireEvent.load(picture());
  expect(blends()).toEqual(["multiply", "difference"]);
  expect(picture().parentElement!.getAttribute("data-opacity")).toBe("1");
  // A new picture starts hidden again, with no layers over its empty box.
  rerender(h(PlanRaster, { ...props, scope: undefined, dark: true, uri: "newer" }));
  expect(picture().getAttribute("src")).toBe("newer");
  expect(blends()).toEqual([]);
  expect(picture().parentElement!.getAttribute("data-opacity")).toBe("0");
});

// Review (KAL-951): toggling Dark pages while zoomed dropped the sharp crop to
// the blurry page till the redrawn one decoded.
it("keeps the sharp crop under its redrawn self on iOS when Dark pages toggles", async () => {
  os.name = "ios";
  const { container, rerender } = render(h(PlanRaster, props));
  await act(async () => move(view));
  send({ ready: true });
  send(reply);
  const crops = () => Array.from(container.querySelectorAll("img")).filter(img => img.getAttribute("src") === reply.preview);
  fireEvent.load(crops()[0]!);
  rerender(h(PlanRaster, { ...props, dark: true }));
  expect(crops()).toHaveLength(2);
  expect(crops()[0]!.hasAttribute("data-plain")).toBe(false);
  fireEvent.load(crops()[1]!);
  expect(crops()).toHaveLength(1);
  expect(crops()[0]!.hasAttribute("data-plain")).toBe(true);
  expect(fx.inject).toHaveBeenCalledOnce();
});

// Survey's DetailTile: no new raster while a touch pinch is live, the tile on
// screen stays, and the view the pinch ends on re-sharpens once, at once.
it("asks for no detail while a pinch holds it, keeps the crop, and asks for the end view at once", async () => {
  const hold = { value: false } as NonNullable<Parameters<typeof PlanRaster>[0]["hold"]>;
  const { container } = render(h(PlanRaster, { ...props, hold }));
  expect(read()).toEqual(view);
  await act(async () => move(view));
  send({ ready: true });
  expect(fx.inject).toHaveBeenCalledOnce();
  send(reply);
  const crop = container.querySelectorAll("img")[1]!;
  fireEvent.load(crop);
  hold.value = true;
  expect(read()).toBeNull();
  await act(async () => { move(null, view); await vi.advanceTimersByTimeAsync(1000); });
  expect(fx.inject).toHaveBeenCalledOnce();
  expect(container.querySelectorAll("img")[1]).toBe(crop);
  hold.value = false;
  expect(read()).toEqual(view);
  // Released: published at once, though the last request was moments ago.
  fx.inject.mockClear();
  await act(async () => { move({ scale: 8, x: -600, y: -500 }, null); });
  expect(fx.inject).toHaveBeenCalledOnce();
  send(reply);
  fireEvent.load(container.querySelectorAll("img")[2]!);
  // A second release moments later is not held back by the pan's 220ms pacing,
  // where a move inside a gesture is.
  await act(async () => { move({ scale: 2, x: -100, y: -100 }, { scale: 8, x: -600, y: -500 }); });
  expect(fx.inject).toHaveBeenCalledOnce();
  await act(async () => { move({ scale: 3, x: -150, y: -120 }, null); });
  expect(fx.inject).toHaveBeenCalledTimes(2);
});

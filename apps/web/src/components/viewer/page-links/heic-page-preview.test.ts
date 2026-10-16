// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { HEIC_PREVIEW_LIMITS, heicPagePreview, type HeicPreviewCodec } from "./heic-page-preview";
import { createPagePreviewSession } from "./page-preview-session";

const fixturePath = (name: string) => join(dirname(fileURLToPath(import.meta.url)), "fixtures", name);
const fixture = new Uint8Array(readFileSync(fixturePath("authored-page.heic")));
const signal = () => new AbortController().signal;
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function response(bytes = fixture) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(bytes)));
}
function raster() {
  const put = vi.fn(); const draw = vi.fn();
  const context = { createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: put, drawImage: draw, fillRect: vi.fn(), fillStyle: "" };
  const canvases: HTMLCanvasElement[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    canvases.push(this); return context as unknown as CanvasRenderingContext2D;
  });
  const sizes: number[][] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (this: HTMLCanvasElement) {
    sizes.push([this.width, this.height]); return "data:image/jpeg;base64,authored-canvas-boundary";
  });
  return { put, draw, sizes, canvases };
}
function authored(width = 4, height = 3, pending?: Promise<{ width: number; height: number; data: Uint8ClampedArray }>) {
  const decode = vi.fn(() => pending ?? Promise.resolve({ width, height, data: new Uint8ClampedArray(width * height * 4) }));
  const dispose = vi.fn();
  const frames = Object.assign([{ width, height, decode }], { dispose });
  const all = vi.fn(async () => frames);
  return { load: async () => ({ all }) as HeicPreviewCodec, decode, dispose, all };
}

it("decodes the real derived HEIC through the actual session and installed codec, preserving natural dimensions", async () => {
  response(); const canvas = raster(); const session = createPagePreviewSession();
  try {
    const result = await session.request({ key: "heic:0", floorId: "heic", pageIndex: 0, sheetNumber: 1,
      title: "Authored HEIC", nodeCount: 0, thumbnailHint: "HEIC", assetFormat: "heic", signedUrl: "/authored.heic" }, false, signal());
    expect(result).toEqual({ src: "data:image/jpeg;base64,authored-canvas-boundary", width: 32, height: 24 });
    const rgba = canvas.put.mock.calls[0][0].data as Uint8ClampedArray;
    expect(rgba.length).toBe(32 * 24 * 4);
    expect(new Set(rgba.filter((_, index) => index % 4 !== 3)).size).toBeGreaterThan(8);
    // Cached encoder is lossy: compare actual RGBA against the same area-resized
    // authored PNG, not byte identity or a fabricated mocked codec result.
    const expected = readFileSync(fixturePath("authored-page.rgb"));
    let error = 0;
    expected.forEach((value, i) => { error += Math.abs(value - rgba[Math.floor(i / 3) * 4 + i % 3]); });
    expect(error / expected.length).toBeLessThan(30);
    expect(canvas.sizes).toEqual([[32, 24]]);
    expect(canvas.canvases.every(c => c.width === 0 && c.height === 0)).toBe(true);
  } finally { session.dispose(); }
});
it("rejects nonzero HEIC pages before any fetch", async () => {
  response(); await expect(heicPagePreview("/x", 1, false, signal())).rejects.toThrow("page unavailable");
  expect(fetch).not.toHaveBeenCalled();
});
it("rejects an oversized declared response and cancels its body before loading the codec", async () => {
  const cancel = vi.fn(); const load = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, headers: new Headers({ "content-length": String(HEIC_PREVIEW_LIMITS.bytes + 1) }), body: { cancel } })));
  await expect(heicPagePreview("/x", 0, false, signal(), load)).rejects.toThrow("too large");
  expect(cancel).toHaveBeenCalledOnce(); expect(load).not.toHaveBeenCalled();
});
it("counts streamed bytes even without a trustworthy content length and cancels overflow", async () => {
  const cancel = vi.fn(async () => {}); const releaseLock = vi.fn(); const load = vi.fn();
  const read = vi.fn().mockResolvedValueOnce({ done: false, value: new Uint8Array(HEIC_PREVIEW_LIMITS.bytes) })
    .mockResolvedValueOnce({ done: false, value: new Uint8Array(1) });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, headers: new Headers(), body: { getReader: () => ({ read, cancel, releaseLock }) } })));
  await expect(heicPagePreview("/x", 0, false, signal(), load)).rejects.toThrow("too large");
  expect(cancel).toHaveBeenCalledOnce(); expect(releaseLock).toHaveBeenCalledOnce(); expect(load).not.toHaveBeenCalled();
});
it("rejects an invalid format prefix before codec parsing", async () => {
  response(new Uint8Array(12)); const load = vi.fn();
  await expect(heicPagePreview("/x", 0, false, signal(), load)).rejects.toThrow("Invalid HEIC");
  expect(load).not.toHaveBeenCalled();
});
it.each([[8193, 1], [5000, 5000], [0, 3], [1.5, 2]])("bounds metadata %i by %i before pixel decoding", async (width, height) => {
  response(); const codec = authored(width, height);
  await expect(heicPagePreview("/x", 0, false, signal(), codec.load)).rejects.toThrow("dimensions");
  expect(codec.decode).not.toHaveBeenCalled(); expect(codec.dispose).toHaveBeenCalledOnce();
});
it("caps thumbnail and full raster dimensions without changing natural geometry", async () => {
  response(); const canvas = raster(); const codec = authored(2000, 1000);
  expect(await heicPagePreview("/x", 0, true, signal(), codec.load)).toMatchObject({ width: 2000, height: 1000 });
  await heicPagePreview("/x", 0, false, signal(), codec.load);
  expect(canvas.sizes).toEqual([[180, 90], [1600, 800]]);
  expect(codec.dispose).toHaveBeenCalledTimes(2);
});
it("disposes a malformed decoded result without publishing a raster", async () => {
  response(); const canvas = raster(); const codec = authored(4, 3, Promise.resolve({ width: 4, height: 3, data: new Uint8ClampedArray(1) }));
  await expect(heicPagePreview("/x", 0, false, signal(), codec.load)).rejects.toThrow("pixels");
  expect(codec.dispose).toHaveBeenCalledOnce(); expect(canvas.put).not.toHaveBeenCalled();
});
it("retains noncancelable decoder ownership until completion and suppresses late publication", async () => {
  response(); const canvas = raster(); let finish!: (value: { width: number; height: number; data: Uint8ClampedArray }) => void;
  const codec = authored(4, 3, new Promise(resolve => { finish = resolve; })); const controller = new AbortController();
  const pending = heicPagePreview("/x", 0, false, controller.signal, codec.load);
  const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await waitFor(() => expect(codec.decode).toHaveBeenCalledOnce()); controller.abort();
  expect(codec.dispose).not.toHaveBeenCalled();
  finish({ width: 4, height: 3, data: new Uint8ClampedArray(48) }); await rejected;
  expect(codec.dispose).toHaveBeenCalledOnce(); expect(canvas.sizes).toEqual([]);
});
it("releases both canvases and codec if raster export fails", async () => {
  response(); const canvas = raster(); const codec = authored();
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => { throw new Error("export failure"); });
  await expect(heicPagePreview("/x", 0, false, signal(), codec.load)).rejects.toThrow("export failure");
  expect(codec.dispose).toHaveBeenCalledOnce(); expect(canvas.canvases.every(c => c.width === 0 && c.height === 0)).toBe(true);
});
it("keeps at most two actual session codec jobs alive through cancellation and never starts the queued third", async () => {
  response();
  const installed = (await import("heic-decode")).default as unknown as HeicPreviewCodec;
  const finish: Array<() => void> = []; const dispose = vi.fn();
  const all = vi.spyOn(installed, "all").mockImplementation(async () => Object.assign([{ width: 4, height: 3,
    decode: () => new Promise<{ width: number; height: number; data: Uint8ClampedArray }>(resolve => {
      finish.push(() => resolve({ width: 4, height: 3, data: new Uint8ClampedArray(48) }));
    }) }], { dispose }));
  const session = createPagePreviewSession();
  const sheet = { key: "heic:0", floorId: "heic", pageIndex: 0, sheetNumber: 1, title: "HEIC",
    nodeCount: 0, thumbnailHint: "HEIC", assetFormat: "heic", signedUrl: "/fixture.heic" };
  const requests = [0, 1, 2].map(() => session.request(sheet, true, signal()));
  const outcomes = requests.map(request => expect(request).rejects.toMatchObject({ name: "AbortError" }));
  await waitFor(() => expect(finish).toHaveLength(2));
  session.dispose(); expect(dispose).not.toHaveBeenCalled(); expect(all).toHaveBeenCalledTimes(2);
  finish.forEach(done => done()); await Promise.all(outcomes);
  expect(all).toHaveBeenCalledTimes(2); expect(dispose).toHaveBeenCalledTimes(2);
});

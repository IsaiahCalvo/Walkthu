// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { createPagePreviewSession } from "./page-preview-session";
import type { SheetEntry } from "../floor-rail-model";

const sheet: SheetEntry = { key: "pdf-floor:1", floorId: "pdf-floor", pageIndex: 1, sheetNumber: 2,
  title: "Synthetic page two", nodeCount: 0, thumbnailHint: "PDF", assetFormat: "pdf", signedUrl: "/fixture.pdf" };
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function engine(renderPromise = Promise.resolve()) {
  const cancel = vi.fn();
  const render = vi.fn((input: { canvas: HTMLCanvasElement }) => ({ promise: renderPromise, cancel, input }));
  const getPage = vi.fn(async (pageNumber: number) => ({ pageNumber, getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }), render }));
  const destroy = vi.fn(async () => {});
  const getDocument = vi.fn(() => ({ promise: Promise.resolve({ getPage }), destroy }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,fixture");
  return { getPage, render, cancel, destroy, getDocument, load: async () => ({ getDocument }) as never };
}
it("renders the exact zero-based PDF page offscreen with capped raster dimensions and reuses its document", async () => {
  const pdf = engine(); const session = createPagePreviewSession(pdf.load);
  const a = await session.request(sheet, false, new AbortController().signal);
  const b = await session.request({ ...sheet, pageIndex: 0 }, true, new AbortController().signal);
  expect(pdf.getPage.mock.calls).toEqual([[2], [1]]);
  expect(pdf.getDocument).toHaveBeenCalledTimes(1);
  expect(a).toMatchObject({ width: 600, height: 800 });
  expect(b.src).toContain("data:image");
  expect(pdf.render.mock.calls[0][0].canvas.width).toBe(0); // released after rendering
  expect(document.querySelector("[data-page-key]")).toBeNull();
  session.dispose(); await waitFor(() => expect(pdf.destroy).toHaveBeenCalledTimes(1));
});
it("cancels an in-flight raster and destroys documents when the focus session closes", async () => {
  const pdf = engine(new Promise(() => {})); const session = createPagePreviewSession(pdf.load);
  const abort = new AbortController();
  const pending = session.request(sheet, false, abort.signal);
  const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await waitFor(() => expect(pdf.render).toHaveBeenCalledTimes(1));
  abort.abort(); await rejected;
  expect(pdf.cancel).toHaveBeenCalledTimes(1);
  session.dispose(); await waitFor(() => expect(pdf.destroy).toHaveBeenCalledTimes(1));
});
it("fails missing/unsupported formats explicitly and refuses disposed sessions", async () => {
  const pdf = engine(); const session = createPagePreviewSession(pdf.load);
  await expect(session.request({ ...sheet, signedUrl: null }, false, new AbortController().signal)).rejects.toThrow("URL unavailable");
  await expect(session.request({ ...sheet, assetFormat: "gif" as SheetEntry["assetFormat"] }, false, new AbortController().signal)).rejects.toThrow("this format");
  session.dispose();
  await expect(session.request(sheet, false, new AbortController().signal)).rejects.toMatchObject({ name: "AbortError" });
});
it("does not start page work when teardown races with document loading completion", async () => {
  let resolveDocument!: (document: unknown) => void;
  const getPage = vi.fn();
  const getDocument = vi.fn(() => ({ promise: new Promise(resolve => { resolveDocument = resolve; }), destroy: vi.fn(async () => {}) }));
  const session = createPagePreviewSession(async () => ({ getDocument }) as never);
  const controller = new AbortController();
  const pending = session.request(sheet, false, controller.signal);
  const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await waitFor(() => expect(getDocument).toHaveBeenCalledOnce());
  resolveDocument({ getPage });
  controller.abort();
  await rejected;
  expect(getPage).not.toHaveBeenCalled();
  session.dispose();
});
it.each(["png", "jpeg", "webp"])("keeps direct %s image previews and their natural dimensions", async assetFormat => {
  class AuthoredImage {
    naturalWidth = 900; naturalHeight = 600;
    onload: (() => void) | null = null; onerror: (() => void) | null = null;
    set src(value: string) { if (value) queueMicrotask(() => this.onload?.()); }
  }
  vi.stubGlobal("Image", AuthoredImage);
  const session = createPagePreviewSession();
  try {
    expect(await session.request({ ...sheet, assetFormat, pageIndex: 0, signedUrl: "/image" }, true,
      new AbortController().signal)).toEqual({ src: "/image", width: 900, height: 600 });
  } finally { session.dispose(); }
});

// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { useSheetDocument, type FloorOpenFailure } from "./use-sheet-document";

const answers = vi.hoisted(() => ({ byAsset: new Map<string, () => Promise<unknown>>(), asked: [] as string[] }));
vi.mock("./pdf-source", async (original) => ({
  ...(await original<object>()),
  openFloorPdf: ({ assetId }: { assetId: string }) => {
    answers.asked.push(assetId);
    return answers.byAsset.get(assetId)!();
  },
}));

const floors = ["a", "b", "c"].map((id) => ({
  id,
  name: id,
  level_index: 0,
  active_asset_id: `${id}-asset`,
  floor_assets: [{
    id: `${id}-asset`,
    kind: "floorplan",
    format: "pdf",
    storage_path: `${id}.pdf`,
    original_filename: `${id}.pdf`,
    width: 800,
    height: 600,
    signedUrl: `https://files/${id}`,
  }],
})) as FloorRecord[];
const engine = { pdfjs: { getDocument: vi.fn() }, assetOptions: () => ({}) } as never;
const layout = { ready: false, visibleKeys: [], rotations: {}, addedPages: [] };
const serverDown = () => Promise.reject(Object.assign(new Error("Unexpected server response (503)"), { status: 503 }));
const notAPdf = () => Promise.reject(Object.assign(new Error("Invalid PDF structure."), { name: "InvalidPDFException" }));
const opens = () => Promise.resolve({ doc: { numPages: 1, destroy: () => Promise.resolve() } });

afterEach(cleanup);

it("tries every file the server did not hand over with one press, and leaves a broken one alone", async () => {
  answers.byAsset = new Map([["a-asset", serverDown], ["b-asset", serverDown], ["c-asset", notAPdf]]);
  const { result } = renderHook(() => useSheetDocument({ floors, engine, layout, onPagesLoaded: () => {} }));
  await waitFor(() =>
    expect(result.current.failures).toEqual({ a: "server", b: "server", c: "broken" } satisfies Record<string, FloorOpenFailure>),
  );

  answers.asked = [];
  answers.byAsset = new Map([["a-asset", opens], ["b-asset", opens], ["c-asset", opens]]);
  act(() => result.current.retry("a"));
  await waitFor(() => expect(result.current.states).toEqual({ a: "open", b: "open", c: "failed" }));
  expect(answers.asked).toEqual(["a-asset", "b-asset"]);
  expect(result.current.failures).toEqual({ c: "broken" });

  act(() => result.current.retry("c"));
  await waitFor(() => expect(result.current.failures).toEqual({}));
});

it("opens a file by itself when the internet is back, with a new reader", async () => {
  const started: { destroyed: boolean }[] = [];
  class PDFWorker {
    destroyed = false;
    constructor() {
      started.push(this);
    }
    destroy() {
      this.destroyed = true;
    }
  }
  const withWorker = { pdfjs: { getDocument: vi.fn(), GlobalWorkerOptions: { workerSrc: "" }, PDFWorker }, assetOptions: () => ({}) } as never;
  const noReader = () => Promise.reject(new Error('Setting up fake worker failed: "Failed to fetch".'));
  answers.byAsset = new Map([["a-asset", noReader], ["b-asset", noReader], ["c-asset", notAPdf]]);
  const { result } = renderHook(() => useSheetDocument({ floors, engine: withWorker, layout, onPagesLoaded: () => {} }));
  await waitFor(() => expect(result.current.failures).toEqual({ a: "unreached", b: "unreached", c: "broken" }));

  answers.asked = [];
  answers.byAsset = new Map([["a-asset", opens], ["b-asset", opens], ["c-asset", opens]]);
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(result.current.states).toEqual({ a: "open", b: "open", c: "failed" }));
  expect(answers.asked).toEqual(["a-asset", "b-asset"]);
  expect(started.map((one) => one.destroyed)).toEqual([true, false]);
});

it("says why a picture did not open, and opens it on the next try", async () => {
  const pictures = [{ ...floors[0]!, floor_assets: [{ ...floors[0]!.floor_assets![0]!, format: "png" }] }] as FloorRecord[];
  const image = { width: 4, height: 3, close() {} };
  const get = vi.fn<() => Promise<Response>>(async () => new Response("", { status: 503 }));
  const draw = vi.fn(async () => image);
  vi.stubGlobal("fetch", get);
  vi.stubGlobal("createImageBitmap", draw);
  const { result } = renderHook(() => useSheetDocument({ floors: pictures, engine, layout, onPagesLoaded: () => {} }));
  await waitFor(() => expect(result.current.failures).toEqual({ a: "server" }));

  get.mockResolvedValue(new Response("half a picture"));
  draw.mockRejectedValueOnce(new DOMException("The source image could not be decoded.", "InvalidStateError"));
  act(() => result.current.retry("a"));
  await waitFor(() => expect(result.current.failures).toEqual({ a: "broken" }));

  get.mockResolvedValue(new Response("a picture"));
  act(() => result.current.retry("a"));
  await waitFor(() => expect(result.current.states).toEqual({ a: "open" }));
  expect(result.current.failures).toEqual({});
  vi.unstubAllGlobals();
});

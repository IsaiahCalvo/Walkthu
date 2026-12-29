import { describe, expect, it, vi } from "vitest";
import type { SheetDocument } from "../survey-engine/sheet-document";
import { snapshotPages } from "./page-snapshot";

vi.mock("../live-thumbnail-capture", () => ({ paintLivePageMarks: vi.fn(async () => {}) }));

async function optionsFor(marks: { id: string; subtype: string }[] | null) {
  const render = vi.fn((options: { annotationMode: number; operationsFilter?: unknown }) => {
    void options;
    return { promise: Promise.resolve() };
  });
  const page = { getViewport: () => ({ width: 10, height: 10 }), render, ...(marks ? { getAnnotations: async () => marks } : {}) };
  const sheet = { getPage: async () => page, pageKeyAt: () => "page-1" } as unknown as SheetDocument;
  const got = await snapshotPages(sheet).getPage(1);
  await got.render({ canvasContext: {} as CanvasRenderingContext2D, viewport: {} }).promise;
  return render.mock.calls[0]![0];
}

describe("Copy area as image", () => {
  it("draws a form's boxes with what was typed in them (KAL-1018)", async () => {
    const options = await optionsFor([{ id: "9R", subtype: "Widget" }]);
    expect(options.annotationMode).toBe(3);
    expect(options.operationsFilter).toBeTypeOf("function");
  });

  it("leaves the PDF's own marks to the viewer, and takes a blank or photo page as it is", async () => {
    expect((await optionsFor([{ id: "7R", subtype: "Highlight" }])).annotationMode).toBe(0);
    expect((await optionsFor(null)).annotationMode).toBe(0);
  });
});

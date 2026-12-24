// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { setPageFarDraws, type PageFarDraws } from "@/vendor/survey-viewer/src/utils/pageFarDraws.js";
import { canDrawPagePicture, drawPagePicture, keptPagePicture, registerOpenSheet } from "./open-sheets";
import { createSheetDocument, sheetViewport, type PdfDocLike, type PdfPageLike } from "./sheet-document";

function openSheet(turn: 0 | 90 = 0) {
  const page: PdfPageLike = {
    pageNumber: 1,
    rotate: 0,
    getViewport: ({ scale, rotation = 0 }) => sheetViewport(600, 400, { scale, rotation }),
  };
  const floor: PdfDocLike = { numPages: 1, getPage: async () => page };
  return createSheetDocument({
    pages: [{ key: "a:0", kind: "pdf", floorId: "a", sourcePageIndex: 0, turn }],
    floorDocs: new Map([["a", floor]]),
    fingerprint: "test",
  });
}

function fakeDraws(overrides: Partial<PageFarDraws> = {}): PageFarDraws {
  const canvas = { width: 256, height: 171, toDataURL: () => "data:small" } as unknown as HTMLCanvasElement;
  return {
    preview: () => ({ canvas, scale: 0.4 }),
    canDraw: () => true,
    draw: vi.fn(() => ({ promise: Promise.resolve(null), cancel: () => {} })),
    ...overrides,
  };
}

const closers: Array<() => void> = [];
function open(sheet: ReturnType<typeof openSheet>, draws: PageFarDraws) {
  setPageFarDraws(sheet, draws);
  closers.push(registerOpenSheet(sheet));
}

afterEach(() => {
  closers.splice(0).forEach((close) => close());
});

describe("pictures of the open sheets", () => {
  it("gives the small picture the viewer keeps, until the sheet closes", () => {
    expect(keptPagePicture("a:0")).toBeNull();
    open(openSheet(), fakeDraws());
    expect(keptPagePicture("a:0")).toEqual({ src: "data:small", width: 256, height: 171 });
    expect(keptPagePicture("b:0")).toBeNull();
    closers.splice(0).forEach((close) => close());
    expect(keptPagePicture("a:0")).toBeNull();
  });

  it("gives no kept picture of a turned page: the list turns its own", () => {
    open(openSheet(90), fakeDraws());
    expect(keptPagePicture("a:0")).toBeNull();
  });

  it("has a turned page drawn upright, at the size asked for", async () => {
    const draws = fakeDraws();
    open(openSheet(90), draws);
    const scaleFor = vi.fn(() => 0.5);
    expect(await drawPagePicture("a:0", { scaleFor, dpr: 1.5, isFirst: true })).toBeNull();
    // The size of the page as the file has it, not as the view shows it.
    expect(scaleFor).toHaveBeenCalledWith(600, 400);
    expect(vi.mocked(draws.draw).mock.calls[0]?.[2]).toMatchObject({ scale: 0.75, rotation: -90, kind: "fill", annotations: true });
  });

  it("asks nothing of workers that can't draw the page", async () => {
    const draws = fakeDraws({ canDraw: () => false });
    open(openSheet(), draws);
    expect(canDrawPagePicture("a:0")).toBe(false);
    expect(await drawPagePicture("a:0", { scaleFor: () => 1, dpr: 1, isFirst: true })).toBeNull();
    expect(draws.draw).not.toHaveBeenCalled();
  });
});

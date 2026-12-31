// @vitest-environment jsdom
// What a PDF brings with it shows on the engine's pages, which Survey's engine
// draws bare: marks, highlights, filled form fields and links.

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYER_ID, setLayerVisible } from "@/lib/annotation-layers";
import { changeLayers, resetLayersStore } from "../layers/layers-store";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { EnginePdfMarks } from "./engine-pdf-marks";
import { createSheetDocument, sheetViewport, type PdfDocLike, type PdfPageLike } from "./sheet-document";
import { uprightPdfPage } from "./upright-pdf-page";

const SECOND_PAGE = { num: 9, gen: 0 };
const MARKS = [
  { id: "square", subtype: "Square", rect: [72, 72, 144, 144] },
  { id: "words", subtype: "Highlight", rect: [72, 200, 172, 220] },
  { id: "note", subtype: "Text", rect: [300, 72, 320, 92] },
  { id: "field", subtype: "Widget", rect: [72, 300, 222, 330] },
  { id: "seal", subtype: "Widget", fieldType: "Sig", hasAppearance: true, rect: [400, 600, 500, 650] },
  { id: "outside", subtype: "Link", rect: [72, 400, 172, 420], url: "https://example.com/spec" },
  { id: "inside", subtype: "Link", rect: [272, 400, 372, 420], dest: [SECOND_PAGE, { name: "Fit" }] },
];

function pdfPage(pageNumber: number, rotate = 0): PdfPageLike {
  const page = {
    pageNumber,
    rotate,
    getViewport: ({ scale, rotation = rotate }: { scale: number; rotation?: number }) => {
      const viewport = sheetViewport(612, 792, { scale, rotation });
      return { ...viewport, convertToViewportPoint: viewport.convertToViewportPoint };
    },
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
    getAnnotations: async () => MARKS,
    getOperatorList: async () => ({
      fnArray: MARKS.flatMap(() => [80, 81]),
      argsArray: MARKS.flatMap(({ id }) => [[id], null]),
    }),
    cleanup: () => true,
  };
  return page as unknown as PdfPageLike;
}

function open(textSelect = false) {
  const file = {
    numPages: 2,
    getPage: async (n: number) => pdfPage(n),
    getPageIndex: async () => 1,
  } as unknown as PdfDocLike;
  const sheet = createSheetDocument({
    pages: [0, 1].map((page) => ({ key: `f1:${page}`, kind: "pdf" as const, floorId: "f1", sourcePageIndex: page })),
    floorDocs: new Map([["f1", file]]),
    fingerprint: "marks",
  });
  const onOpenPage = vi.fn();
  render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walk", isActive: true }}>
    <div className="survey-pdfjs-page-div" data-testid="page">
      <EnginePdfMarks
        sheet={sheet}
        pageNumber={1}
        pageKey="f1:0"
        floorId="f1"
        assetId="a1"
        pageIndex={0}
        sourcePageIndex={0}
        pageRotation={0}
        width={816}
        height={1056}
        frameStyle={{ width: 816 }}
        boxStyle={{ width: 816 }}
        activeTool="select"
        textSelect={textSelect}
        links
        onOpenPage={onOpenPage}
      />
    </div>
    </ViewerActiveStateProvider>,
  );
  return onOpenPage;
}

describe("what came with the PDF, on the engine's pages", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly seen: (entries: { isIntersecting: boolean }[]) => void) {}
        observe() {
          this.seen([{ isIntersecting: true }]);
        }
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    resetLayersStore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows the marks, the filled fields and the highlights", async () => {
    open();
    await waitFor(() => {
      expect(document.querySelector('[data-pdf-imported-annotation-id="square"]')).not.toBeNull();
      expect(document.querySelector('[data-pdf-fixed-mark="Widget"]')).not.toBeNull();
      expect(document.querySelector('[data-pdf-highlight="words"]')).not.toBeNull();
    });
    // The seal comes with the page's own picture, so it is not drawn over it too.
    expect(document.querySelectorAll('[data-pdf-fixed-mark="Widget"]')).toHaveLength(1);
    // Points to box px, from the top: 792 - 330 = 462 pt.
    const field = document.querySelector<HTMLElement>('[data-pdf-fixed-mark="Widget"]')!;
    expect([field.style.left, field.style.top, field.style.width]).toEqual(["96px", "616px", "200px"]);
    // A highlight can only tint the words from a box laid straight on the page.
    expect(document.querySelector("[data-pdf-highlights]")!.parentElement).toBe(screen.getByTestId("page"));
    expect(document.querySelectorAll('[data-pdf-imported-annotation-appearance-id="words"]')).toHaveLength(0);
  });

  it("hides the file's marks with the default layer, and keeps its form fields", async () => {
    open();
    await waitFor(() => expect(document.querySelector('[data-pdf-fixed-mark="Text"]')).not.toBeNull());
    // Focus on another layer fades them all: they are on the default layer.
    expect(document.querySelector('[data-pdf-highlight="words"]')).toHaveAttribute("data-mark-layer", "default");
    expect(document.querySelector('[data-pdf-fixed-mark="Text"]')).toHaveAttribute("data-mark-layer", "default");
    expect(document.querySelector('[data-pdf-fixed-mark="Widget"]')).not.toHaveAttribute("data-mark-layer");
    act(() => changeLayers("walk", (layers) => setLayerVisible(layers, DEFAULT_LAYER_ID, false)));
    expect(document.querySelector('[data-pdf-imported-annotation-id="square"]')).toBeNull();
    expect(document.querySelector('[data-pdf-highlight="words"]')).toBeNull();
    expect(document.querySelector('[data-pdf-fixed-mark="Text"]')).toBeNull();
    expect(document.querySelector('[data-pdf-fixed-mark="Widget"]')).not.toBeNull();
  });

  it("opens the file's own links", async () => {
    const onOpenPage = open();
    await waitFor(() => expect(document.querySelectorAll("a")).toHaveLength(2));
    const [outside, inside] = [...document.querySelectorAll("a")];
    expect(outside).toHaveAttribute("href", "https://example.com/spec");
    fireEvent.click(inside!);
    await waitFor(() => expect(onOpenPage).toHaveBeenCalledWith(2));
  });
});

describe("uprightPdfPage", () => {
  it("reads a page at the turn it is boxed at", () => {
    const upright = uprightPdfPage(pdfPage(1, 90), 90);
    const viewport = upright.getViewport({ scale: 1 });
    expect([viewport.width, viewport.height]).toEqual([792, 612]);
    expect(viewport.convertToViewportRectangle([0, 0, 100, 50])).toEqual([0, 0, 50, 100]);
  });
});

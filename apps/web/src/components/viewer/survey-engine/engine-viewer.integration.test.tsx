// @vitest-environment jsdom
// Survey's real page engine (vendor/survey-viewer) mounted on a Walkthru sheet
// document: the engine lays the pages out and Walkthru's page boxes land in
// its overlay hosts with the keys and geometry Walkthru's layers look for.
// jsdom draws nothing, so this checks the wiring, not the pixels.

import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SurveyEngineHandle } from "@/vendor/survey-viewer";
import type { RailSearchResult } from "../floor-rail-model";
import { loadTextForPage } from "../text-highlight/page-text-registry";
import { EngineViewer, type SheetPageInfo } from "./engine-viewer";
import { createSheetDocument, sheetViewport, type PdfDocLike, type PdfPageLike } from "./sheet-document";

function floor(sizes: Array<{ width: number; height: number }>): PdfDocLike {
  const pages = sizes.map((size, index): PdfPageLike => {
    const page: PdfPageLike = {
      pageNumber: index + 1,
      rotate: 0,
      getViewport: ({ scale, rotation = page.rotate }) => sheetViewport(size.width, size.height, { scale, rotation }),
      render: () => ({ promise: Promise.resolve(), cancel() {} }),
      streamTextContent: () => new ReadableStream({ start: (controller) => controller.close() }),
      getTextContent: async () => ({
        items: [{ str: `Room ${index + 1}`, width: 40, height: 10, transform: [10, 0, 0, 10, 100, 300], fontName: "f" }],
        styles: {},
      }),
      cleanup: () => true,
    };
    return page;
  });
  return { numPages: pages.length, getPage: (n) => Promise.resolve(pages[n - 1]!) };
}

// jsdom has no layout observers; the engine only needs them to exist.
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
vi.stubGlobal("ResizeObserver", NoopObserver);
vi.stubGlobal("IntersectionObserver", NoopObserver);
if (!window.matchMedia) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
}

afterEach(() => cleanup());

describe("EngineViewer on Survey's engine", () => {
  it("puts one Walkthru page box per engine page, keyed, sized and turned", async () => {
    const sheet = createSheetDocument({
      pages: [
        { key: "f1:0", kind: "pdf", floorId: "f1", sourcePageIndex: 0 },
        { key: "f1:1", kind: "pdf", floorId: "f1", sourcePageIndex: 1, turn: 90 },
      ],
      floorDocs: new Map([["f1", floor([{ width: 612, height: 792 }, { width: 792, height: 612 }])]]),
      fingerprint: "integration",
    });
    const pages = new Map<string, SheetPageInfo>(
      sheet.specs.map((spec, index) => [
        spec.key,
        { spec, pageIndex: index, assetId: "asset-1", copyOf: null, blank: false },
      ]),
    );
    const engineRef: { current: SurveyEngineHandle | null } = { current: null };
    const match = {
      id: "m1",
      rectangles: [{ x: 200, y: 100, width: 80, height: 20 }],
    } as unknown as RailSearchResult;
    const loaded = vi.fn();
    const host = document.createElement("div");
    host.style.width = "800px";
    host.style.height = "600px";
    document.body.appendChild(host);
    await act(async () => {
      render(
        <EngineViewer
          viewerId="engine-test"
          document={sheet}
          pages={pages}
          tabActive
          activeTool="select"
          textSelect={false}
          selectionOwner="w1"
          engineRef={engineRef}
          searchResultsByPage={{ "f1:0": [match] }}
          activeSearchResultId="m1"
          onDocumentLoaded={loaded}
        />,
        { container: host },
      );
    });
    await waitFor(() => expect(loaded).toHaveBeenCalled());
    expect(engineRef.current?.getPageCount()).toBe(2);
    await waitFor(() => expect(document.querySelectorAll("[data-survey-engine-page]")).toHaveLength(2));

    const first = document.querySelector<HTMLElement>('[data-page-key="f1:0"]')!;
    expect(first.closest('[data-pdfjs-page-overlay-host="true"]')).not.toBeNull();
    expect(first.closest(".survey-pdfjs-page-div")).toHaveAttribute("data-page-number", "1");
    // The upright page at 96/72 CSS px per point, as the react-pdf page box was.
    expect(first.style.width).toBe("816px");
    expect(first.style.height).toBe("1056px");
    expect(first).toHaveAttribute("data-pdf-asset-id", "asset-1");
    expect(first).toHaveAttribute("data-page-width-pt", "612");
    expect(first.closest(".survey-pdfjs-page-div")).toHaveAttribute("data-marks-layer", "walkthru");

    // A found word's box is in the page box's units, so it sits on the word at
    // every zoom.
    const found = first.querySelector<HTMLElement>("[data-search-highlight-rect]")!;
    expect([found.style.left, found.style.top, found.style.width]).toEqual(["200px", "100px", "80px"]);

    const turned = document.querySelector<HTMLElement>('[data-page-key="f1:1"]')!;
    expect(turned).toHaveAttribute("data-view-rotation", "90");
    // The upright box of the turned page, rotated inside a frame the turned size.
    expect(turned.style.width).toBe("1056px");
    expect(turned.style.transform).toBe("rotate(90deg)");
    const frame = turned.parentElement!;
    expect(frame.style.width).toBe("816px");
    expect(frame.style.transform).toContain("var(--survey-page-scale");

    // Highlight, Underline and the measurement labels read each page's words,
    // laid out on the upright page the marks sit on.
    expect((await loadTextForPage("f1:0"))?.text).toBe("Room 1");
    const turnedText = await loadTextForPage("f1:1");
    expect(turnedText?.text).toBe("Room 2");
    expect(turnedText?.viewportSize).toEqual({ width: 1056, height: 816 });

    const box = engineRef.current?.getPageOverlayHost(2);
    expect(box?.contains(turned)).toBe(true);
    host.remove();
  });

  it("marks a hidden tab's engine as behind and lets a text drag through the page boxes", async () => {
    const sheet = createSheetDocument({
      pages: [{ key: "f1:0", kind: "pdf", floorId: "f1", sourcePageIndex: 0 }],
      floorDocs: new Map([["f1", floor([{ width: 612, height: 792 }])]]),
      fingerprint: "behind",
    });
    const pages = new Map<string, SheetPageInfo>(
      sheet.specs.map((spec, index) => [
        spec.key,
        { spec, pageIndex: index, assetId: "asset-1", copyOf: null, blank: false },
      ]),
    );
    const loaded = vi.fn();
    const props = {
      viewerId: "engine-behind",
      document: sheet,
      pages,
      activeTool: "select" as const,
      selectionOwner: "w1",
      engineRef: { current: null as SurveyEngineHandle | null },
      searchResultsByPage: {},
      activeSearchResultId: null,
      onDocumentLoaded: loaded,
    };
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<EngineViewer {...props} tabActive={false} textSelect />);
    });
    // Survey's own keys (Space, PageUp/PageDown, Home/End) skip it.
    expect(document.querySelector('[data-survey-page-engine]')).toHaveAttribute("data-tab-behind", "");
    await waitFor(() => expect(document.querySelector('[data-page-key="f1:0"]')).not.toBeNull());
    expect(document.querySelector<HTMLElement>('[data-page-key="f1:0"]')!.style.pointerEvents).toBe("none");
    await act(async () => {
      view.rerender(<EngineViewer {...props} tabActive textSelect={false} />);
    });
    expect(document.querySelector('[data-survey-page-engine]')).not.toHaveAttribute("data-tab-behind");
    expect(document.querySelector<HTMLElement>('[data-page-key="f1:0"]')!.style.pointerEvents).toBe("auto");
  });
});

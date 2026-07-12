// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RawPdfAnnotation } from "./pdf-imported-annotations";
import {
  clearPdfImportedAnnotationCache,
  usePdfImportedAnnotations,
  type PdfAnnotationPage,
} from "./use-pdf-imported-annotations";

function page(
  getAnnotations: PdfAnnotationPage["getAnnotations"],
): PdfAnnotationPage {
  return {
    getAnnotations,
    getViewport: ({ scale }) => ({
      convertToViewportRectangle: ([x1, y1, x2, y2]) => [
        x1 * scale,
        y1 * scale,
        x2 * scale,
        y2 * scale,
      ],
      convertToViewportPoint: (x, y) => [x * scale, y * scale],
    }),
  };
}

function HookHarness({ pdfPage }: { pdfPage: PdfAnnotationPage }) {
  const {
    annotations,
    selectedAnnotationId,
    setAnnotations,
    setSelectedAnnotationId,
    loadAnnotations,
  } = usePdfImportedAnnotations({
    floorId: "floor-1",
    pageIndex: 0,
    pageKey: "floor-1:0",
    viewportScale: 2,
  });

  return (
    <div>
      <span data-testid="count">{annotations.length}</span>
      <span data-testid="first-left">{annotations[0]?.left ?? "none"}</span>
      <span data-testid="selected">{selectedAnnotationId ?? "none"}</span>
      <button type="button" onClick={() => void loadAnnotations(pdfPage)}>
        Load
      </button>
      <button
        type="button"
        onClick={() =>
          setAnnotations([
            {
              id: "manual",
              subtype: "Text",
              label: "Manual",
              contents: "Manual",
              left: 1,
              top: 2,
              width: 3,
              height: 4,
              rotation: 0,
              originalRect: [1, 2, 3, 4],
              metadata: {},
            },
          ])
        }
      >
        Replace
      </button>
      <button type="button" onClick={() => setSelectedAnnotationId("manual")}>
        Select
      </button>
    </div>
  );
}

describe("usePdfImportedAnnotations", () => {
  afterEach(() => {
    cleanup();
    clearPdfImportedAnnotationCache();
    vi.restoreAllMocks();
  });

  it("loads and maps annotations once per page", async () => {
    const annotations: RawPdfAnnotation[] = [
      {
        rect: [10, 20, 30, 50],
        subtype: "FreeText",
        contentsObj: { str: "Panel note" },
      },
    ];
    const getAnnotations = vi.fn(async () => annotations);
    render(<HookHarness pdfPage={page(getAnnotations)} />);

    const loadButton = screen.getByRole("button", { name: "Load" });
    fireEvent.click(loadButton);
    fireEvent.click(loadButton);

    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });
    expect(getAnnotations).toHaveBeenCalledTimes(1);
    expect(getAnnotations).toHaveBeenCalledWith({ intent: "display" });
    expect(screen.getByTestId("first-left").textContent).toBe("20");
  });

  it("reuses loaded annotations after remounting a page", async () => {
    const annotations: RawPdfAnnotation[] = [
      { id: "annotation-1", rect: [1, 2, 3, 4], subtype: "Text" },
    ];
    const getAnnotations = vi.fn(async () => annotations);
    const pdfPage = page(getAnnotations);
    const { unmount } = render(<HookHarness pdfPage={pdfPage} />);

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });
    unmount();

    render(<HookHarness pdfPage={pdfPage} />);

    expect(screen.getByTestId("count").textContent).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    expect(getAnnotations).toHaveBeenCalledTimes(1);
  });

  it("allows retry after a failed load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const getAnnotations = vi
      .fn<PdfAnnotationPage["getAnnotations"]>()
      .mockRejectedValueOnce(new Error("nope"))
      .mockResolvedValueOnce([
        { id: "annotation-1", rect: [1, 1, 3, 3], subtype: "Text" },
      ]);
    render(<HookHarness pdfPage={page(getAnnotations)} />);

    const loadButton = screen.getByRole("button", { name: "Load" });
    fireEvent.click(loadButton);
    await waitFor(() => {
      expect(warn).toHaveBeenCalledWith(
        "[pdf:annotations:load-failed]",
        expect.objectContaining({ pageKey: "floor-1:0" }),
      );
    });

    fireEvent.click(loadButton);
    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });
    expect(getAnnotations).toHaveBeenCalledTimes(2);
  });

  it("exposes annotation and selected-id setters for overlay edits", () => {
    render(<HookHarness pdfPage={page(vi.fn(async () => []))} />);

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));

    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(screen.getByTestId("selected").textContent).toBe("manual");
  });
});

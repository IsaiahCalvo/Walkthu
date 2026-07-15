// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfAnnotationSuppressedCanvas } from "./pdf-imported-annotation-canvas";

describe("PdfAnnotationSuppressedCanvas", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders the retained base canvas with native annotations disabled", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    const renderPage = vi.fn(() => ({
      promise: Promise.resolve(),
      cancel: vi.fn(),
    }));
    const onRenderSuccess = vi.fn();

    render(
      <PdfAnnotationSuppressedCanvas
        page={{
          getViewport: ({ scale }) => ({ width: 100 * scale, height: 80 * scale }),
          render: renderPage,
        }}
        scale={2}
        devicePixelRatio={1.5}
        onRenderSuccess={onRenderSuccess}
        onRenderError={vi.fn()}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(renderPage).toHaveBeenCalledWith(
      expect.objectContaining({ annotationMode: 0 }),
    );
    expect(onRenderSuccess).toHaveBeenCalledWith(expect.any(HTMLCanvasElement));
  });
});

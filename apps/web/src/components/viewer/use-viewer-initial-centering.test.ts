// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("keeps a saved view until the PDF is measured and clamps it before uncovering the page", async () => {
  const viewport = document.createElement("div");
  const layer = document.createElement("div");
  const pdf = document.createElement("div");
  pdf.dataset.format = "pdf";
  layer.append(pdf);
  viewport.append(layer);
  document.body.append(viewport);
  Object.defineProperties(viewport, { clientWidth: { value: 900 }, clientHeight: { value: 640 } });
  Object.defineProperties(layer, { offsetWidth: { value: 600 }, offsetHeight: { value: 1400 } });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });

  const setTransform = vi.fn();
  const onFittingPdfChange = vi.fn();
  const saved = { tx: 12, ty: -240, scale: 1.25 };
  renderHook(() => useViewerInitialCentering({
    viewportRef: { current: viewport }, zoomLayerRef: { current: layer },
    layerNaturalRef: { current: { w: 0, h: 0 } }, viewportSizeRef: { current: { w: 0, h: 0 } },
    transformRef: { current: saved }, userMovedRef: { current: true }, setTransform,
    onFittingPdfChange,
  }));

  expect(viewport.dataset.fittingPdf).toBe("true");
  expect(onFittingPdfChange).toHaveBeenLastCalledWith(true);
  expect(setTransform).not.toHaveBeenCalled();
  await act(async () => {
    const page = document.createElement("div");
    page.dataset.pageWidthPt = "450";
    page.dataset.pageHeightPt = "600";
    pdf.append(page);
  });
  expect(viewport.dataset.fittingPdf).toBeUndefined();
  expect(onFittingPdfChange).toHaveBeenLastCalledWith(false);
  expect(layer.style.transform).toBe("translate(75px, -240px) scale(1.25)");
  expect(setTransform).toHaveBeenCalledWith({ ...saved, tx: 75 });
});

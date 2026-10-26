// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { readViewerOpeningState } from "./viewer-opening-state";

afterEach(() => { document.body.innerHTML = ""; });

function openingPage() {
  document.body.innerHTML = `<div data-viewer-positioned="true"><div data-page-key="floor:0" data-pdf-page-painted="true" data-pdf-page-ready="false"><canvas></canvas><div class="pdfjsTextLayer" data-ready="true"></div><svg data-stroke-layer-page="floor:0"></svg><div data-testid="pin-overlay"></div></div></div>`;
  const viewport = document.body.firstElementChild as HTMLElement;
  viewport.getBoundingClientRect = () => DOMRect.fromRect({ width: 1000, height: 700 });
  const page = viewport.firstElementChild as HTMLElement;
  page.getBoundingClientRect = () => DOMRect.fromRect({ x: 200, y: 20, width: 600, height: 650 });
  return { viewport, page };
}

it("keeps loading after the raster paints until annotation controls are ready", () => {
  const { viewport, page } = openingPage();
  expect(readViewerOpeningState(viewport)).toBe("loading");
  page.dataset.pdfPageReady = "true";
  expect(readViewerOpeningState(viewport)).toBe("ready");
});

it("waits for real text selection and page input surfaces", () => {
  const { viewport, page } = openingPage();
  page.dataset.pdfPageReady = "true";
  page.querySelector<HTMLElement>(".pdfjsTextLayer")!.dataset.ready = "false";
  expect(readViewerOpeningState(viewport)).toBe("loading");
  page.querySelector<HTMLElement>(".pdfjsTextLayer")!.dataset.ready = "true";
  page.querySelector("svg")!.remove();
  expect(readViewerOpeningState(viewport)).toBe("loading");
});

it("never reveals a page before its first measured position", () => {
  const { viewport, page } = openingPage();
  page.dataset.pdfPageReady = "true";
  delete viewport.dataset.viewerPositioned;
  expect(readViewerOpeningState(viewport)).toBe("loading");
});

it("does not wait for pages outside the visible canvas", () => {
  const { viewport, page } = openingPage();
  page.dataset.pdfPageReady = "true";
  const later = page.cloneNode(true) as HTMLElement;
  later.dataset.pdfPageReady = "false";
  later.getBoundingClientRect = () => DOMRect.fromRect({ y: 1200, width: 600, height: 650 });
  viewport.append(later);
  expect(readViewerOpeningState(viewport)).toBe("ready");
});

it("exposes a load error instead of leaving a loading cover over it", () => {
  const { viewport } = openingPage();
  viewport.innerHTML = '<div role="alert">Could not load PDF</div>';
  expect(readViewerOpeningState(viewport)).toBe("error");
});

// @vitest-environment jsdom
// Walkthru #977 (sweep at 85fab7b): on the first Pages open after loading a
// walk, landscape thumbnails started as tall boxes and snapped to landscape
// when their pictures landed, so page 2 jumped up 129 px. The box now takes
// the page's shape from the viewer's PDF geometry before its picture.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SheetsPanel } from "./floor-rail-sheets-panel";
import type { SheetEntry } from "./floor-rail-model";
import { noteRailPageShape, publishRailPageShapes, resetRailPageShapes } from "./rail-page-shapes";

vi.mock("@/app/actions/drawing-revision-actions", () => ({
  listDrawingVersionsAction: vi.fn(),
  openDrawingVersionAction: vi.fn(),
}));
vi.mock("@/lib/drawing-revision-upload", () => ({ uploadDrawingRevision: vi.fn() }));
vi.mock("@/lib/upload-flow", () => ({ uploadFloorPlanToWalkthrough: vi.fn() }));

afterEach(() => {
  cleanup();
  resetRailPageShapes();
});

function sheet(pageIndex: number, extra: Partial<SheetEntry> = {}): SheetEntry {
  return {
    key: `floor-1:${pageIndex}`,
    floorId: "floor-1",
    pageIndex,
    sheetNumber: pageIndex + 1,
    title: `Sheet ${pageIndex + 1}`,
    nodeCount: 0,
    thumbnailHint: "PDF",
    assetFormat: "pdf",
    signedUrl: "https://example.com/sheet.pdf",
    ...extra,
  };
}

function boxes() {
  return [...document.querySelectorAll<HTMLElement>("[style*='padding-bottom']")].map(
    (box) => box.style.paddingBottom,
  );
}

function renderPanel(entries: SheetEntry[], thumbnails = {}) {
  return render(
    <SheetsPanel
      entries={entries}
      activePageKey={null}
      thumbnails={thumbnails}
      onThumbnailVisible={vi.fn()}
      onJump={vi.fn()}
    />,
  );
}

it("gives a page with no picture yet its landscape shape from the viewer", () => {
  publishRailPageShapes("floor-1", { width: 1584, height: 1224 }, {});
  renderPanel([sheet(0), sheet(1)]);
  const ratio = `${(1224 / 1584) * 100}%`;
  expect(boxes()).toEqual([ratio, ratio]);
});

it("keeps the same shape when the picture lands", () => {
  publishRailPageShapes("floor-1", { width: 1584, height: 1224 }, {});
  const { rerender } = renderPanel([sheet(0)]);
  const before = boxes();
  rerender(
    <SheetsPanel
      entries={[sheet(0)]}
      activePageKey={null}
      thumbnails={{ "floor-1:0": { src: "data:image/jpeg;base64,t", width: 200, height: 155 } }}
      onThumbnailVisible={vi.fn()}
      onJump={vi.fn()}
    />,
  );
  expect(boxes()).toEqual(before);
});

it("uses each page's own size before the first page's", () => {
  publishRailPageShapes("floor-1", { width: 1584, height: 1224 }, { 1: { width: 1224, height: 1584 } });
  renderPanel([sheet(0), sheet(1)]);
  expect(boxes()).toEqual([`${(1224 / 1584) * 100}%`, `${(1584 / 1224) * 100}%`]);
});

it("takes the shape as soon as the viewer learns it, with the panel open", () => {
  renderPanel([sheet(0)]);
  expect(boxes()).toEqual(["129%"]);
  act(() => publishRailPageShapes("floor-1", { width: 200, height: 100 }, {}));
  expect(boxes()).toEqual(["50%"]);
});

it("shapes an added copy like the file page it shows, and a turned page turned", () => {
  publishRailPageShapes("floor-1", { width: 200, height: 100 }, {});
  renderPanel([
    sheet(1000001, { sourcePageIndex: 0 }),
    sheet(0, { rotation: 90 }),
  ]);
  expect(boxes()).toEqual(["50%", "200%"]);
});

it("gives a photo page its own shape too", () => {
  publishRailPageShapes("floor-1", { width: 200, height: 100 }, {});
  renderPanel([sheet(0, { assetFormat: "image", signedUrl: "https://example.com/p.png" })]);
  expect(boxes()).toEqual(["50%"]);
});

it("learns the shapes from the pages the Survey engine reads", async () => {
  noteRailPageShape("floor-1", 0, { width: 1584, height: 1224 });
  noteRailPageShape("floor-1", 1, { width: 1224, height: 1584 });
  await Promise.resolve();
  renderPanel([sheet(0), sheet(1), sheet(2)]);
  const wide = `${(1224 / 1584) * 100}%`;
  // A page not read yet takes the first one's shape.
  expect(boxes()).toEqual([wide, `${(1584 / 1224) * 100}%`, wide]);
});

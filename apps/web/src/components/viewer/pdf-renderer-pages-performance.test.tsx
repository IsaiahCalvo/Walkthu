// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfRendererPages } from "./pdf-renderer-pages";

vi.mock("./pdf-base-scale-page", () => ({
  INITIAL_BASE_SCALE: 2,
  SHIMMER_HEIGHT_PX: 792,
  SHIMMER_WIDTH_PX: 612,
  MemoBaseScalePage: ({
    pageIndex,
    shouldRender,
  }: {
    pageIndex: number;
    shouldRender: boolean;
  }) => (
    <div
      data-testid="mounted-pdf-page"
      data-page-index={pageIndex}
      data-should-render={String(shouldRender)}
    />
  ),
}));

afterEach(cleanup);

describe("PdfRendererPages initial scheduling", () => {
  it("mounts every navigation target but rasterizes only page one initially", () => {
    render(
      <PdfRendererPages
        pages={36}
        scale={1}
        pageBaseScales={{}}
        renderedPageIndices={new Set([0])}
        floorId="floor-1"
        assetId="asset-1"
        documentKey="large.pdf"
        documentColumnWidth={612}
        activeTool="select"
      />,
    );

    expect(screen.getAllByTestId("mounted-pdf-page")).toHaveLength(36);
    expect(
      screen
        .getAllByTestId("mounted-pdf-page")
        .map((node) => Number(node.dataset.pageIndex)),
    ).toEqual(Array.from({ length: 36 }, (_, pageIndex) => pageIndex));
    expect(document.querySelector("[data-pdf-page-spacer]")).toBeNull();
    expect(
      screen
        .getAllByTestId("mounted-pdf-page")
        .filter((node) => node.dataset.shouldRender === "true")
        .map((node) => node.dataset.pageIndex),
    ).toEqual(["0"]);
  });
});

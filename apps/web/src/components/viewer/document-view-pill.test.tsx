// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentViewPill } from "./document-view-pill";
import type { SheetEntry } from "./floor-rail-model";
import { getPageSpread, resetPageSpread } from "./page-spread";
import { ZoomControls } from "./zoom-controls";

const flags = new Set<string>(["page-spreads", "view-strip", "page-grid", "dark-pages"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetPageSpread();
});

function makeSheet(sheetNumber: number, title: string): SheetEntry {
  return {
    key: `floor-1:${sheetNumber - 1}`,
    floorId: "floor-1",
    pageIndex: sheetNumber - 1,
    sheetNumber,
    title,
    nodeCount: 0,
    thumbnailHint: "",
    assetFormat: "pdf",
    signedUrl: null,
  };
}

describe("DocumentViewPill (#443)", () => {
  it("shows document name, muted page count, prev/next buttons, and searchable page picker", async () => {
    const onPageNumberChange = vi.fn();
    const sheets = [
      makeSheet(1, "First Floor Plan"),
      makeSheet(2, "Second Floor Plan"),
      makeSheet(3, "Roof Mechanical"),
    ];

    render(
      <DocumentViewPill
        documentName="Woodland Library"
        sheetEntries={sheets}
        activePageNumber={2}
        pageCount={3}
        zoomMode="fit-page"
        onPageNumberChange={onPageNumberChange}
        onFitPage={() => {}}
        onFitWidth={() => {}}
        onFitHeight={() => {}}
      />,
    );
    await act(async () => {});

    expect(screen.getByTestId("document-view-pill")).toBeTruthy();
    expect(screen.getByTestId("document-view-pill-picker").textContent).toContain("Woodland Library");
    expect(screen.getByTestId("document-view-pill-count").textContent).toBe("2 / 3");

    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onPageNumberChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageNumberChange).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByTestId("document-view-pill-picker"));
    const search = screen.getByRole("searchbox", { name: "Search pages" });
    fireEvent.change(search, { target: { value: "Roof" } });
    fireEvent.click(screen.getByRole("option", { name: /Roof Mechanical/ }));
    expect(onPageNumberChange).toHaveBeenCalledWith(3);
  });

  it("switches page spread directly from the bottom pill and opens View card upward", async () => {
    const onFitWidth = vi.fn();
    render(
      <DocumentViewPill
        documentName="Gymnasium"
        sheetEntries={[makeSheet(1, "Page 1")]}
        activePageNumber={1}
        pageCount={1}
        zoomMode="fit-page"
        onPageNumberChange={() => {}}
        onFitPage={() => {}}
        onFitWidth={onFitWidth}
        onFitHeight={() => {}}
      />,
    );
    await act(async () => {});

    const doubleRadio = screen.getByRole("radio", { name: "Double page view" });
    fireEvent.click(doubleRadio);
    expect(getPageSpread()).toBe("double");
    expect(doubleRadio.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByTestId("document-view-pill-view-button"));
    expect(screen.getByRole("dialog", { name: "View" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Width" }));
    expect(onFitWidth).toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "View" })).toBeNull();
  });

  it("keeps the right rail focused on zoom when page and fit controls move to the bottom pill", () => {
    render(
      <ZoomControls
        scale={0.72}
        zoomMode="fit-page"
        activePageNumber={1}
        pageCount={3}
        onZoomIn={() => {}}
        onZoomOut={() => {}}
        onZoomPercentChange={() => {}}
        onPageNumberChange={() => {}}
        onFitPage={() => {}}
        onFitWidth={() => {}}
        onFitHeight={() => {}}
        placement="rail"
        railOpen={false}
        showPageControl={false}
        showFitControl={false}
      />,
    );

    expect(screen.getByTestId("zoom-controls")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Previous page" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fit options" })).toBeNull();
  });
});

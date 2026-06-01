// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { SheetEntry } from "./floor-rail-model";
import { useFloorRailThumbnails } from "./use-floor-rail-thumbnails";

function floor(id: string): FloorRecord {
  return {
    id,
    name: id,
    level_index: 0,
    active_asset_id: null,
    floor_assets: [],
  };
}

function sheet(
  overrides: Partial<SheetEntry> & Pick<SheetEntry, "key" | "floorId" | "sheetNumber">,
): SheetEntry {
  return {
    key: overrides.key,
    floorId: overrides.floorId,
    pageIndex: overrides.pageIndex ?? 0,
    sheetNumber: overrides.sheetNumber,
    title: overrides.title ?? `Sheet ${overrides.sheetNumber}`,
    nodeCount: overrides.nodeCount ?? 0,
    thumbnailHint: overrides.thumbnailHint ?? "PDF",
    assetFormat: overrides.assetFormat ?? "pdf",
    signedUrl: overrides.signedUrl ?? "https://example.com/sheet.pdf",
  };
}

const DEFAULT_FLOORS = [floor("floor-1")];

function ThumbnailHarness({
  entry,
  floors = DEFAULT_FLOORS,
  renderThumbnail,
}: {
  entry: SheetEntry;
  floors?: FloorRecord[];
  renderThumbnail: Parameters<typeof useFloorRailThumbnails>[0]["renderThumbnail"];
}) {
  const { handleThumbnailVisible, thumbnails } = useFloorRailThumbnails({
    floors,
    renderThumbnail,
  });

  return (
    <button
      type="button"
      data-testid="thumbnail"
      data-src={thumbnails[entry.key]?.src ?? "none"}
      onClick={() => handleThumbnailVisible(entry)}
    >
      Load
    </button>
  );
}

describe("useFloorRailThumbnails", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders each PDF thumbnail once while loading and after it is cached", async () => {
    const entry = sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 });
    const renderThumbnail = vi.fn(async () => ({
      src: "data:image/jpeg;base64,thumb",
      width: 180,
      height: 120,
    }));

    render(<ThumbnailHarness entry={entry} renderThumbnail={renderThumbnail} />);
    const trigger = screen.getByTestId("thumbnail");

    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(renderThumbnail).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(trigger.getAttribute("data-src")).toBe(
        "data:image/jpeg;base64,thumb",
      );
    });

    fireEvent.click(trigger);
    expect(renderThumbnail).toHaveBeenCalledTimes(1);
  });

  it("ignores non-PDF sheets", () => {
    const entry = sheet({
      key: "floor-1:0",
      floorId: "floor-1",
      sheetNumber: 1,
      assetFormat: "png",
    });
    const renderThumbnail = vi.fn();

    render(<ThumbnailHarness entry={entry} renderThumbnail={renderThumbnail} />);
    fireEvent.click(screen.getByTestId("thumbnail"));

    expect(renderThumbnail).not.toHaveBeenCalled();
  });
});

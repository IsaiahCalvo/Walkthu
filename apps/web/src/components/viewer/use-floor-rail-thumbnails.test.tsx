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
    assetId: overrides.assetId,
    assetStoragePath: overrides.assetStoragePath,
  };
}

const DEFAULT_FLOORS = [floor("floor-1")];

function ThumbnailHarness({
  entry,
  floors = DEFAULT_FLOORS,
  renderThumbnail,
  previewCache,
  viewerPictures,
}: {
  entry: SheetEntry;
  floors?: FloorRecord[];
  renderThumbnail: Parameters<typeof useFloorRailThumbnails>[0]["renderThumbnail"];
  previewCache?: Parameters<typeof useFloorRailThumbnails>[0]["previewCache"];
  viewerPictures?: Parameters<typeof useFloorRailThumbnails>[0]["viewerPictures"];
}) {
  const { handleThumbnailVisible, thumbnails } = useFloorRailThumbnails({
    floors,
    renderThumbnail,
    previewCache: previewCache ?? {
      load: async () => null,
      store: async () => false,
    },
    viewerPictures,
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

  it("shows the open viewer's picture at once and has its workers draw the sharp one", async () => {
    const entry = sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 });
    const renderThumbnail = vi.fn();
    const size = { width: 180, height: 120 };
    let finish: (value: { src: string; width: number; height: number }) => void = () => {};
    const draw = vi.fn(() => new Promise<{ src: string; width: number; height: number }>((resolve) => { finish = resolve; }));

    render(
      <ThumbnailHarness
        entry={entry}
        renderThumbnail={renderThumbnail}
        viewerPictures={{ kept: () => ({ src: "data:kept", ...size }), draw }}
      />,
    );
    const trigger = screen.getByTestId("thumbnail");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("data-src")).toBe("data:kept");
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(1));
    finish({ src: "data:sharp", ...size });
    await waitFor(() => expect(trigger.getAttribute("data-src")).toBe("data:sharp"));
    expect(renderThumbnail).not.toHaveBeenCalled();
  });

  it("draws the page itself when the viewer's workers can't", async () => {
    const entry = sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 });
    const renderThumbnail = vi.fn(async () => ({ src: "data:own", width: 180, height: 120 }));
    render(
      <ThumbnailHarness
        entry={entry}
        renderThumbnail={renderThumbnail}
        viewerPictures={{ kept: () => null, draw: async () => null }}
      />,
    );
    const trigger = screen.getByTestId("thumbnail");
    fireEvent.click(trigger);
    await waitFor(() => expect(trigger.getAttribute("data-src")).toBe("data:own"));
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

  it("shows a preview kept on the device without drawing the page", async () => {
    const entry = sheet({
      key: "floor-1:2",
      floorId: "floor-1",
      sheetNumber: 3,
      pageIndex: 2,
      assetId: "asset-1",
      assetStoragePath: "w/floor.pdf",
    });
    const renderThumbnail = vi.fn();
    const load = vi.fn(async () => ({
      src: "data:image/jpeg;base64,kept",
      width: 180,
      height: 120,
    }));
    const store = vi.fn(async () => true);

    render(
      <ThumbnailHarness
        entry={entry}
        renderThumbnail={renderThumbnail}
        previewCache={{ load, store }}
      />,
    );
    fireEvent.click(screen.getByTestId("thumbnail"));

    await waitFor(() => {
      expect(screen.getByTestId("thumbnail").getAttribute("data-src")).toBe(
        "data:image/jpeg;base64,kept",
      );
    });
    expect(load).toHaveBeenCalledWith(
      { assetId: "asset-1", storagePath: "w/floor.pdf", rail: 1 },
      2,
    );
    expect(renderThumbnail).not.toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();
  });

  it("keeps a freshly drawn preview on the device", async () => {
    const entry = sheet({
      key: "floor-1:0",
      floorId: "floor-1",
      sheetNumber: 1,
      assetId: "asset-1",
      assetStoragePath: "w/floor.pdf",
    });
    const drawn = { src: "data:image/jpeg;base64,drawn", width: 180, height: 120 };
    const renderThumbnail = vi.fn(async () => drawn);
    const store = vi.fn(async () => true);

    render(
      <ThumbnailHarness
        entry={entry}
        renderThumbnail={renderThumbnail}
        previewCache={{ load: async () => null, store }}
      />,
    );
    fireEvent.click(screen.getByTestId("thumbnail"));

    await waitFor(() => {
      expect(store).toHaveBeenCalledWith(
        { assetId: "asset-1", storagePath: "w/floor.pdf", rail: 1 },
        0,
        drawn,
      );
    });
  });

  it("draws the picture again for a sharper screen, and shows the old one until then", async () => {
    const entry = sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1, assetId: "asset-1", assetStoragePath: "w/floor.pdf" });
    const renderThumbnail = vi.fn(async () => ({ src: `data:image/jpeg;base64,at${window.devicePixelRatio}`, width: 180, height: 120 }));
    const load = vi.fn(async () => null);
    const shown = () => screen.getByTestId("thumbnail").getAttribute("data-src");
    render(<ThumbnailHarness entry={entry} renderThumbnail={renderThumbnail} previewCache={{ load, store: async () => true }} />);
    fireEvent.click(screen.getByTestId("thumbnail"));
    await waitFor(() => expect(shown()).toBe("data:image/jpeg;base64,at1"));

    vi.stubGlobal("devicePixelRatio", 2);
    fireEvent(window, new Event("resize"));
    expect(shown()).toBe("data:image/jpeg;base64,at1");
    fireEvent.click(screen.getByTestId("thumbnail"));
    await waitFor(() => expect(shown()).toBe("data:image/jpeg;base64,at2"));
    expect(load).toHaveBeenCalledWith({ assetId: "asset-1", storagePath: "w/floor.pdf", rail: 2 }, 0);
    fireEvent.click(screen.getByTestId("thumbnail"));
    expect(renderThumbnail).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("keeps drawn previews when a refresh brings the same files", async () => {
    const entry = sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 });
    const renderThumbnail = vi.fn(async () => ({
      src: "data:image/jpeg;base64,thumb",
      width: 180,
      height: 120,
    }));

    const { rerender } = render(
      <ThumbnailHarness
        entry={entry}
        floors={[floor("floor-1")]}
        renderThumbnail={renderThumbnail}
      />,
    );
    fireEvent.click(screen.getByTestId("thumbnail"));
    await waitFor(() => {
      expect(screen.getByTestId("thumbnail").getAttribute("data-src")).toBe(
        "data:image/jpeg;base64,thumb",
      );
    });

    rerender(
      <ThumbnailHarness
        entry={entry}
        floors={[floor("floor-1")]}
        renderThumbnail={renderThumbnail}
      />,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByTestId("thumbnail").getAttribute("data-src")).toBe(
      "data:image/jpeg;base64,thumb",
    );
  });

  it("shows a small copy of a page the viewer has drawn until the real thumbnail is ready", async () => {
    const page = document.createElement("div");
    page.className = "survey-pdfjs-page-div";
    page.innerHTML = '<canvas width="800" height="400"></canvas><div data-survey-engine-page="" data-page-key="floor-1:0"></div>';
    document.body.append(page);
    const canvas = page.querySelector("canvas")!;
    canvas.getClientRects = () => [{}] as unknown as DOMRectList;
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn() } as never);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:drawn");
    let finish = (_: { src: string; width: number; height: number }) => {};
    const store = vi.fn(async () => true);
    try {
      render(
        <ThumbnailHarness
          entry={sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 })}
          renderThumbnail={() => new Promise((resolve) => { finish = resolve; })}
          previewCache={{ load: async () => null, store }}
        />,
      );
      fireEvent.click(screen.getByTestId("thumbnail"));
      await waitFor(() => expect(screen.getByTestId("thumbnail").dataset.src).toBe("data:drawn"));
      expect(store).not.toHaveBeenCalled();
      finish({ src: "data:real", width: 200, height: 100 });
      await waitFor(() => expect(screen.getByTestId("thumbnail").dataset.src).toBe("data:real"));
    } finally {
      getContext.mockRestore();
      toDataURL.mockRestore();
      page.remove();
    }
  });
});

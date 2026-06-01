import { describe, expect, it, vi } from "vitest";
import {
  replacePdfHighFidelityTiles,
  type PdfHighFidelityTile,
} from "./use-pdf-high-fidelity-tiles";

function tile(key: string, objectUrl: string): PdfHighFidelityTile {
  return {
    key,
    left: 0,
    top: 0,
    width: 100,
    height: 100,
    displayedScale: 2,
    rasterScale: 3,
    bitmapWidth: 300,
    bitmapHeight: 300,
    objectUrl,
  };
}

describe("replacePdfHighFidelityTiles", () => {
  it("revokes only object URLs that are not retained by the next tiles", () => {
    const revokeObjectUrl = vi.fn();
    const retained = tile("b", "blob:retained");
    const nextTiles = [retained, tile("c", "blob:new")];

    const result = replacePdfHighFidelityTiles({
      previousTiles: [tile("a", "blob:removed"), retained],
      updater: nextTiles,
      revokeObjectUrl,
    });

    expect(result).toBe(nextTiles);
    expect(revokeObjectUrl).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:removed");
  });

  it("supports updater functions and revokes replaced tile URLs", () => {
    const revokeObjectUrl = vi.fn();
    const previousTiles = [tile("a", "blob:old")];

    const result = replacePdfHighFidelityTiles({
      previousTiles,
      updater: (prev) => [
        ...prev.filter((previous) => previous.key !== "a"),
        tile("a", "blob:new"),
      ],
      revokeObjectUrl,
    });

    expect(result).toEqual([tile("a", "blob:new")]);
    expect(revokeObjectUrl).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:old");
  });
});

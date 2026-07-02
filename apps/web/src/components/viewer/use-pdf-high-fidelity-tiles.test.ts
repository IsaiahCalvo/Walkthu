import { describe, expect, it, vi } from "vitest";
import {
  replacePdfHighFidelityTiles,
  type PdfHighFidelityTile,
} from "./use-pdf-high-fidelity-tiles";

function fakeCanvas(label: string): HTMLCanvasElement {
  return { label, width: 300, height: 300 } as unknown as HTMLCanvasElement;
}

function tile(key: string, canvas: HTMLCanvasElement): PdfHighFidelityTile {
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
    canvas,
  };
}

describe("replacePdfHighFidelityTiles", () => {
  it("releases only canvases that are not retained by the next tiles", () => {
    const releaseCanvas = vi.fn();
    const removed = fakeCanvas("removed");
    const retainedCanvas = fakeCanvas("retained");
    const retained = tile("b", retainedCanvas);
    const nextTiles = [retained, tile("c", fakeCanvas("new"))];

    const result = replacePdfHighFidelityTiles({
      previousTiles: [tile("a", removed), retained],
      updater: nextTiles,
      releaseCanvas,
    });

    expect(result).toBe(nextTiles);
    expect(releaseCanvas).toHaveBeenCalledTimes(1);
    expect(releaseCanvas).toHaveBeenCalledWith(removed);
  });

  it("supports updater functions and releases replaced tile canvases", () => {
    const releaseCanvas = vi.fn();
    const oldCanvas = fakeCanvas("old");
    const newCanvas = fakeCanvas("new");
    const previousTiles = [tile("a", oldCanvas)];

    const result = replacePdfHighFidelityTiles({
      previousTiles,
      updater: (prev) => [
        ...prev.filter((previous) => previous.key !== "a"),
        tile("a", newCanvas),
      ],
      releaseCanvas,
    });

    expect(result).toEqual([tile("a", newCanvas)]);
    expect(releaseCanvas).toHaveBeenCalledTimes(1);
    expect(releaseCanvas).toHaveBeenCalledWith(oldCanvas);
  });
});

// @vitest-environment jsdom
// A black signature could not be seen on Dark pages (KAL-1018). Survey's rule draws it light.
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyDarkPages } from "../dark-pages";
import { serializeStrokeLayer } from "../live-thumbnail-capture";
import { DrawnMark } from "./drawn-mark";

const INK = "data:image/png;base64,aW5r";
const LIGHT = "data:image/png;base64,bGlnaHQ=";
const PHOTO = "data:image/png;base64,cGhvdG8=";
let drawn = "";

class LoadedImage {
  naturalWidth = 2;
  naturalHeight = 2;
  onload: (() => void) | null = null;
  set src(value: string) {
    drawn = value;
    this.onload?.();
  }
}

const ring = [[0.1, 0.2], [0.3, 0.2], [0.3, 0.4], [0.1, 0.4], [0.1, 0.2]].map(([xPct, yPct]) => ({ xPct, yPct }));
const mark = (src: string, plain = false) => (
  <svg>
    <DrawnMark
      plain={plain}
      annotation={{ id: "a", kind: "pen" }}
      stroke={{
        points: ring,
        geometry: { type: "centerline", segments: [ring] },
        color: "#000000",
        opacity: 1,
        widthPx: 1,
        shape: { kind: "rect" },
        image: { src, width: 2, height: 2 },
      }}
      pageRect={{ w: 100, h: 100 }}
      pageSizePt={null}
      unitScale={1}
    />
  </svg>
);
const pictures = (root: ParentNode) => [...root.querySelectorAll("image")].map((image) => image.getAttribute("href"));

beforeEach(() => {
  vi.stubGlobal("Image", LoadedImage);
  // Two clear pixels, then two of black ink, or four grey ones for a photo.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
    drawImage: () => {},
    fillRect: () => {},
    getImageData: () => ({
      data: Uint8ClampedArray.from(drawn === INK ? [0, 0, 0, 0, 0, 0, 0, 0, 17, 17, 17, 255, 17, 17, 17, 255] : Array(16).fill(200)),
    }),
  })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(LIGHT);
});
afterEach(() => {
  act(() => applyDarkPages(false));
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a black picture mark on Dark pages", () => {
  it("shows light while they are on, over its own picture", async () => {
    const { container } = render(mark(INK));
    expect(pictures(container)).toEqual([INK]);
    act(() => applyDarkPages(true));
    await waitFor(() => expect(pictures(container)).toEqual([INK, LIGHT]));
    const svg = container.querySelector("svg")!;
    Object.defineProperties(svg, { clientWidth: { value: 100 }, clientHeight: { value: 100 } });
    const taken = serializeStrokeLayer(svg)!;
    expect(taken).toContain(INK);
    expect(taken).not.toContain(LIGHT);
    act(() => applyDarkPages(false));
    expect(pictures(container)).toEqual([INK]);
  });

  it("stays black in the Pages panel, on light paper", () => {
    const { container } = render(mark(INK, true));
    act(() => applyDarkPages(true));
    expect(pictures(container)).toEqual([INK]);
  });

  it("leaves a photo as it is", () => {
    const { container } = render(mark(PHOTO));
    act(() => applyDarkPages(true));
    expect(pictures(container)).toEqual([PHOTO]);
  });
});

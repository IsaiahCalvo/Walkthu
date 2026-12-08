// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveScale } from "./viewer-live-scale";
import { ZoomControls } from "./zoom-controls";

// #849: after Ctrl+wheel the plan zoomed, but the rail chip still read 98%
// until the viewer's 800 ms React sync. The chip now reads the live scale.

const frames: FrameRequestCallback[] = [];
beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    frames.push(cb);
    return frames.length;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  frames.length = 0;
});
const runFrame = () => act(() => frames.splice(0).forEach((cb) => cb(0)));

function chip(liveScale?: ReturnType<typeof createLiveScale>, scale = 0.98) {
  const noop = () => {};
  return render(
    <ZoomControls
      scale={scale}
      liveScale={liveScale}
      zoomMode="custom"
      activePageNumber={1}
      pageCount={1}
      onZoomIn={noop}
      onZoomOut={noop}
      onZoomPercentChange={noop}
      onPageNumberChange={noop}
      onFitPage={noop}
      onFitWidth={noop}
      onFitHeight={noop}
      placement="rail"
      railOpen={false}
      showPageControl={false}
      showFitControl={false}
    />,
  );
}

describe("#849 zoom percent follows the live scale", () => {
  it("shows the live scale on the next frame, before the React transform syncs", () => {
    const live = createLiveScale(0.98);
    chip(live);
    expect(screen.getByText("98%")).toBeTruthy();

    act(() => {
      live.set(1.4);
      live.set(1.69);
    });
    expect(screen.getByText("98%")).toBeTruthy(); // at most once a frame
    runFrame();
    expect(screen.getByText("169%")).toBeTruthy();
    expect(frames).toHaveLength(0);
  });

  it("falls back to the scale prop with no live store", () => {
    chip(undefined, 2.5);
    expect(screen.getByText("250%")).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRef } from "react";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("keeps the page under the pointer when selection opens a formatting row", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  let top = 48;
  const transform = { current: { tx: 20, ty: 100, scale: 2 } },
    apply = vi.fn(),
    setTransform = vi.fn();
  function Harness() {
    const viewportRef = useRef<HTMLDivElement>(null),
      zoomLayerRef = useRef<HTMLDivElement>(null),
      moved = useRef(true),
      size = useRef({ w: 800, h: 600 }),
      layerSize = useRef({ w: 1000, h: 2000 });
    useViewerInitialCentering({
      viewportRef,
      zoomLayerRef,
      userMovedRef: moved,
      layerNaturalRef: layerSize,
      viewportSizeRef: size,
      transformRef: transform,
      setTransform,
      applyLiveTransform: apply,
    });
    return (
      <div data-testid="walkthrough-viewer">
        <div data-testid="viewer-tool-subrow-slot" />
        <div
          ref={(el) => {
            viewportRef.current = el;
            if (el) el.getBoundingClientRect = () => ({ top }) as DOMRect;
          }}
        >
          <div ref={zoomLayerRef} />
        </div>
      </div>
    );
  }
  const { getByTestId } = render(<Harness />);
  top = 90;
  await act(async () => {
    getByTestId("viewer-tool-subrow-slot").append(
      document.createElement("div"),
    );
  });
  expect(apply).toHaveBeenLastCalledWith({ tx: 20, ty: 58, scale: 2 });
  expect(setTransform).toHaveBeenLastCalledWith({ tx: 20, ty: 58, scale: 2 });
});

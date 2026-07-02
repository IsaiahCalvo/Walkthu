// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  dispatchWalkthroughSignal,
} from "@/lib/walkthrough-events";
import type { PdfRendererHandle } from "./pdf-renderer";
import { usePdfRendererRegistry } from "./use-pdf-renderer-registry";
import type { ViewerTransform } from "./viewer-transform";

function handle(): PdfRendererHandle {
  return {
    commitSettle: vi.fn(),
    preparePage: vi.fn(),
  };
}

function RegistryHarness({
  isActive = true,
  scale,
  liveScale,
  rendererHandle,
}: {
  isActive?: boolean;
  scale: number;
  liveScale?: number;
  rendererHandle: PdfRendererHandle;
}) {
  const transformRef = {
    current: {
      tx: 0,
      ty: 0,
      scale: liveScale ?? scale,
    } satisfies ViewerTransform,
  };
  const { handleRendererReady, preparePdfPage } = usePdfRendererRegistry({
    isActive,
    transformScale: scale,
    transformRef,
  });

  return (
    <div>
      <button
        type="button"
        onClick={() => handleRendererReady("floor-1", rendererHandle)}
      >
        Register
      </button>
      <button type="button" onClick={() => handleRendererReady("floor-1", null)}>
        Unregister
      </button>
      <button type="button" onClick={() => preparePdfPage("floor-1", 2)}>
        Prepare
      </button>
    </div>
  );
}

describe("usePdfRendererRegistry", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("registers, unregisters, and prepares pages with the current raster target", () => {
    const rendererHandle = handle();
    const { getByText } = render(
      <RegistryHarness scale={3} rendererHandle={rendererHandle} />,
    );

    fireEvent.click(getByText("Register"));
    expect(rendererHandle.commitSettle).toHaveBeenCalledWith(3);

    fireEvent.click(getByText("Prepare"));
    expect(rendererHandle.preparePage).toHaveBeenCalledWith(2, 3);

    fireEvent.click(getByText("Unregister"));
    fireEvent.click(getByText("Prepare"));
    expect(rendererHandle.preparePage).toHaveBeenCalledTimes(1);
  });

  it("applies the low-zoom detail raster floor on initial registration", () => {
    const rendererHandle = handle();
    const { getByText } = render(
      <RegistryHarness scale={0.5} rendererHandle={rendererHandle} />,
    );

    fireEvent.click(getByText("Register"));

    expect(rendererHandle.commitSettle).toHaveBeenCalledWith(2.2);
  });

  it("debounces settle commits after scale changes", () => {
    vi.useFakeTimers();
    const rendererHandle = handle();
    const { getByText, rerender } = render(
      <RegistryHarness scale={2} rendererHandle={rendererHandle} />,
    );
    fireEvent.click(getByText("Register"));
    expect(rendererHandle.commitSettle).toHaveBeenCalledTimes(1);

    rerender(<RegistryHarness scale={4} rendererHandle={rendererHandle} />);

    act(() => {
      vi.advanceTimersByTime(179);
    });
    expect(rendererHandle.commitSettle).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(rendererHandle.commitSettle).toHaveBeenLastCalledWith(4);
  });

  it("does not schedule settle commits while inactive", () => {
    vi.useFakeTimers();
    const rendererHandle = handle();
    const { getByText, rerender } = render(
      <RegistryHarness
        isActive={false}
        scale={2}
        rendererHandle={rendererHandle}
      />,
    );
    fireEvent.click(getByText("Register"));

    rerender(
      <RegistryHarness
        isActive={false}
        scale={4}
        rendererHandle={rendererHandle}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(180);
    });

    expect(rendererHandle.commitSettle).toHaveBeenCalledTimes(1);
  });

  it("settles from the live transform ref shortly after the last interaction", () => {
    vi.useFakeTimers();
    const rendererHandle = handle();
    const { getByText } = render(
      // React state still reports scale 2; the live gesture is already at 5.
      <RegistryHarness scale={2} liveScale={5} rendererHandle={rendererHandle} />,
    );
    fireEvent.click(getByText("Register"));
    act(() => {
      // Flush the mount-time settle so only the interaction path remains.
      vi.advanceTimersByTime(180);
    });
    rendererHandle.commitSettle = vi.fn();

    act(() => {
      dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
      vi.advanceTimersByTime(100);
      // A second input restarts the settle timer.
      dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
      vi.advanceTimersByTime(179);
    });
    expect(rendererHandle.commitSettle).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(rendererHandle.commitSettle).toHaveBeenCalledTimes(1);
    expect(rendererHandle.commitSettle).toHaveBeenCalledWith(5);
  });

  it("ignores interaction signals while inactive", () => {
    vi.useFakeTimers();
    const rendererHandle = handle();
    const { getByText } = render(
      <RegistryHarness
        isActive={false}
        scale={2}
        liveScale={5}
        rendererHandle={rendererHandle}
      />,
    );
    fireEvent.click(getByText("Register"));
    rendererHandle.commitSettle = vi.fn();

    act(() => {
      dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
      vi.advanceTimersByTime(500);
    });

    expect(rendererHandle.commitSettle).not.toHaveBeenCalled();
  });
});

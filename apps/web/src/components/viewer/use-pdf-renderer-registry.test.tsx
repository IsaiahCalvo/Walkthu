// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PdfRendererHandle } from "./pdf-renderer";
import { usePdfRendererRegistry } from "./use-pdf-renderer-registry";
import type { ViewerTransform } from "./viewer-transform";

function handle(): PdfRendererHandle {
  return {
    commitSettle: vi.fn(),
    preparePage: vi.fn(),
    prepareDocumentGeometry: vi.fn(),
  };
}

function RegistryHarness({
  isActive = true,
  scale,
  rendererHandle,
  replacementHandle,
}: {
  isActive?: boolean;
  scale: number;
  rendererHandle: PdfRendererHandle;
  replacementHandle?: PdfRendererHandle;
}) {
  const transformRef = {
    current: { tx: 0, ty: 0, scale } satisfies ViewerTransform,
  };
  const {
    handleRendererReady,
    capturePdfRenderer,
    arePdfRendererSnapshotsCurrent,
    preparePdfFloor,
    preparePdfPage,
  } = usePdfRendererRegistry({
    isActive,
    transformScale: scale,
    transformRef,
  });
  const capturedRef = useRef<ReturnType<typeof capturePdfRenderer>>(null);
  const [capturedIsCurrent, setCapturedIsCurrent] = useState(false);
  const identity = {
    assetId: "asset-1",
    documentKey: "https://example.test/asset-1.pdf",
  };

  return (
    <div>
      <button
        type="button"
        onClick={() =>
          handleRendererReady("floor-1", {
            status: "ready",
            identity,
            handle: rendererHandle,
          })
        }
      >
        Register
      </button>
      <button
        type="button"
        onClick={() =>
          handleRendererReady("floor-1", {
            status: "removed",
            identity,
            handle: rendererHandle,
          })
        }
      >
        Unregister
      </button>
      {replacementHandle ? (
        <button
          type="button"
          onClick={() =>
            handleRendererReady("floor-1", {
              status: "ready",
              identity,
              handle: replacementHandle,
            })
          }
        >
          Register replacement
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => {
          capturedRef.current = capturePdfRenderer("floor-1", identity);
          setCapturedIsCurrent(
            capturedRef.current
              ? arePdfRendererSnapshotsCurrent([capturedRef.current])
              : false,
          );
        }}
      >
        Capture
      </button>
      <output>{String(capturedIsCurrent)}</output>
      <button
        type="button"
        onClick={() => {
          if (capturedRef.current) {
            void preparePdfPage(capturedRef.current, 2);
          }
        }}
      >
        Prepare
      </button>
      <button
        type="button"
        onClick={() => {
          if (capturedRef.current) {
            void preparePdfFloor(capturedRef.current);
          }
        }}
      >
        Prepare floor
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

    fireEvent.click(getByText("Capture"));
    fireEvent.click(getByText("Prepare"));
    expect(rendererHandle.preparePage).toHaveBeenCalledWith(2, 3);

    fireEvent.click(getByText("Prepare floor"));
    expect(rendererHandle.prepareDocumentGeometry).toHaveBeenCalledTimes(1);

    fireEvent.click(getByText("Unregister"));
    fireEvent.click(getByText("Capture"));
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

    expect(rendererHandle.commitSettle).not.toHaveBeenCalled();
  });

  it("invalidates a captured generation when the renderer is replaced", () => {
    const rendererHandle = handle();
    const replacementHandle = handle();
    const { getByText } = render(
      <RegistryHarness
        scale={2}
        rendererHandle={rendererHandle}
        replacementHandle={replacementHandle}
      />,
    );

    fireEvent.click(getByText("Register"));
    fireEvent.click(getByText("Capture"));
    expect(getByText("true")).toBeTruthy();
    fireEvent.click(getByText("Register replacement"));
    fireEvent.click(getByText("Prepare"));

    expect(rendererHandle.preparePage).not.toHaveBeenCalled();
    expect(replacementHandle.preparePage).not.toHaveBeenCalled();

    fireEvent.click(getByText("Capture"));
    fireEvent.click(getByText("Prepare"));
    expect(replacementHandle.preparePage).toHaveBeenCalledWith(2, 2);
  });

  it("ignores stale unregistration from a replaced renderer", () => {
    const rendererHandle = handle();
    const replacementHandle = handle();
    const { getByText } = render(
      <RegistryHarness
        scale={2}
        rendererHandle={rendererHandle}
        replacementHandle={replacementHandle}
      />,
    );

    fireEvent.click(getByText("Register"));
    fireEvent.click(getByText("Register replacement"));
    fireEvent.click(getByText("Unregister"));
    fireEvent.click(getByText("Capture"));
    fireEvent.click(getByText("Prepare"));

    expect(replacementHandle.preparePage).toHaveBeenCalledWith(2, 2);
  });
});

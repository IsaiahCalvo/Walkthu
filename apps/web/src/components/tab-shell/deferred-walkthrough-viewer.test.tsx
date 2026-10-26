// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeferredWalkthroughViewer } from "./deferred-walkthrough-viewer";
const rasterState = vi.hoisted(() => ({ painted: true }));

vi.mock("next/dynamic", () => ({
  default: () =>
    function MockViewer({ isActive }: { isActive?: boolean }) {
      return isActive ? (
        <div data-page-index="0" data-pdf-page-painted={String(rasterState.painted)}>
          <canvas width={100} height={100} />
        </div>
      ) : (
        <canvas data-unrelated-canvas width={100} height={100} />
      );
    },
}));

vi.mock("@/components/dynamic-load-error-boundary", () => ({
  DynamicLoadErrorBoundary: ({ children }: { children: ReactNode }) => children,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
  rasterState.painted = true;
});

describe("DeferredWalkthroughViewer preview handoff", () => {
  it("does not mistake an allocated canvas for a painted PDF page", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ width: 100, height: 100 }));
    rasterState.painted = false;
    const props = deferredProps(true);
    const view = render(<DeferredWalkthroughViewer {...props} />);
    await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    expect(screen.queryByTestId("pdf-first-page-preview")).not.toBeNull();
    rasterState.painted = true;
    view.rerender(<DeferredWalkthroughViewer {...props} />);
    await waitFor(() => expect(screen.queryByTestId("pdf-first-page-preview")).toBeNull());
  });
  it("keeps the bootstrap preview until viewer pixels are ready", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ width: 100, height: 100 }),
    );
    const props = deferredProps(false);
    const view = render(<DeferredWalkthroughViewer {...props} />);

    expect(screen.getByTestId("pdf-first-page-preview")).toBeTruthy();
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    expect(screen.getByTestId("pdf-first-page-preview")).toBeTruthy();

    view.rerender(<DeferredWalkthroughViewer {...props} isActive />);

    await waitFor(() =>
      expect(screen.queryByTestId("pdf-first-page-preview")).toBeNull(),
    );
  });

  it("reveals the viewer when the bootstrap preview fails", async () => {
    const view = render(
      <DeferredWalkthroughViewer
        {...deferredProps(false)}
      />,
    );

    fireEvent.error(screen.getByTestId("pdf-first-page-preview"));

    await waitFor(() =>
      expect(screen.queryByTestId("pdf-first-page-preview")).toBeNull(),
    );
    expect(
      view.container.querySelector("[data-unrelated-canvas]"),
    ).toBeTruthy();
  });

  it("does not overlay a later PDF when the first displayed floor is an image", () => {
    render(
      <DeferredWalkthroughViewer
        {...deferredProps(false)}
        initialData={mixedFloorDetails() as never}
      />,
    );

    expect(screen.queryByTestId("pdf-first-page-preview")).toBeNull();
  });

  it("uses the exact asset preview when restoring a non-first PDF floor", () => {
    sessionStorage.setItem(
      "walkthrough.viewerSession.v1:walk-1",
      JSON.stringify({ activePageKey: "floor-2:0" }),
    );
    render(
      <DeferredWalkthroughViewer
        {...deferredProps(false)}
        initialData={mixedFloorDetails() as never}
      />,
    );

    expect(screen.getByTestId("pdf-first-page-preview").getAttribute("src")).toBe(
      "blob:pdf-2-preview",
    );
  });

  it("releases the in-memory preview bytes when the mounted viewer closes", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const view = render(<DeferredWalkthroughViewer {...deferredProps(false)} />);

    view.unmount();

    expect(revoke).toHaveBeenCalledWith(
      "blob:walk-1-preview",
    );
  });
});

function deferredProps(isActive: boolean) {
  return {
    initialData: detailsWithPreview(),
    isActive,
  } as unknown as ComponentProps<typeof DeferredWalkthroughViewer>;
}

function detailsWithPreview() {
  return {
    id: "walk-1",
    floors: [
      {
        id: "floor-1",
        active_asset_id: "pdf-1",
        floor_assets: [
          {
            id: "pdf-1",
            preview: {
              url: "blob:walk-1-preview",
              width: 990,
              height: 1280,
            },
          },
        ],
      },
    ],
  };
}

function mixedFloorDetails() {
  return {
    id: "walk-1",
    floors: [
      {
        id: "floor-1",
        active_asset_id: "image-1",
        floor_assets: [{ id: "image-1", preview: null }],
      },
      {
        id: "floor-2",
        active_asset_id: "pdf-2",
        floor_assets: [
          {
            id: "pdf-2",
            preview: {
              url: "blob:pdf-2-preview",
              width: 990,
              height: 1280,
            },
          },
        ],
      },
    ],
  };
}

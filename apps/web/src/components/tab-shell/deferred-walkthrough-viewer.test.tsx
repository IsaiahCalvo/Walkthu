// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeferredWalkthroughViewer } from "./deferred-walkthrough-viewer";

vi.mock("next/dynamic", () => ({
  default: () =>
    function MockViewer({
      isActive,
      engineDrawn,
      openFailure,
    }: {
      isActive?: boolean;
      engineDrawn?: boolean;
      openFailure?: "whole" | "corner";
    }) {
      if (openFailure) {
        return (
          <div
            data-testid="pdf-open-failure"
            data-corner={openFailure === "corner" ? "" : undefined}
          />
        );
      }
      if (engineDrawn) {
        return (
          <div
            className="survey-pdfjs-page-div"
            data-page-number="1"
            data-raster-shown=""
          />
        );
      }
      return isActive ? (
        <div data-page-index="0">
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
});

describe("DeferredWalkthroughViewer preview handoff", () => {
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

  it("gives way to the card that says the PDF did not open", async () => {
    const props = deferredProps(false);
    const view = render(<DeferredWalkthroughViewer {...props} />);
    const failing = (openFailure: "whole" | "corner") =>
      view.rerender(
        <DeferredWalkthroughViewer {...props} {...({ openFailure } as object)} />,
      );

    // One file of several: the pages that did open are still on their way.
    failing("corner");
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.getByTestId("pdf-first-page-preview")).toBeTruthy();

    failing("whole");
    await waitFor(() =>
      expect(screen.queryByTestId("pdf-first-page-preview")).toBeNull(),
    );
  });

  it("hands off as soon as Survey's page engine has drawn a page", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ width: 100, height: 100 }),
    );
    const props = deferredProps(false);
    const view = render(<DeferredWalkthroughViewer {...props} />);
    expect(screen.getByTestId("pdf-first-page-preview")).toBeTruthy();

    view.rerender(
      <DeferredWalkthroughViewer
        {...props}
        {...({ engineDrawn: true } as object)}
      />,
    );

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

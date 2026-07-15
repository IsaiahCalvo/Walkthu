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
    function MockViewer({ isActive }: { isActive?: boolean }) {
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
              url: "/api/walkthroughs/walk-1/first-page-preview",
              width: 990,
              height: 1280,
            },
          },
        ],
      },
    ],
  };
}

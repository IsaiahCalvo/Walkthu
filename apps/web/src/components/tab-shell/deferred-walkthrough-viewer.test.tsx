// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { readOpeningChrome, updateOpeningChrome, clearOpeningChrome } from "../viewer/opening-chrome-state";
import { DeferredWalkthroughViewer } from "./deferred-walkthrough-viewer";
const viewerState = vi.hoisted(() => ({ chromeReady: false }));
vi.mock("next/dynamic", () => ({
  default: () => function MockViewer() {
    return <div data-testid="real-viewer" data-viewer-chrome-ready={String(viewerState.chromeReady)} data-viewer-ready="false"><div data-page-index="0" data-pdf-page-painted="true"><canvas /></div></div>;
  },
}));
vi.mock("@/components/dynamic-load-error-boundary", () => ({
  DynamicLoadErrorBoundary: ({ children }: { children: ReactNode }) => children,
}));
afterEach(() => { cleanup(); clearOpeningChrome("walk-1"); viewerState.chromeReady = false; vi.restoreAllMocks(); });
const props = {
  isActive: true,
  initialData: { id: "walk-1", name: "QA", floors: [{ id: "floor-1", floor_assets: [{ id: "pdf-1", preview: { url: "blob:qa", width: 990, height: 1280 } }] }] },
} as unknown as ComponentProps<typeof DeferredWalkthroughViewer>;

it("shows chrome as soon as its module mounts, without waiting for PDF readiness", async () => {
  const view = render(<DeferredWalkthroughViewer {...props} />);
  expect(view.container.querySelector("[data-quiet-loading]")).not.toBeNull();
  expect(view.container.querySelector<HTMLElement>("[data-viewer-content]")!.style.opacity).toBe("0");
  expect(view.container.querySelector("[data-viewer-content]")!.hasAttribute("inert")).toBe(true);
  expect(screen.queryByTestId("pdf-first-page-preview")).toBeNull();
  viewerState.chromeReady = true;
  view.rerender(<DeferredWalkthroughViewer {...props} />);
  await waitFor(() => expect(view.container.querySelector("[data-viewer-loading-shell]")).toBeNull());
  expect(view.container.querySelector<HTMLElement>("[data-viewer-content]")!.style.opacity).toBe("1");
  expect(view.container.querySelector("[data-viewer-content]")!.hasAttribute("inert")).toBe(false);
});

it("shows the early chrome even before the viewer module mounts", () => {
  const view = render(<DeferredWalkthroughViewer {...props} initialData={{ ...props.initialData, floors: [] }} />);
  expect(view.container.querySelector("[data-viewer-loading-shell]")).not.toBeNull();
  expect(screen.getByTestId("real-viewer")).toBeTruthy();
});

it("releases legacy in-memory previews on close", () => {
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const view = render(<DeferredWalkthroughViewer {...props} />);
  view.unmount();
  expect(revoke).toHaveBeenCalledWith("blob:qa");
});

it("keeps early rail choices until the canvas consumers mount", async () => {
  updateOpeningChrome("walk-1", { right: "media" });
  viewerState.chromeReady = true;
  const view = render(<DeferredWalkthroughViewer {...props} />);
  await waitFor(() => expect(view.container.querySelector("[data-viewer-loading-shell]")).toBeNull());
  expect(readOpeningChrome("walk-1").right).toBe("media");
});

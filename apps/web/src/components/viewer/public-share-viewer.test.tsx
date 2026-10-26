// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { PublicShareViewer } from "./public-share-viewer";

const viewerMockState = vi.hoisted(() => ({ shouldThrow: false }));

vi.mock("./walkthrough-viewer", () => ({
  WalkthroughViewer: ({
    initialData,
    mode,
    shareCreatedAt,
    shareExpiresAt,
  }: {
    initialData: WalkthroughDetails;
    mode: string;
    shareCreatedAt: string | null;
    shareExpiresAt: string | null;
  }) => {
    if (viewerMockState.shouldThrow) throw new Error("viewer chunk failed");
    return (
      <div
        data-testid="loaded-share-viewer"
        data-mode={mode}
        data-created-at={shareCreatedAt}
        data-expires-at={shareExpiresAt}
      >
        {initialData.name}
      </div>
    );
  },
}));

afterEach(() => {
  viewerMockState.shouldThrow = false;
  cleanup();
  vi.restoreAllMocks();
});

const initialData = {
  id: "walk-1",
  name: "Shared lobby",
  floors: [],
  nodes: [],
} as unknown as WalkthroughDetails;

describe("PublicShareViewer", () => {
  it("server-renders a truthful shell before the viewer bundle loads", () => {
    const html = renderToString(
      <PublicShareViewer
        initialData={initialData}
        mode="readonly"
        shareCreatedAt="2026-07-13T12:00:00Z"
        shareExpiresAt="2026-07-20T12:00:00Z"
      />,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('data-loading="true"');
  });

  it("loads the viewer after hydration and preserves read-only share props", async () => {
    render(
      <PublicShareViewer
        initialData={initialData}
        mode="readonly"
        shareCreatedAt="2026-07-13T12:00:00Z"
        shareExpiresAt="2026-07-20T12:00:00Z"
      />,
    );

    const viewer = await screen.findByTestId("loaded-share-viewer");
    expect(viewer.textContent).toBe("Shared lobby");
    expect(viewer.getAttribute("data-mode")).toBe("readonly");
    expect(viewer.getAttribute("data-created-at")).toBe(
      "2026-07-13T12:00:00Z",
    );
    expect(viewer.getAttribute("data-expires-at")).toBe(
      "2026-07-20T12:00:00Z",
    );
  });

  it("shows a recoverable failure if the viewer chunk cannot load", async () => {
    viewerMockState.shouldThrow = true;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <PublicShareViewer
        initialData={initialData}
        mode="readonly"
        shareCreatedAt={null}
        shareExpiresAt={null}
      />,
    );

    expect(
      (await screen.findByRole("alert")).textContent,
    ).toContain("Couldn’t load shared walkthrough");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(consoleError).toHaveBeenCalledWith("[share:viewer-load-failed]");
  });
});

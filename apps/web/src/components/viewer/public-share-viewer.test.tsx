// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { PublicShareViewer } from "./public-share-viewer";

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
  }) => (
    <div
      data-testid="loaded-share-viewer"
      data-mode={mode}
      data-created-at={shareCreatedAt}
      data-expires-at={shareExpiresAt}
    >
      {initialData.name}
    </div>
  ),
}));

afterEach(cleanup);

const initialData = {
  id: "walk-1",
  name: "Shared lobby",
  floors: [],
  nodes: [],
} as unknown as WalkthroughDetails;

describe("PublicShareViewer", () => {
  it("server-renders a truthful named shell before the viewer bundle loads", () => {
    const html = renderToString(
      <PublicShareViewer
        initialData={initialData}
        mode="readonly"
        shareCreatedAt="2026-07-13T12:00:00Z"
        shareExpiresAt="2026-07-20T12:00:00Z"
      />,
    );

    expect(html).toContain("Shared lobby");
    expect(html).toContain("Loading floor plan");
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

    expect(screen.getByText("Loading floor plan…")).toBeTruthy();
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
});

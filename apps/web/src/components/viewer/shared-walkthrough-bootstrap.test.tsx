// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SharedWalkthroughBootstrap } from "./shared-walkthrough-bootstrap";

const viewerMock = vi.hoisted(() => vi.fn());

vi.mock("next/dynamic", () => ({
  default: vi.fn(() => (props: unknown) => {
    viewerMock(props);
    return null;
  }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  viewerMock.mockClear();
});

describe("SharedWalkthroughBootstrap", () => {
  it("shows a loading shell then mounts the readonly viewer", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(sharePayload), { status: 200 }),
    );

    render(<SharedWalkthroughBootstrap token="share-token" />);

    expect(screen.getByLabelText("Loading walkthrough")).toBeTruthy();
    await waitFor(() => expect(viewerMock).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith("/api/shared/share-token/details", {
      signal: expect.any(AbortSignal),
    });
    expect(viewerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "readonly",
        shareCreatedAt: null,
        shareExpiresAt: null,
      }),
    );
  });

  it("shows invalid-link feedback without retrying", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(null, { status: 404 }),
    );

    render(<SharedWalkthroughBootstrap token="missing" />);

    expect(await screen.findByText("Shared walkthrough not found")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("retries transient failures", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(sharePayload), { status: 200 }),
      );

    render(<SharedWalkthroughBootstrap token="share-token" />);

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(viewerMock).toHaveBeenCalled());
  });
});

const sharePayload = {
  details: { id: "walk-1" },
  linkMeta: { createdAt: null, expiresAt: null },
};

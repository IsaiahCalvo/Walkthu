// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { HomeBootstrap } from "./home-bootstrap";

const homeTabContentMock = vi.fn((props: unknown) => {
  void props;
  return <div>Loaded Home</div>;
});

vi.mock("./home-tab-content", () => ({
  HomeTabContent: (props: unknown) => homeTabContentMock(props),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  homeTabContentMock.mockClear();
});

describe("HomeBootstrap", () => {
  it("shows the workspace fallback then renders fetched Home data", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          walkthroughs: [],
          pageInfo: { hasNextPage: false, nextCursor: null },
          templateCount: 4,
        }),
        { status: 200 },
      ),
    );

    render(<HomeBootstrap user={user} />);

    expect(screen.getByLabelText("Loading workspace")).toBeTruthy();
    expect(await screen.findByText("Loaded Home")).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/api/walkthroughs/home?bootstrap=1", {
      signal: expect.any(AbortSignal),
    });
    expect(homeTabContentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user,
        walkthroughs: [],
        initialWalkthroughPageInfo: {
          hasNextPage: false,
          nextCursor: null,
        },
        initialTemplateCount: 4,
        initialWorkspace: null,
      }),
    );
  });

  it("offers a retry after a bootstrap failure", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            walkthroughs: [],
            pageInfo: { hasNextPage: false, nextCursor: null },
            templateCount: 0,
          }),
          { status: 200 },
        ),
      );

    render(<HomeBootstrap user={user} />);

    const retry = await screen.findByRole("button", { name: "Retry" });
    fireEvent.click(retry);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Loaded Home")).toBeTruthy();
  });
});

const user = {
  id: "user-1",
  email: "developer@example.com",
  displayName: "Developer",
  preferences: DEFAULT_USER_PREFERENCES,
  accountPlan: "free" as const,
  billingPlanId: "free" as const,
};

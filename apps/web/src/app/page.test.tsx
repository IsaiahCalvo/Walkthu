import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connection } from "next/server";
import { getCurrentUserProfile, getCurrentUserResult } from "@/lib/auth";
import { SESSION_CHECK_UNAVAILABLE_MESSAGE } from "@/lib/auth-errors";
import { renderToStaticMarkup } from "react-dom/server";
import Home from "./page";

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUserResult: vi.fn(async () => ({
    user: {
      id: "user-1",
      email: "stale@example.com",
      displayName: "Stale owner",
      preferences: {},
      accountPlan: "free",
      billingPlanId: "free",
    },
    transientError: false,
  })),
  getCurrentUserProfile: vi.fn(async () => ({
    id: "user-1",
    email: "owner@example.com",
    displayName: "Owner",
    preferences: {},
    accountPlan: "free",
    billingPlanId: "free",
  })),
}));
vi.mock("@/lib/walkthroughs", () => ({
  getWalkthroughsPage: vi.fn(async () => ({
    walkthroughs: [],
    pageInfo: { hasNextPage: false, nextCursor: null },
  })),
  getTemplates: vi.fn(async () => []),
}));

describe("Home page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serializes one request-scoped reference time into HomeTabContent", async () => {
    const referenceTimeMs = Date.parse("2026-07-13T12:00:00Z");
    vi.spyOn(Date, "now").mockReturnValue(referenceTimeMs);

    const element = (await Home()) as ReactElement<{
      initialUpdatedAtReferenceTimeMs: number;
    }>;

    expect(connection).toHaveBeenCalledTimes(1);
    expect(element.props.initialUpdatedAtReferenceTimeMs).toBe(referenceTimeMs);
  });

  it("passes the remotely verified Auth profile to account settings", async () => {
    const element = (await Home()) as ReactElement<{
      user: {
        email: string | null;
        displayName: string | null;
        verifiedDeletionEmail: string | null;
      };
    }>;

    expect(getCurrentUserResult).toHaveBeenCalledTimes(1);
    expect(getCurrentUserProfile).toHaveBeenCalledTimes(1);
    expect(element.props.user).toMatchObject({
      email: "owner@example.com",
      displayName: "Owner",
      verifiedDeletionEmail: "owner@example.com",
    });
  });

  it("keeps the home usable but disables deletion when remote Auth verification fails", async () => {
    vi.mocked(getCurrentUserProfile).mockResolvedValueOnce(null);

    const element = (await Home()) as ReactElement<{
      user: { email: string | null; verifiedDeletionEmail: string | null };
    }>;

    expect(element.props.user).toMatchObject({
      email: "stale@example.com",
      verifiedDeletionEmail: null,
    });
  });

  it("explains why the user sees the sign-in screen when session verification hits a transient outage", async () => {
    vi.mocked(getCurrentUserResult).mockResolvedValueOnce({
      user: null,
      transientError: true,
    });

    const element = (await Home()) as ReactElement;
    const html = renderToStaticMarkup(element);
    expect(html).toContain('role="alert"');
    expect(html).toContain(SESSION_CHECK_UNAVAILABLE_MESSAGE);
  });
});

import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connection } from "next/server";
import Home from "./page";

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({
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
});

import { describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import WalkthroughDetailPage from "./page";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/lib/walkthroughs", () => ({
  getWalkthroughDetails: vi.fn(async () => ({ id: "walk-1" })),
}));

vi.mock("@/components/tab-shell/walkthrough-mount", () => ({
  WalkthroughMount: vi.fn(() => null),
}));

describe("walkthrough route", () => {
  it("keeps auth on the server and defers details to the client mount", async () => {
    const element = await WalkthroughDetailPage({
      params: Promise.resolve({ id: "walk-1" }),
    });

    expect(requireUser).toHaveBeenCalledTimes(1);
    expect(getWalkthroughDetails).not.toHaveBeenCalled();
    expect(element.props).toEqual({ walkthroughId: "walk-1" });
  });

  it("preserves a phone share request when server sign-in is required", async () => {
    await WalkthroughDetailPage({
      params: Promise.resolve({ id: "walk-1" }),
      searchParams: Promise.resolve({ share: "1", unrelated: "drop" }),
    });
    expect(requireUser).toHaveBeenLastCalledWith("/walkthroughs/walk-1?share=1");
  });
});

it("retains only a validated mobile sheet when requiring sign-in", async () => {
  const sheet = "31000000-0000-4000-8000-000000000111:1000001:31000000-0000-4000-8000-000000000112";
  for (const value of [sheet, [sheet, sheet], "wrong-id:1"]) {
    await WalkthroughDetailPage({ params: Promise.resolve({ id: "walk-1" }), searchParams: Promise.resolve({ sheet: value }) });
    expect(requireUser).toHaveBeenLastCalledWith("/walkthroughs/walk-1" + (value === sheet ? "?sheet=" + sheet : ""));
  }
});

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
});

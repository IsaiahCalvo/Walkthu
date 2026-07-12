import { describe, expect, it, vi } from "vitest";
import SharedWalkthroughPage from "./page";

vi.mock("@/components/viewer/shared-walkthrough-bootstrap", () => ({
  SharedWalkthroughBootstrap: vi.fn(() => null),
}));

describe("public shared walkthrough page", () => {
  it("returns a lightweight token-bound client bootstrap", async () => {
    const element = await SharedWalkthroughPage({
      params: Promise.resolve({ token: "valid-share-token" }),
    });

    expect(element.props).toEqual({ token: "valid-share-token" });
  });
});

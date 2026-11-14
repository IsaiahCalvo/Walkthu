import { describe, expect, it, vi } from "vitest";
import {
  initialWalkthroughDetailsUrl,
  prefetchWalkthroughDetails,
  takePrefetchedWalkthroughDetails,
} from "./walkthrough-open-warmup";

vi.mock("@/components/viewer/walkthrough-viewer", () => ({}));

describe("walkthrough open warm-up", () => {
  it("hands one in-flight details request to the viewer, once", async () => {
    const response = new Response("{}");
    const fetchImpl = vi.fn(async () => response) as unknown as typeof fetch;
    let now = 1_000;
    prefetchWalkthroughDetails("walk-1", () => now, fetchImpl);
    prefetchWalkthroughDetails("walk-1", () => now, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      initialWalkthroughDetailsUrl("walk-1"),
    );
    now += 500;
    await expect(takePrefetchedWalkthroughDetails("walk-1", () => now)).resolves.toBe(
      response,
    );
    expect(takePrefetchedWalkthroughDetails("walk-1", () => now)).toBeNull();
  });

  it("drops a prefetch that is too old to trust", () => {
    const fetchImpl = vi.fn(async () => new Response("{}")) as unknown as typeof fetch;
    let now = 0;
    prefetchWalkthroughDetails("walk-2", () => now, fetchImpl);
    now += 10_000;
    expect(takePrefetchedWalkthroughDetails("walk-2", () => now)).toBeNull();
  });

  it("forgets a failed prefetch so the viewer fetches itself", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    prefetchWalkthroughDetails("walk-3", () => 0, fetchImpl);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(takePrefetchedWalkthroughDetails("walk-3", () => 0)).toBeNull();
  });
});

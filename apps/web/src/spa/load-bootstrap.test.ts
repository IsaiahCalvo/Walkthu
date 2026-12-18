import { describe, expect, it, vi } from "vitest";
import { BOOTSTRAP_RETRY_MS, loadBootstrap } from "./load-bootstrap";

const answer = (status: number, body: unknown = null) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

describe("loadBootstrap (KAL-957)", () => {
  it("asks again after a 503 and keeps the account the next answer gives", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(answer(503))
      .mockResolvedValueOnce(answer(503))
      .mockResolvedValueOnce(answer(200, { user: { id: "u1" } }));
    const sleep = vi.fn(async () => {});
    expect(await loadBootstrap({ fetchImpl, sleep })).toEqual({ user: { id: "u1" } });
    expect(sleep.mock.calls).toEqual([[BOOTSTRAP_RETRY_MS[0]], [BOOTSTRAP_RETRY_MS[1]]]);
  });

  it("gives up after its last try", async () => {
    const fetchImpl = vi.fn(async () => answer(503));
    expect(await loadBootstrap({ fetchImpl, sleep: async () => {} })).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(BOOTSTRAP_RETRY_MS.length + 1);
  });

  it("does not ask again once the page has moved on", async () => {
    const fetchImpl = vi.fn(async () => answer(503));
    expect(await loadBootstrap({ fetchImpl, sleep: async () => {}, isCancelled: () => true })).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("takes a signed-out answer at once", async () => {
    const fetchImpl = vi.fn(async () => answer(200, { user: null }));
    const sleep = vi.fn(async () => {});
    expect(await loadBootstrap({ fetchImpl, sleep })).toEqual({ user: null });
    expect(sleep).not.toHaveBeenCalled();
  });
});

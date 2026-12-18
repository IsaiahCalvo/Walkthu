import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ result: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => (await auth.result()).user,
  getCurrentUserProfile: vi.fn(),
  getCurrentUserResult: auth.result,
}));

import { handleBootstrapRequest, handleHomePageDataRequest } from "./page-data";

// KAL-957: a stall at the sign-in service is not a sign-out.
describe("session check during a sign-in service stall", () => {
  beforeEach(() => {
    auth.result.mockReset();
  });

  it("bootstrap answers 503 instead of a signed-out user", async () => {
    auth.result.mockResolvedValue({ user: null, transientError: true });
    const res = await handleBootstrapRequest();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("5");
  });

  it("bootstrap still reports a real sign-out as no user", async () => {
    auth.result.mockResolvedValue({ user: null, transientError: false });
    const res = await handleBootstrapRequest();
    expect(res.status).toBe(200);
    expect((await res.json()).user).toBeNull();
  });

  it("Home answers 503 instead of signed-out", async () => {
    auth.result.mockResolvedValue({ user: null, transientError: true });
    expect((await handleHomePageDataRequest()).status).toBe(503);
  });

  it("Home still answers signed-out after a real sign-out", async () => {
    auth.result.mockResolvedValue({ user: null, transientError: false });
    expect(await (await handleHomePageDataRequest()).json()).toEqual({ kind: "signed-out" });
  });
});

import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { resetRateLimitStore } from "@/lib/rate-limit";

const updateSessionMock = vi.fn();

vi.mock("@/utils/supabase/middleware", () => ({
  updateSession: (...args: unknown[]) => updateSessionMock(...args),
}));

import { proxy } from "./proxy";

function request(pathname: string, ip = "203.0.113.15") {
  return new NextRequest(new URL(`https://app.example${pathname}`), {
    headers: { "x-real-ip": ip },
  });
}

describe("proxy global-ip rate limit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    updateSessionMock.mockResolvedValue(new Response(null, { status: 200 }));
  });

  it("returns a 429 NextResponse with Retry-After on the 101st request from one IP", async () => {
    let last: Awaited<ReturnType<typeof proxy>> | null = null;
    // global-ip cap is 100/10s. The 101st hit from one IP trips it.
    for (let i = 0; i < 101; i += 1) {
      last = await proxy(request("/dashboard"));
    }

    expect(last?.status).toBe(429);
    const retryAfter = last?.headers.get("Retry-After");
    expect(retryAfter).not.toBeNull();
    expect(Number(retryAfter)).toBeGreaterThan(0);
  });

  it("short-circuits a /shared/ request without refreshing the auth session", async () => {
    const response = await proxy(request("/shared/some-token"));
    expect(response.status).toBe(200);
    expect(updateSessionMock).not.toHaveBeenCalled();
  });

  it("refreshes the session for a non-shared request under the cap", async () => {
    await proxy(request("/dashboard"));
    expect(updateSessionMock).toHaveBeenCalledTimes(1);
  });
});

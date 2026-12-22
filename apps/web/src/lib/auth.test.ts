import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SESSION_CHECK_TIMEOUT_MS,
  SESSION_CHECK_UNAVAILABLE_MESSAGE,
} from "./auth-errors";

const getClaimsMock = vi.fn();
const createClientMock = vi.fn(async (_options?: unknown) => ({
  auth: {
    getClaims: getClaimsMock,
  },
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: (options?: unknown) => createClientMock(options),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    const err = new Error("NEXT_REDIRECT") as Error & { url: string };
    err.url = url;
    throw err;
  }),
}));

import { getCurrentUserResult, requireUser } from "./auth";

async function captureRedirect(promise: Promise<unknown>): Promise<Error & { url: string }> {
  try {
    await promise;
  } catch (err) {
    return err as Error & { url: string };
  }
  throw new Error("Expected redirect");
}

describe("auth session verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getClaimsMock.mockResolvedValue({ data: null, error: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("redirects with a clear error message when session verification hits a 504/outage", async () => {
    getClaimsMock.mockResolvedValueOnce({
      data: null,
      error: { name: "AuthRetryableFetchError", status: 504, message: "Gateway Timeout" },
    });

    const redirected = await captureRedirect(requireUser("/walkthroughs/walk-1"));
    const url = new URL(redirected.url, "https://walkthru.example");

    expect(createClientMock).toHaveBeenCalledWith({ timeoutMs: SESSION_CHECK_TIMEOUT_MS });
    expect(url.pathname).toBe("/auth");
    expect(url.searchParams.get("next")).toBe("/walkthroughs/walk-1");
    expect(url.searchParams.get("error")).toBe(SESSION_CHECK_UNAVAILABLE_MESSAGE);
  });

  it("times out a stalled session check and explains why on /auth", async () => {
    vi.useFakeTimers();
    getClaimsMock.mockReturnValueOnce(new Promise(() => {}));

    const promise = captureRedirect(requireUser("/walkthroughs/walk-2"));
    await vi.advanceTimersByTimeAsync(SESSION_CHECK_TIMEOUT_MS);
    const redirected = await promise;
    const url = new URL(redirected.url, "https://walkthru.example");

    expect(url.pathname).toBe("/auth");
    expect(url.searchParams.get("next")).toBe("/walkthroughs/walk-2");
    expect(url.searchParams.get("error")).toBe(SESSION_CHECK_UNAVAILABLE_MESSAGE);
  });

  it.each([
    ["a request Cloudflare cancelled", new Error("The Workers runtime canceled this request because it detected that your Workers' code had hung")],
    ["a check owned by another request", new Error("Cannot perform I/O on behalf of a different request.")],
    ["a session another tab just refreshed", { name: "AuthRefreshDiscardedError", status: 409, message: "discarded" }],
  ])("does not call someone signed out after %s", async (_name, error) => {
    getClaimsMock.mockRejectedValueOnce(error);
    expect(await getCurrentUserResult()).toEqual({ user: null, transientError: true });
  });

  it.each([
    ["no session", { name: "AuthSessionMissingError", status: 400, message: "Auth session missing!" }],
    ["a bad token", { name: "AuthInvalidJwtError", status: 400, message: "JWT has expired" }],
    ["a session that was ended", { name: "AuthApiError", status: 403, code: "session_not_found", message: "Session not found" }],
    ["a cookie that can't be read", new Error('Invalid Base64-URL character "*" at position 3')],
  ])("calls someone signed out with %s", async (_name, error) => {
    getClaimsMock.mockResolvedValueOnce({ data: null, error });
    expect(await getCurrentUserResult()).toEqual({ user: null, transientError: false });
  });

  it("does not show an outage message when a visitor is simply signed out", async () => {
    getClaimsMock.mockResolvedValueOnce({ data: null, error: null });

    const result = await getCurrentUserResult();
    expect(result).toEqual({ user: null, transientError: false });

    const redirected = await captureRedirect(requireUser("/walkthroughs/walk-3"));
    const url = new URL(redirected.url, "https://walkthru.example");
    expect(url.pathname).toBe("/auth");
    expect(url.searchParams.get("next")).toBe("/walkthroughs/walk-3");
    expect(url.searchParams.get("error")).toBeNull();
  });
});

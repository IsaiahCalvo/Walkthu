import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AuthTimeoutError,
  createTimeoutFetch,
  isAuthTimeoutError,
  isAuthTransientServiceError,
  SIGN_IN_INVALID_CREDENTIALS_MESSAGE,
  SIGN_IN_TIMEOUT_MESSAGE,
  SIGN_IN_UNAVAILABLE_MESSAGE,
  signInErrorMessage,
  withAuthTimeout,
} from "./auth-errors";

afterEach(() => {
  vi.useRealTimers();
});

describe("auth-errors classification", () => {
  it("maps real invalid credential errors to the credential message", () => {
    expect(
      signInErrorMessage({
        name: "AuthApiError",
        status: 400,
        code: "invalid_credentials",
        message: "Invalid login credentials",
      }),
    ).toBe(SIGN_IN_INVALID_CREDENTIALS_MESSAGE);

    expect(
      signInErrorMessage({
        message: "Invalid login for person@example.com in project abc",
      }),
    ).toBe(SIGN_IN_INVALID_CREDENTIALS_MESSAGE);
  });

  it("maps timeouts and 504s to the timeout message, never invalid credentials", () => {
    const cases = [
      new AuthTimeoutError(),
      { name: "AbortError", message: "The operation was aborted" },
      { name: "TimeoutError", message: "signal timed out" },
      { name: "AuthRetryableFetchError", status: 504, message: "Gateway Timeout" },
      { name: "AuthApiError", status: 408, message: "Request Timeout" },
      { name: "AuthApiError", status: 524, message: "A timeout occurred" },
    ];

    for (const err of cases) {
      expect(isAuthTimeoutError(err)).toBe(true);
      expect(isAuthTransientServiceError(err)).toBe(true);
      expect(signInErrorMessage(err)).toBe(SIGN_IN_TIMEOUT_MESSAGE);
      expect(signInErrorMessage(err)).not.toBe(SIGN_IN_INVALID_CREDENTIALS_MESSAGE);
    }
  });

  it("maps 5xx, AuthRetryableFetchError, AuthUnknownError, and network TypeErrors to service unavailable", () => {
    const cases = [
      { name: "AuthRetryableFetchError", status: 503, message: "Service Unavailable" },
      { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" },
      { name: "AuthApiError", status: 502, message: "Bad Gateway" },
      { name: "AuthApiError", status: 500, message: "Internal Server Error" },
      { name: "AuthUnknownError", message: "Unexpected token < in JSON" },
      new TypeError("fetch failed"),
    ];

    for (const err of cases) {
      expect(isAuthTransientServiceError(err)).toBe(true);
      expect(signInErrorMessage(err)).toBe(SIGN_IN_UNAVAILABLE_MESSAGE);
      expect(signInErrorMessage(err)).not.toBe(SIGN_IN_INVALID_CREDENTIALS_MESSAGE);
    }
  });
});

describe("withAuthTimeout", () => {
  it("resolves when the promise finishes before the deadline", async () => {
    await expect(withAuthTimeout(Promise.resolve("ok"), 1_000)).resolves.toBe("ok");
  });

  it("rejects with AuthTimeoutError when the promise stalls past the deadline", async () => {
    vi.useFakeTimers();
    const pending = new Promise<string>(() => {});
    const race = withAuthTimeout(pending, 500);
    const assertion = expect(race).rejects.toBeInstanceOf(AuthTimeoutError);
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
  });
});

describe("createTimeoutFetch", () => {
  it("aborts a stalled upstream request and throws AuthTimeoutError", async () => {
    vi.useFakeTimers();
    let observedSignal: AbortSignal | undefined;
    const baseFetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      observedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason ?? new Error("aborted"));
        });
      });
    });

    const timeoutFetch = createTimeoutFetch(250, baseFetch as unknown as typeof fetch);
    const req = timeoutFetch("https://auth.example/token", { method: "POST" });
    const assertion = expect(req).rejects.toBeInstanceOf(AuthTimeoutError);

    await vi.advanceTimersByTimeAsync(250);
    await assertion;
    expect(observedSignal?.aborted).toBe(true);
  });

  it("returns the response when fetch completes before the deadline", async () => {
    const response = new Response(JSON.stringify({ ok: true }), { status: 200 });
    const baseFetch = vi.fn(async () => response);
    const timeoutFetch = createTimeoutFetch(1_000, baseFetch as unknown as typeof fetch);

    await expect(timeoutFetch("https://auth.example/token")).resolves.toBe(response);
  });
});

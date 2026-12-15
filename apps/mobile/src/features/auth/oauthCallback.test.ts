import { describe, expect, it } from "vitest";
import { MOBILE_AUTH_CALLBACK, parseAuthCallback } from "./oauthCallback";

describe("parseAuthCallback", () => {
  it("reads the one-time code", () => {
    expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}?code=abc123`)).toEqual({ kind: "code", code: "abc123" });
    expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}#code=abc123`)).toEqual({ kind: "code", code: "abc123" });
  });

  it("reads an error from the sign-in server", () => {
    expect(
      parseAuthCallback(`${MOBILE_AUTH_CALLBACK}?error=access_denied&error_description=User+cancelled`),
    ).toEqual({ kind: "error", message: "User cancelled" });
  });

  it("ignores other links", () => {
    expect(parseAuthCallback("walkthrough://walkthroughs/1")).toBeNull();
    expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}`)).toBeNull();
    expect(parseAuthCallback(null)).toBeNull();
  });

  it("reads Expo Go's return link", () => {
    const go = "exp://192.168.1.5:8081/--/auth-callback";
    expect(parseAuthCallback(`${go}?code=xyz`, go)).toEqual({ kind: "code", code: "xyz" });
    expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}?code=xyz`, go)).toBeNull();
  });
});

it("accepts the provider's trailing slash and ignores a different path with a similar prefix", () => {
  expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}/?code=ok`)).toEqual({ kind: "code", code: "ok" });
  expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}-other?x=1&code=wrong`)).toBeNull();
});

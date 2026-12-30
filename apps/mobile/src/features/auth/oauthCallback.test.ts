import { describe, expect, it } from "vitest";
import { kalvoeSignInStart, MOBILE_AUTH_CALLBACK, parseAuthCallback } from "./oauthCallback";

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

it("starts Google and Microsoft on accounts.kalvoe.com, so the phone's question names Kal Voe (KAL-1059)", () => {
  const rest = "/auth/v1/authorize?provider=google&redirect_to=walkthrough%3A%2F%2Fauth-callback&code_challenge=a";
  expect(kalvoeSignInStart(`https://cvamwtpsuvxvjdnotbeg.supabase.co${rest}`)).toBe(`https://accounts.kalvoe.com${rest}`);
  for (const other of [`http://127.0.0.1:54321${rest}`, `https://other.supabase.co${rest}`, "https://sso.example/start"]) {
    expect(kalvoeSignInStart(other)).toBe(other);
  }
});

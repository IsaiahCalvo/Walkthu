import { describe, expect, it } from "vitest";
import { askForSignedAnswer, kalvoeSignInStart, MOBILE_AUTH_CALLBACK, parseAuthCallback } from "./oauthCallback";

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

  it("leaves the passkey page's answer locked, and tells it from a code or a signed answer (KAL-1086)", () => {
    for (const rest of ["code=locked&state=s", "error=access_denied&state=s"]) {
      const address = `${MOBILE_AUTH_CALLBACK}?${rest}`;
      expect(parseAuthCallback(address)).toEqual({ kind: "passkey", address });
    }
    expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}?id_token=t&state=s`)).toEqual({ kind: "signed", token: "t", state: "s" });
    expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}?error=access_denied&error_description=You+cancelled+it.&state=s`))
      .toEqual({ kind: "error", message: "You cancelled it." });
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

it("asks accounts.kalvoe.com for the signed answer and reads it (KAL-1075)", () => {
  const rest = "/auth/v1/authorize?provider=google&redirect_to=walkthrough%3A%2F%2Fauth-callback";
  expect(askForSignedAnswer(`https://cvamwtpsuvxvjdnotbeg.supabase.co${rest}`, "s1", "h1"))
    .toBe(`https://accounts.kalvoe.com${rest}&app_state=s1&app_nonce=h1`);
  const local = `http://127.0.0.1:54321${rest}`;
  expect(askForSignedAnswer(local, "s1", "h1")).toBe(local);
  expect(parseAuthCallback(`${MOBILE_AUTH_CALLBACK}?id_token=a.b.c&state=s1`))
    .toEqual({ kind: "signed", token: "a.b.c", state: "s1" });
});

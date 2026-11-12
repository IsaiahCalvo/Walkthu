import { describe, expect, it } from "vitest";
import {
  authCallbackUrl,
  enabledOAuthProviders,
  isOAuthProvider,
  requestOrigin,
  safeNextPath,
} from "./auth-redirect";

function headerList(values: Record<string, string>) {
  return { get: (name: string) => values[name.toLowerCase()] ?? null };
}

describe("auth redirect helpers", () => {
  it("shows only providers listed in AUTH_OAUTH_PROVIDERS, in a fixed order", () => {
    expect(enabledOAuthProviders({})).toEqual([]);
    expect(
      enabledOAuthProviders({ AUTH_OAUTH_PROVIDERS: " Azure, google ,github" }),
    ).toEqual(["google", "azure"]);
    expect(
      enabledOAuthProviders({ AUTH_OAUTH_PROVIDERS: "custom:kalvoe" }),
    ).toEqual(["custom:kalvoe"]);
  });

  it("accepts only known providers", () => {
    expect(isOAuthProvider("google")).toBe(true);
    expect(isOAuthProvider("custom:kalvoe")).toBe(true);
    expect(isOAuthProvider("custom:other")).toBe(false);
    expect(isOAuthProvider(null)).toBe(false);
  });

  it("keeps people on the deployment they started from", () => {
    expect(
      requestOrigin(
        headerList({
          "x-forwarded-host": "walkthu-nightly.vercel.app",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toBe("https://walkthu-nightly.vercel.app");
    expect(requestOrigin(headerList({ host: "localhost:3000" }))).toBe(
      "http://localhost:3000",
    );
    expect(requestOrigin(headerList({ host: "app.example.com" }))).toBe(
      "https://app.example.com",
    );
  });

  it("only allows same-site paths after sign-in", () => {
    expect(safeNextPath("/auth/update-password")).toBe("/auth/update-password");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
  });

  it("builds the callback URL with an optional next path", () => {
    expect(authCallbackUrl("https://a.example")).toBe(
      "https://a.example/auth/callback",
    );
    expect(authCallbackUrl("https://a.example", "/auth/update-password")).toBe(
      "https://a.example/auth/callback?next=%2Fauth%2Fupdate-password",
    );
  });
});

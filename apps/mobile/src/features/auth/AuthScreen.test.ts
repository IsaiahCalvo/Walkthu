import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { expect, it } from "vitest";

it("requests email and full name in the native Apple sign-in call", () => {
  const source = readFileSync(new URL("./AuthScreen.tsx", import.meta.url), "utf8");
  const scopes = source.match(/AppleAuthentication\.signInAsync\(\{\s*requestedScopes:\s*\[([^\]]*)\]/)?.[1];
  expect(scopes).toContain("AppleAuthentication.AppleAuthenticationScope.EMAIL");
  expect(scopes).toContain("AppleAuthentication.AppleAuthenticationScope.FULL_NAME");
});

it("opens Google and Microsoft in the sign-in sheet, always with the account chooser (KAL-947)", () => {
  const source = readFileSync(new URL("./AuthScreen.tsx", import.meta.url), "utf8");
  // Expo Go returns to exp://.../--/auth-callback, an installed build to
  // walkthrough://auth-callback; both are on Supabase's list of return addresses.
  expect(source).toMatch(/const AUTH_CALLBACK = ExpoLinking\.createURL\("auth-callback"\)/);
  const call = source.match(/supabase\.auth\.signInWithOAuth\(\{([\s\S]*?)\n\s*\}\);/)?.[1] ?? "";
  expect(call).toContain("redirectTo: AUTH_CALLBACK");
  expect(call).toContain("skipBrowserRedirect: true");
  expect(call).toContain('queryParams: { prompt: "select_account" }');
  expect(source).toMatch(/let start = kalvoeSignInStart\(data\.url\);/);
  expect(source).toMatch(/WebBrowser\.openAuthSessionAsync\(start, AUTH_CALLBACK\)/);
});

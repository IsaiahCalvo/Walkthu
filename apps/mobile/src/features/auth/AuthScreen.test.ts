import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { expect, it } from "vitest";

it("requests email and full name in the native Apple sign-in call", () => {
  const source = readFileSync(new URL("./AuthScreen.tsx", import.meta.url), "utf8");
  const scopes = source.match(/AppleAuthentication\.signInAsync\(\{\s*requestedScopes:\s*\[([^\]]*)\]/)?.[1];
  expect(scopes).toContain("AppleAuthentication.AppleAuthenticationScope.EMAIL");
  expect(scopes).toContain("AppleAuthentication.AppleAuthenticationScope.FULL_NAME");
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import * as accounts from "@/vendor/survey-home/kalvoeAccounts";
import { accountsHref, signsInOnAccountsPage } from "./accounts-sign-in";

afterEach(() => vi.restoreAllMocks());

const asked = (href: string): Record<string, string | undefined> => {
  const url = new URL(href);
  return { path: url.origin + url.pathname, ...Object.fromEntries(url.searchParams) };
};

describe("Walkthru's Sign in on accounts.kalvoe.com (KAL-1057)", () => {
  it("asks for the right page and comes back to the page it was asked from", () => {
    const url = vi.spyOn(accounts, "accountsUrl");
    accountsHref("create", "/invites/abc");
    expect(url).toHaveBeenLastCalledWith("create", { returnTo: `${window.location.origin}/invites/abc` });
    accountsHref("forgot", "/");
    expect(url).toHaveBeenLastCalledWith("forgot", { returnTo: `${window.location.origin}/` });
    accountsHref(null, "/walkthroughs/1?page=2", { reason: "expired" });
    expect(url).toHaveBeenLastCalledWith("signIn", { reason: "expired", returnTo: `${window.location.origin}/walkthroughs/1?page=2` });
  });

  it("never comes back to the sign-in page or to another site", () => {
    const url = vi.spyOn(accounts, "accountsUrl");
    for (const next of ["/auth?next=/auth", "//evil.test/x", "https://evil.test/"]) {
      accountsHref(null, next);
      expect(url).toHaveBeenLastCalledWith("signIn", { returnTo: `${window.location.origin}/` });
    }
  });

  it("carries only a reason the page knows", () => {
    expect(asked(accountsHref(null, "/", { reason: "expired" })).reason).toBe("expired");
    expect(asked(accountsHref(null, "/", { reason: "Call us" as never })).reason).toBeUndefined();
  });

  it("keeps Walkthru's own form off kalvoe.com and for Teams", () => {
    expect(signsInOnAccountsPage("/")).toBe(false);
    vi.spyOn(accounts, "usesAccountsPage").mockReturnValue(true);
    expect(signsInOnAccountsPage("/")).toBe(true);
    expect(signsInOnAccountsPage("/teams?signin=done")).toBe(false);
  });
});

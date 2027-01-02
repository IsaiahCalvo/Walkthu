import { describe, expect, it } from "vitest";
import { linkedProviders, webSettings, settingsLink } from "./settingsLinks";

describe("web settings from the phone", () => {
  it.each(webSettings)("opens the right section for $label, with no account identifiers", ({ tab }) => {
    for (const channel of ["stable", "nightly"] as const) {
      const link = new URL(settingsLink("https://example.org/test?user=one#previous", channel, tab));
      expect(link.origin).toBe(channel === "nightly" ? "https://walkthru-nightly.kalvoe.com" : "https://example.org");
      expect(link.pathname).toBe("/");
      expect(link.search).toBe(`?section=settings&tab=${tab}`);
      expect(link.hash).toBe("");
    }
  });
});

describe("Settings sections follow SUITE-RULES", () => {
  it("lists Walkthru's sections in the suite order", () => {
    expect(webSettings.map(({ label }) => label)).toEqual(["General", "Sign-in and security", "Nodes", "Capture & Audio", "Connected services", "Sync", "Subscription"]);
  });

  it("reads which ways in an account has from its identities and providers", () => {
    expect([...linkedProviders({ identities: [{ provider: "email" }, { provider: "azure" }] })].sort()).toEqual(["azure", "email"]);
    expect([...linkedProviders({ app_metadata: { provider: "google", providers: ["google", "email"] } })].sort()).toEqual(["email", "google"]);
    expect(linkedProviders({}).size).toBe(0);
  });
});

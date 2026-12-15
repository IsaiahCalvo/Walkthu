import { describe, expect, it } from "vitest";
import { webSettings, settingsLink } from "./settingsLinks";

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

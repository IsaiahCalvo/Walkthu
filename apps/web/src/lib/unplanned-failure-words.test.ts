import { afterEach, describe, expect, it, vi } from "vitest";
import { unplannedFailureWords } from "./unplanned-failure-words";

afterEach(() => vi.unstubAllGlobals());

describe("unplannedFailureWords", () => {
  it("says the internet is off when it is", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(unplannedFailureWords("Could not export this PDF", new TypeError("Failed to fetch")))
      .toBe("Could not export this PDF. You’re offline. Connect and try again.");
    expect(unplannedFailureWords("Could not export this PDF", new TypeError("Failed to fetch dynamically imported module: https://x.test/a.js")))
      .toBe("Could not export this PDF. You’re offline. Connect and try again.");
  });

  it("never shows an inner error's words", () => {
    expect(unplannedFailureWords("Could not export this PDF", new Error("Canvas export failed")))
      .toBe("Could not export this PDF. Try again.");
    expect(unplannedFailureWords("Could not export this PDF", undefined)).toBe("Could not export this PDF. Try again.");
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHONE_WIDTH_QUERY, isPhoneWidth } from "./use-phone-width";

describe("isPhoneWidth", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for screens under the sm breakpoint", () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal("matchMedia", matchMedia);
    expect(isPhoneWidth()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith(PHONE_WIDTH_QUERY);
    expect(PHONE_WIDTH_QUERY).toBe("(max-width: 639px)");
  });

  it("is false on wider screens and where matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(isPhoneWidth()).toBe(false);
    vi.stubGlobal("matchMedia", undefined);
    expect(isPhoneWidth()).toBe(false);
  });
});

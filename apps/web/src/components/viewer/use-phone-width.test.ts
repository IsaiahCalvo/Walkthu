// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { PHONE_WIDTH_QUERY, isPhoneWidth } from "./use-phone-width";

describe("isPhoneWidth", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks the suite's one phone rule (the screen's short side under 600)", () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal("matchMedia", matchMedia);
    expect(isPhoneWidth()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith(PHONE_WIDTH_QUERY);
    expect(PHONE_WIDTH_QUERY).toBe(PHONE_LAYOUT_MEDIA);
  });

  it("is false on wider screens", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(isPhoneWidth()).toBe(false);
  });
});

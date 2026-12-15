// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { propertiesPanelFits } from "./properties-panel-store";

function phoneScreen(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === PHONE_LAYOUT_MEDIA ? phone : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

describe("propertiesPanelFits (#650)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is off on a phone screen, where the panel opens as a sheet on request", () => {
    phoneScreen(true);
    expect(propertiesPanelFits()).toBe(false);
  });

  it("is on for any other screen, a narrow desktop window included", () => {
    phoneScreen(false);
    expect(propertiesPanelFits()).toBe(true);
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { propertiesPanelFits } from "./properties-panel-store";

function screenWidth(px: number) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === "(max-width: 767px)" ? px <= 767 : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

describe("propertiesPanelFits (#650)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is off on a phone, where the panel never shows", () => {
    screenWidth(390);
    expect(propertiesPanelFits()).toBe(false);
  });

  it("is on from 768px up, where the panel shows", () => {
    screenWidth(768);
    expect(propertiesPanelFits()).toBe(true);
    screenWidth(1280);
    expect(propertiesPanelFits()).toBe(true);
  });
});

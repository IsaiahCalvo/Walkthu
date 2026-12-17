// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { backLayerCount, resetBackLayersForTests, usePhoneBackLayer } from "./back-layer";

function setPhone(phone: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as typeof window.matchMedia;
}

function Menu() {
  usePhoneBackLayer(true, () => {});
  return null;
}

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
});

describe("a flyout's Back layer is the phone's only (Survey's useBackLayer)", () => {
  it("writes no history for an open menu on a desktop", () => {
    setPhone(false);
    const push = vi.spyOn(window.history, "pushState");
    render(<Menu />);
    expect(backLayerCount()).toBe(0);
    expect(push).not.toHaveBeenCalled();
    push.mockRestore();
  });

  it("gives an open menu a Back layer on a phone", () => {
    setPhone(true);
    render(<Menu />);
    expect(backLayerCount()).toBe(1);
  });
});

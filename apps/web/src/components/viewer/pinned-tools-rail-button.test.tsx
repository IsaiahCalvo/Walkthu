// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PinnedToolsRailButton } from "./pinned-tools-rail-button";
import { createWalkthruPinnedToolsStore } from "./pinned-tools";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("PinnedToolsRailButton", () => {
  it("shows a pin in the rail only while the pinned tools are hidden", () => {
    const store = createWalkthruPinnedToolsStore();
    render(<PinnedToolsRailButton store={store} />);
    expect(screen.queryByRole("button", { name: "Show pinned tools" })).toBeNull();
    act(() => store.setVisible(false));
    fireEvent.click(screen.getByRole("button", { name: "Show pinned tools" }));
    expect(store.getState().visible).toBe(true);
    expect(screen.queryByRole("button", { name: "Show pinned tools" })).toBeNull();
  });

  it("never shows on a phone, where the hidden bar folds to its own button", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-device-width: 599px"),
      addEventListener() {},
      removeEventListener() {},
    }));
    const store = createWalkthruPinnedToolsStore();
    store.setVisible(false);
    render(<PinnedToolsRailButton store={store} />);
    expect(screen.queryByRole("button", { name: "Show pinned tools" })).toBeNull();
  });
});

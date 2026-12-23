// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PinnedToolsToggle } from "./pinned-tools-toggle";
import { createWalkthruPinnedToolsStore } from "./pinned-tools";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("PinnedToolsToggle", () => {
  it("shows and hides the pinned tools bar with Survey's pin and words", () => {
    const store = createWalkthruPinnedToolsStore();
    store.setVisible(true);
    render(<PinnedToolsToggle store={store} />);
    const button = screen.getByRole("button", { name: "Pinned tools" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.closest("[data-tip]")?.getAttribute("data-tip")).toBe("Hide pinned tools");
    fireEvent.click(button);
    expect(store.getState().visible).toBe(false);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.closest("[data-tip]")?.getAttribute("data-tip")).toBe("Show pinned tools");
  });
});

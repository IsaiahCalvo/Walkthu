// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { createFavoriteToolsStore } from "./favorite-tools-store";
import { DEFAULT_STROKE_STYLE_STATE } from "./stroke-layer/stroke-style-store";

function stubPhone(matches: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const penFavorite = {
  id: "default-pen",
  tool: "pen" as const,
  label: "Pen",
  strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen,
};

function renderDock(visible: boolean) {
  const store = createFavoriteToolsStore({ visible, placement: "right", favorites: [penFavorite] });
  render(
    <FavoriteToolsDock
      activeTool="select"
      onToolChange={() => undefined}
      selectedNodeTypeId={null}
      onNodeTypeChange={() => undefined}
      store={store}
    />,
  );
  return store;
}

describe("FavoriteToolsDock on a phone (#530)", () => {
  it("always shows the bar at the foot, even when hidden on a desktop", () => {
    stubPhone(true);
    renderDock(false);
    const dock = screen.getByTestId("favorite-tools-dock");
    expect(dock.dataset.placement).toBe("bottom");
  });

  it("names its one setting instead of a row of bare icons", () => {
    stubPhone(true);
    renderDock(true);
    fireEvent.click(screen.getByRole("button", { name: "Open tool set settings" }));
    const edit = screen.getByRole("menuitem", { name: "Edit pinned tools" });
    expect(edit.textContent).toContain("Edit pinned tools");
    expect(screen.queryByRole("menuitemradio", { name: "Dock left" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Hide pinned tools" })).toBeNull();
  });

  it("keeps docking and hiding on a desktop", () => {
    stubPhone(false);
    renderDock(true);
    fireEvent.click(screen.getByRole("button", { name: "Open tool set settings" }));
    expect(screen.getByRole("menuitemradio", { name: "Dock left" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Hide pinned tools" })).toBeTruthy();
  });
});

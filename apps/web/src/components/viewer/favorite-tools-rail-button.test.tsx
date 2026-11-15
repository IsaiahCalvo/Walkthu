// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FavoriteToolsRailButton } from "./favorite-tools-rail-button";
import { createFavoriteToolsStore } from "./favorite-tools-store";

afterEach(cleanup);

describe("FavoriteToolsRailButton", () => {
  it("shows a pin in the rail only while the pinned tools are hidden", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "right",
      favorites: [{ id: "a", tool: "pen", label: "Pen" }],
    });
    render(<FavoriteToolsRailButton store={store} />);
    expect(screen.queryByRole("button", { name: "Show pinned tools" })).toBeNull();
    act(() => store.setVisible(false));
    fireEvent.click(screen.getByRole("button", { name: "Show pinned tools" }));
    expect(store.getState().visible).toBe(true);
    expect(screen.queryByRole("button", { name: "Show pinned tools" })).toBeNull();
  });
});

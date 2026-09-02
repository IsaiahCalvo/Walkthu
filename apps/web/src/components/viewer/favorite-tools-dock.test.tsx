// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { createFavoriteToolsStore } from "./favorite-tools-store";
import { DEFAULT_STROKE_STYLE_STATE } from "./stroke-layer/stroke-style-store";

afterEach(cleanup);

describe("FavoriteToolsDock", () => {
  it("uses a saved tool and moves between all dock targets", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "left",
      favorites: [
        {
          id: "red-pen",
          tool: "pen",
          label: "Pen",
          strokeStyle: { color: "#ef4444", widthPx: 8, opacity: 0.7 },
        },
      ],
    });
    const onToolChange = vi.fn();
    render(
      <FavoriteToolsDock
        activeTool="select"
        onToolChange={onToolChange}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );

    const dock = screen.getByTestId("favorite-tools-dock");
    expect(dock.dataset.placement).toBe("left");
    expect(screen.getByText("8")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Use pinned Pen" }));
    expect(onToolChange).toHaveBeenCalledWith("pen");

    fireEvent.click(
      screen.getByRole("button", { name: "Pinned tools options" }),
    );
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dock bottom" }));
    expect(dock.dataset.placement).toBe("bottom");

    fireEvent.click(
      screen.getByRole("button", { name: "Pinned tools options" }),
    );
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dock right" }));
    expect(dock.dataset.placement).toBe("right");

    expect(screen.queryByText("Dock floating")).toBeNull();

    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 1,
      clientX: 700,
      clientY: 200,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 1,
      clientX: 350,
      clientY: 700,
    });
    expect(screen.getByText("Pin left")).toBeTruthy();
    expect(screen.getByText("Pin right")).toBeTruthy();
    expect(screen.getByText("Pin to bottom bar")).toBeTruthy();
    expect(screen.queryByText("Float")).toBeNull();
    fireEvent.pointerUp(moveButton, {
      pointerId: 1,
      clientX: 350,
      clientY: 700,
    });
    expect(dock.dataset.placement).toBe("bottom");
  });

  it("shows only the three fixed dock targets", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "right",
      favorites: [],
    });
    render(
      <FavoriteToolsDock
        activeTool="select"
        onToolChange={() => undefined}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Pinned tools options" }),
    );
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(3);
    expect(screen.queryByText("Dock floating")).toBeNull();
  });

  it("edits, removes, hides, and restores an empty dock", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [
        {
          id: "default-pen",
          tool: "pen",
          label: "Pen",
          strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen,
        },
      ],
    });
    const view = render(
      <FavoriteToolsDock
        activeTool="pen"
        onToolChange={() => undefined}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Pinned tools options" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Edit pinned tools" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove pinned Pen" }));
    expect(screen.getByText("Pin a tool")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Pinned tools options" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Hide pinned tools" }),
    );
    expect(screen.queryByTestId("favorite-tools-dock")).toBeNull();

    store.setVisible(true);
    view.rerender(
      <FavoriteToolsDock
        activeTool="pen"
        onToolChange={() => undefined}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );
    expect(screen.getByTestId("favorite-tools-dock")).toBeTruthy();
  });
});

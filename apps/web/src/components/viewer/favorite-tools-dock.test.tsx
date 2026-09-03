// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { createFavoriteToolsStore } from "./favorite-tools-store";
import {
  DEFAULT_STROKE_STYLE_STATE,
  getStrokeStyleStore,
} from "./stroke-layer/stroke-style-store";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const penFavorite = {
  id: "default-pen",
  tool: "pen" as const,
  label: "Pen",
  strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen,
};

describe("FavoriteToolsDock", () => {
  it("follows the pointer until it enters an edge snap zone", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "right",
      favorites: [penFavorite],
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

    const dock = screen.getByTestId("favorite-tools-dock");
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 10,
      clientX: 900,
      clientY: 500,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 10,
      clientX: 500,
      clientY: 350,
    });

    const preview = screen.getByTestId("favorite-tools-drag-preview");
    expect(preview.dataset.placement).toBe("free");
    expect(preview.style.left).toBe("0px");
    expect(preview.style.top).toBe("0px");
    expect(preview.style.transform).toBe(
      "translate3d(480px, 78px, 0) scale(1.05)",
    );
    expect(preview.dataset.sourcePlacement).toBe("right");
    expect(preview.dataset.pickupScale).toBe("1.05");
    expect(dock.dataset.dragging).toBe("true");
    expect(dock.className).toContain("opacity-0");
    expect(
      screen.getByTestId("favorite-tools-drop-zone-left").dataset.active,
    ).toBe("false");
    expect(
      screen.getByTestId("favorite-tools-drop-zone-right").dataset.active,
    ).toBe("false");
    expect(
      screen.getByTestId("favorite-tools-drop-zone-bottom").dataset.active,
    ).toBe("false");

    fireEvent.pointerUp(moveButton, {
      pointerId: 10,
      clientX: 500,
      clientY: 350,
    });
    expect(dock.dataset.placement).toBe("right");
    expect(screen.queryByTestId("favorite-tools-drag-preview")).toBeNull();
  });

  it("uses a saved tool and moves between all dock targets", () => {
    vi.useFakeTimers();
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
      screen.getByRole("button", { name: "Add or manage pinned tools" }),
    );
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dock bottom" }));
    expect(dock.dataset.placement).toBe("bottom");
    expect(
      document.querySelector('[data-favorite-dock-shell="bottom"]')?.className,
    ).not.toContain("px-2");
    expect(dock.className).toContain("px-2");

    fireEvent.click(
      screen.getByRole("button", { name: "Add or manage pinned tools" }),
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
    expect(screen.queryByText("Pin left")).toBeNull();
    expect(screen.queryByText("Pin right")).toBeNull();
    expect(screen.queryByText("Pin to bottom bar")).toBeNull();
    expect(
      screen.getByTestId("favorite-tools-drop-zone-bottom").dataset.active,
    ).toBe("true");
    expect(
      screen.getByTestId("favorite-tools-drag-preview").dataset.placement,
    ).toBe("bottom");
    expect(dock.style.transform).toBe("");
    expect(screen.queryByText("Float")).toBeNull();
    fireEvent.pointerUp(moveButton, {
      pointerId: 1,
      clientX: 350,
      clientY: 700,
    });
    expect(dock.dataset.placement).toBe("bottom");
    expect(dock.dataset.settling).toBe("true");
    expect(dock.className).toContain("opacity-100");
    expect(screen.getByTestId("favorite-tools-drag-preview").dataset.settling).toBe(
      "true",
    );
    expect(screen.queryByTestId("favorite-tools-drop-zones")).toBeNull();
    act(() => vi.advanceTimersByTime(150));
    expect(screen.queryByTestId("favorite-tools-drag-preview")).toBeNull();

    fireEvent.pointerDown(moveButton, {
      pointerId: 2,
      clientX: 500,
      clientY: 740,
    });
    const bottomPickup = screen.getByTestId("favorite-tools-drag-preview");
    expect(bottomPickup.dataset.placement).toBe("free");
    expect(bottomPickup.dataset.sourcePlacement).toBe("bottom");
    expect(bottomPickup.dataset.pickupScale).toBe("0.95");
    expect(bottomPickup.className).toContain("h-[45px]");
    fireEvent.pointerMove(moveButton, {
      pointerId: 2,
      clientX: 100,
      clientY: 200,
    });
    expect(
      screen.getByTestId("favorite-tools-drag-preview").dataset.placement,
    ).toBe("left");
    fireEvent.pointerUp(moveButton, {
      pointerId: 2,
      clientX: 100,
      clientY: 200,
    });
    expect(dock.dataset.placement).toBe("left");
    act(() => vi.advanceTimersByTime(150));

    fireEvent.pointerDown(moveButton, {
      pointerId: 3,
      clientX: 20,
      clientY: 200,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 3,
      clientX: 930,
      clientY: 200,
    });
    expect(
      screen.getByTestId("favorite-tools-drag-preview").dataset.placement,
    ).toBe("right");
    fireEvent.pointerUp(moveButton, {
      pointerId: 3,
      clientX: 930,
      clientY: 200,
    });
    expect(dock.dataset.placement).toBe("right");
    act(() => vi.advanceTimersByTime(150));
  });

  it("keeps the active color and size badge in the drag preview", () => {
    act(() => {
      getStrokeStyleStore().setPenStyle(DEFAULT_STROKE_STYLE_STATE.pen);
    });
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "left",
      favorites: [penFavorite],
    });
    render(
      <FavoriteToolsDock
        activeTool="pen"
        onToolChange={() => undefined}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );

    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 4,
      clientX: 20,
      clientY: 200,
    });

    const preview = screen.getByTestId("favorite-tools-drag-preview");
    const previewTool = preview.querySelector(
      '[data-preview-favorite="default-pen"]',
    );
    expect(previewTool?.getAttribute("data-active")).toBe("true");
    expect(previewTool?.getAttribute("aria-pressed")).toBe("true");
    expect(previewTool?.className).toContain(
      "aria-pressed:text-[var(--accent)]",
    );
    expect(preview.textContent).toContain(
      String(DEFAULT_STROKE_STYLE_STATE.pen.widthPx),
    );
    const dockColor = screen
      .getByRole("button", { name: "Use pinned Pen" })
      .querySelector<HTMLElement>('span[aria-hidden="true"]')?.style
      .backgroundColor;
    const previewColor = preview.querySelector<HTMLElement>(
      'span[aria-hidden="true"]',
    )?.style.backgroundColor;
    expect(previewColor).toBe(dockColor);
  });

  it("shows only the three fixed dock targets", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "right",
      favorites: [penFavorite],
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
      screen.getByRole("button", { name: "Add or manage pinned tools" }),
    );
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(3);
    expect(screen.queryByText("Dock floating")).toBeNull();
  });

  it("morphs the add control into a close control for its menu and edit mode", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [penFavorite],
    });
    render(
      <FavoriteToolsDock
        activeTool="pen"
        onToolChange={() => undefined}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Add or manage pinned tools" }),
    );
    expect(
      screen.getByRole("button", { name: "Close pinned tools options" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Close pinned tools options" }),
    );
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Add or manage pinned tools" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Edit pinned tools" }),
    );
    expect(
      screen.getByRole("button", { name: "Remove pinned Pen" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Close pinned tools options" }),
    );
    expect(
      screen.queryByRole("button", { name: "Remove pinned Pen" }),
    ).toBeNull();
  });

  it("poofs away after the last pinned tool is removed", async () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [penFavorite],
    });
    const finished = Promise.resolve();
    const animate = vi.fn(() => ({ finished }));
    Element.prototype.animate =
      animate as unknown as typeof Element.prototype.animate;
    render(
      <FavoriteToolsDock
        activeTool="pen"
        onToolChange={() => undefined}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Add or manage pinned tools" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Edit pinned tools" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove pinned Pen" }));
    expect(animate).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ opacity: 0, transform: "scale(0.72)" }),
      ]),
      expect.objectContaining({ duration: 180, fill: "forwards" }),
    );
    await finished;
    await vi.waitFor(() => {
      expect(screen.queryByTestId("favorite-tools-dock")).toBeNull();
    });
    expect(store.getState()).toMatchObject({
      visible: false,
      placement: "bottom",
      favorites: [],
    });

    store.addFavorite(penFavorite);
    await vi.waitFor(() => {
      expect(screen.getByTestId("favorite-tools-dock").dataset.placement).toBe(
        "bottom",
      );
    });
    expect(animate).toHaveBeenLastCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ opacity: 0, transform: "scale(0.82)" }),
      ]),
      expect.objectContaining({ duration: 190 }),
    );
  });
});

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

const testRect = (left: number, top: number, width: number, height: number) => ({
  x: left,
  y: top,
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
  toJSON: () => ({}),
});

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
    const shell = document.querySelector<HTMLElement>(
      '[data-favorite-dock-shell="right"]',
    );
    dock.getBoundingClientRect = vi.fn(() => testRect(900, 206, 40, 288));
    if (shell?.parentElement) {
      shell.parentElement.getBoundingClientRect = vi.fn(() =>
        testRect(0, 0, 1000, 800),
      );
    }
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    const dropZones = screen.getByTestId("favorite-tools-drop-zones");
    expect(dropZones.dataset.visible).toBe("false");
    expect(dropZones.className).toContain("opacity-0");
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

    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(screen.queryByTestId("favorite-tools-drag-preview")).toBeNull();
    expect(dock.style.transform).toBe(
      "translate3d(-400px, -150px, 0) scale(1.1)",
    );
    expect(dock.dataset.dragging).toBe("true");
    expect(dropZones.dataset.visible).toBe("true");
    expect(dropZones.className).toContain("opacity-100");
    expect(dock.className).not.toContain("opacity-0");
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
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(dock.dataset.settling).toBe("true");
    expect(dock.style.transform).toContain("scale(1, 1)");
  });

  it("pulls toward a snap slot without replacing or hiding the dock", () => {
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

    const dock = screen.getByTestId("favorite-tools-dock");
    const shell = document.querySelector<HTMLElement>(
      '[data-favorite-dock-shell="bottom"]',
    );
    const rect = (left: number, top: number, width: number, height: number) => ({
      x: left,
      y: top,
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({}),
    });
    dock.getBoundingClientRect = vi.fn(() => rect(400, 752, 126, 48));
    if (shell?.parentElement) {
      shell.parentElement.getBoundingClientRect = vi.fn(() =>
        rect(0, 0, 1000, 800),
      );
    }
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 11,
      clientX: 420,
      clientY: 770,
    });
    expect(dock.className).toContain(
      "bg-[color-mix(in_srgb,var(--bg-elev-1)_97%,transparent)]",
    );
    fireEvent.pointerMove(moveButton, {
      pointerId: 11,
      clientX: 100,
      clientY: 300,
    });

    const transform = dock.style.transform.match(
      /translate3d\(([-\d.]+)px, ([-\d.]+)px/,
    );
    expect(transform).not.toBeNull();
    expect(Number(transform?.[1])).toBeLessThan(-320);
    expect(Number(transform?.[2])).toBeGreaterThan(-470);
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(dock.className).not.toContain("opacity-0");
    expect(screen.queryByTestId("favorite-tools-drag-preview")).toBeNull();
    expect(
      screen.getByTestId("favorite-tools-drop-zone-left").dataset.active,
    ).toBe("true");
    expect(dock.dataset.previewPlacement).toBe("left");
    expect(dock.className).toContain("h-72");
    expect(moveButton.className).toContain("order-5");
  });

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
    dock.getBoundingClientRect = vi.fn(() =>
      dock.dataset.placement === "bottom"
        ? testRect(400, 752, 126, 48)
        : dock.dataset.placement === "left"
          ? testRect(8, 206, 40, 288)
          : testRect(900, 206, 40, 288),
    );
    const shell = document.querySelector<HTMLElement>(
      "[data-favorite-dock-shell]",
    );
    if (shell?.parentElement) {
      shell.parentElement.getBoundingClientRect = vi.fn(() =>
        testRect(0, 0, 1000, 800),
      );
    }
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
    expect(dock.dataset.previewPlacement).toBe("bottom");
    expect(dock.className).toContain("h-12");
    expect(moveButton.className).toContain("order-1");
    const bottomTransform = dock.style.transform.match(
      /translate3d\(([-\d.]+)px, ([-\d.]+)px/,
    );
    expect(bottomTransform).not.toBeNull();
    expect(Number(bottomTransform?.[1])).toBeLessThan(-350);
    expect(Number(bottomTransform?.[2])).toBeGreaterThan(500);
    expect(Number(bottomTransform?.[2])).toBeLessThan(540);
    expect(screen.queryByText("Float")).toBeNull();
    fireEvent.pointerUp(moveButton, {
      pointerId: 1,
      clientX: 350,
      clientY: 700,
    });
    expect(dock.dataset.placement).toBe("bottom");
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(dock.dataset.settling).toBe("true");
    expect(
      screen.getByTestId("favorite-tools-drop-zones").dataset.visible,
    ).toBe("false");
    expect(
      screen.getByTestId("favorite-tools-drop-zones").className,
    ).toContain("opacity-0");

    fireEvent.pointerDown(moveButton, {
      pointerId: 2,
      clientX: 500,
      clientY: 740,
    });
    expect(dock.style.transform).toBe(
      "translate3d(0px, 0px, 0) scale(0.95)",
    );
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    fireEvent.pointerMove(moveButton, {
      pointerId: 2,
      clientX: 100,
      clientY: 200,
    });
    expect(
      screen.getByTestId("favorite-tools-drop-zone-left").dataset.active,
    ).toBe("true");
    fireEvent.pointerUp(moveButton, {
      pointerId: 2,
      clientX: 100,
      clientY: 200,
    });
    expect(dock.dataset.placement).toBe("left");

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
      screen.getByTestId("favorite-tools-drop-zone-right").dataset.active,
    ).toBe("true");
    fireEvent.pointerUp(moveButton, {
      pointerId: 3,
      clientX: 930,
      clientY: 200,
    });
    expect(dock.dataset.placement).toBe("right");
  });

  it("keeps the same active tool node, color, and size while dragging", () => {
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

    const dock = screen.getByTestId("favorite-tools-dock");
    const tool = screen.getByRole("button", { name: "Use pinned Pen" });
    expect(tool.getAttribute("aria-pressed")).toBe("true");
    expect(tool.className).toContain("aria-pressed:text-[var(--accent)]");
    expect(dock.textContent).toContain(
      String(DEFAULT_STROKE_STYLE_STATE.pen.widthPx),
    );
    const colorBefore = tool
      .querySelector<HTMLElement>('span[aria-hidden="true"]')?.style
      .backgroundColor;
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(screen.getByRole("button", { name: "Use pinned Pen" })).toBe(tool);
    expect(
      tool.querySelector<HTMLElement>('span[aria-hidden="true"]')?.style
        .backgroundColor,
    ).toBe(colorBefore);
    expect(screen.queryByTestId("favorite-tools-drag-preview")).toBeNull();
  });

  it("settles the same DOM node into a new layout with a transform", () => {
    vi.useFakeTimers();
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

    const dock = screen.getByTestId("favorite-tools-dock");
    dock.getBoundingClientRect = vi.fn(() => {
      const bottom = dock.dataset.placement === "bottom";
      const transformed = dock.style.transform !== "none";
      const left = transformed ? 300 : bottom ? 280 : 8;
      const top = transformed ? 390 : bottom ? 700 : 200;
      const width = transformed ? 44 : bottom ? 126 : 40;
      const height = transformed ? 316 : bottom ? 48 : 288;
      return {
        x: left,
        y: top,
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        toJSON: () => ({}),
      };
    });
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 8,
      clientX: 20,
      clientY: 200,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 8,
      clientX: 400,
      clientY: 740,
    });
    fireEvent.pointerUp(moveButton, {
      pointerId: 8,
      clientX: 400,
      clientY: 740,
    });

    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(dock.dataset.placement).toBe("bottom");
    expect(dock.dataset.settling).toBe("true");
    expect(dock.style.transition).toBe("none");
    expect(dock.style.transform).not.toBe("");

    act(() => vi.advanceTimersByTime(20));
    expect(dock.style.transition).toContain("transform 260ms");
    expect(dock.style.transform).toBe(
      "translate3d(0, 0, 0) scale(1, 1)",
    );

    act(() => vi.advanceTimersByTime(340));
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(dock.dataset.dragging).toBe("false");
    expect(dock.dataset.settling).toBe("false");
    expect(dock.style.transform).toBe("");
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

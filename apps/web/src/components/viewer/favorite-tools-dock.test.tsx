// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pagePxToPt } from "./markup-units";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { createFavoriteToolsStore } from "./favorite-tools-store";
import {
  DEFAULT_STROKE_STYLE_STATE,
  getStrokeStyleStore,
} from "./stroke-layer/stroke-style-store";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const penFavorite = {
  id: "default-pen",
  tool: "pen" as const,
  label: "Pen",
  strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen,
};

const testRect = (
  left: number,
  top: number,
  width: number,
  height: number,
) => ({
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
  it("pins the tool in use with its + button, as Survey's dock does", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [],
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
    fireEvent.click(screen.getByRole("button", { name: "Pin the tool in use" }));
    expect(store.getState().favorites.map((favorite) => favorite.tool)).toEqual(["pen"]);
    const pinned = screen.getByRole("button", { name: "The tool in use is pinned" });
    expect((pinned as HTMLButtonElement).disabled).toBe(true);
  });

  it("is as tall as its pins at rest at a side, as Survey's dock is", () => {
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
    expect(dock.className).toContain("h-auto");
    expect(dock.className).not.toContain("h-72");
  });

  it("switches side targets as soon as the dock center crosses halfway", () => {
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
      clientX: 457,
      clientY: 350,
    });

    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(screen.queryByTestId("favorite-tools-drag-preview")).toBeNull();
    expect(dock.style.scale).toBe("1.1");
    expect(dock.dataset.dragging).toBe("true");
    expect(dock.dataset.previewPlacement).toBe("right");
    expect(
      screen.getByTestId("favorite-tools-drop-zone-right").dataset.active,
    ).toBe("true");

    fireEvent.pointerMove(moveButton, {
      pointerId: 10,
      clientX: 455,
      clientY: 350,
    });

    expect(dock.dataset.previewPlacement).toBe("left");
    expect(dropZones.dataset.visible).toBe("true");
    expect(dropZones.className).toContain("opacity-100");
    expect(dock.className).not.toContain("opacity-0");
    expect(
      screen.getByTestId("favorite-tools-drop-zone-left").dataset.active,
    ).toBe("true");
    expect(
      screen.getByTestId("favorite-tools-drop-zone-bottom").dataset.active,
    ).toBe("false");

    fireEvent.pointerUp(moveButton, {
      pointerId: 10,
      clientX: 455,
      clientY: 350,
    });
    expect(dock.dataset.placement).toBe("left");
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(dock.dataset.settling).toBe("true");
    expect(dock.style.transform).toBe("translate3d(0px, 0px, 0)");
  });

  it("keeps a side dock inside the top of the viewer near the midpoint", () => {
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
    const shell = document.querySelector<HTMLElement>(
      '[data-favorite-dock-shell="left"]',
    );
    dock.getBoundingClientRect = vi.fn(() => testRect(56, 260.5, 40, 288));
    if (shell?.parentElement) {
      shell.parentElement.getBoundingClientRect = vi.fn(() =>
        testRect(48, 89, 1232, 631),
      );
    }
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 31,
      clientX: 76,
      clientY: 529.5,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 31,
      clientX: 640,
      clientY: 100,
    });

    const translationY = Number(
      dock.style.transform.match(/, ([-\d.]+)px, 0\)/)?.[1],
    );
    expect(260.5 + translationY * 1.1).toBeGreaterThanOrEqual(90);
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
    const rect = (
      left: number,
      top: number,
      width: number,
      height: number,
    ) => ({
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
    expect(dock.className).toContain("bg-transparent");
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
    expect(screen.getByText("6")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Use pinned Pen,/ }));
    expect(onToolChange).toHaveBeenCalledWith("pen");

    fireEvent.click(
      screen.getByRole("button", { name: "Open tool set settings" }),
    );
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dock bottom" }));
    expect(dock.dataset.placement).toBe("bottom");
    expect(
      document.querySelector('[data-favorite-dock-shell="bottom"]')?.className,
    ).not.toContain("px-2");
    expect(dock.className).toContain("px-2");

    fireEvent.click(
      screen.getByRole("button", { name: "Open tool set settings" }),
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
    expect(moveButton.className).toContain("order-5");
    const bottomTransform = dock.style.transform.match(
      /translate3d\(([-\d.]+)px, ([-\d.]+)px/,
    );
    expect(bottomTransform).not.toBeNull();
    expect(Number(bottomTransform?.[1]) * 1.1).toBeCloseTo(-350, 5);
    const boundedY = Number(bottomTransform?.[2]) * 1.1;
    expect(boundedY).toBeCloseTo(305, 5);
    expect(494 + boundedY).toBeLessThanOrEqual(800);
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
    expect(screen.getByTestId("favorite-tools-drop-zones").className).toContain(
      "opacity-0",
    );

    fireEvent.pointerDown(moveButton, {
      pointerId: 2,
      clientX: 500,
      clientY: 740,
    });
    expect(dock.style.transform).toBe("");
    expect(dock.style.scale).toBe("");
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
    const tool = screen.getByRole("button", { name: /^Use pinned Pen,/ });
    expect(tool.getAttribute("aria-pressed")).toBe("true");
    expect(tool.className).toContain("aria-pressed:text-[var(--accent)]");
    expect(dock.textContent).toContain(
      String(pagePxToPt(DEFAULT_STROKE_STYLE_STATE.pen.widthPx)),
    );
    const colorBefore = tool.querySelector<HTMLElement>(
      'span[aria-hidden="true"]',
    )?.style.backgroundColor;
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(screen.getByRole("button", { name: /^Use pinned Pen,/ })).toBe(tool);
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
    expect(dock.style.transform).not.toContain("scale(");

    act(() => vi.advanceTimersByTime(20));
    const duration = Number(
      dock.style.transition.match(/transform (\d+)ms/)?.[1],
    );
    expect(duration).toBeGreaterThanOrEqual(240);
    expect(duration).toBeLessThanOrEqual(320);
    expect(dock.style.transition).toContain(
      "cubic-bezier(0.25, 0.55, 0.35, 1)",
    );
    expect(dock.style.transform).toBe("translate3d(0, 0, 0)");

    act(() => vi.advanceTimersByTime(340));
    expect(screen.getByTestId("favorite-tools-dock")).toBe(dock);
    expect(dock.dataset.dragging).toBe("false");
    expect(dock.dataset.settling).toBe("false");
    expect(dock.style.transform).toBe("");
  });

  it("does not pulse or show drop zones for a click on the drag handle", () => {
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
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 20,
      clientX: 400,
      clientY: 760,
    });
    expect(dock.dataset.dragging).toBe("false");
    expect(dock.style.scale).toBe("");
    expect(
      screen.getByTestId("favorite-tools-drop-zones").dataset.visible,
    ).toBe("false");
    fireEvent.pointerUp(moveButton, {
      pointerId: 20,
      clientX: 400,
      clientY: 760,
    });
    expect(dock.dataset.settling).toBe("false");
    expect(dock.style.transform).toBe("");
  });

  it("keeps the dock edge continuous when the bottom zone activates", () => {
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
      const scale = Number(dock.style.scale || 1);
      const translationY = Number(
        dock.style.transform.match(/, ([-\d.]+)px, 0\)/)?.[1] ?? 0,
      );
      const width = 40 * scale;
      const height = 288 * scale;
      return testRect(
        28 - width / 2,
        350 - height / 2 + translationY * scale,
        width,
        height,
      );
    });
    const shell = document.querySelector<HTMLElement>(
      '[data-favorite-dock-shell="left"]',
    );
    if (shell?.parentElement) {
      shell.parentElement.getBoundingClientRect = vi.fn(() =>
        testRect(0, 0, 1000, 800),
      );
    }
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 21,
      clientX: 20,
      clientY: 200,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 21,
      clientX: 400,
      clientY: 435,
    });
    const outsideY = Number(
      dock.style.transform.match(/, ([-\d.]+)px, 0\)/)?.[1],
    );
    fireEvent.pointerMove(moveButton, {
      pointerId: 21,
      clientX: 400,
      clientY: 436,
    });
    const insideY = Number(
      dock.style.transform.match(/, ([-\d.]+)px, 0\)/)?.[1],
    );
    expect(Math.abs(insideY - outsideY)).toBeLessThan(5);
  });

  it("anchors the bottom edge while a side dock collapses", () => {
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
      const scale = Number(dock.style.scale || 1);
      const translationX = Number(
        dock.style.transform.match(/translate3d\(([-\d.]+)px/)?.[1] ?? 0,
      );
      const translationY = Number(
        dock.style.transform.match(/, ([-\d.]+)px, 0\)/)?.[1] ?? 0,
      );
      const morphTranslationY = Number(
        dock.style.translate.match(/ ([-\d.]+)px$/)?.[1] ?? 0,
      );
      const collapsed = dock.dataset.previewPlacement === "bottom";
      const width = (collapsed ? 126 : 40) * scale;
      const height = (collapsed ? 48 : 288) * scale;
      return testRect(
        28 - width / 2 + translationX * scale,
        350 - height / 2 + translationY * scale + morphTranslationY,
        width,
        height,
      );
    });
    const shell = document.querySelector<HTMLElement>(
      '[data-favorite-dock-shell="left"]',
    );
    if (shell?.parentElement) {
      shell.parentElement.getBoundingClientRect = vi.fn(() =>
        testRect(0, 0, 1000, 800),
      );
    }
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 25,
      clientX: 20,
      clientY: 200,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 25,
      clientX: 400,
      clientY: 436,
    });
    const beforeGuardBottom = dock.getBoundingClientRect().bottom;

    act(() => vi.advanceTimersByTime(20));

    const afterGuardBottom = dock.getBoundingClientRect().bottom;
    expect(afterGuardBottom - beforeGuardBottom).toBeGreaterThan(120);
    expect(afterGuardBottom).toBeCloseTo(744.4, 1);
    expect(dock.style.translate).toBe("0 132px");
  });

  it.each(["left", "right"] as const)(
    "keeps the horizontal grab point fixed during a %s-to-bottom morph",
    (placement) => {
      const store = createFavoriteToolsStore({
        visible: true,
        placement,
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
      const moveButton = screen.getByRole("button", {
        name: "Move pinned tools",
      });
      const readTranslation = () => {
        const match = dock.style.transform.match(
          /translate3d\(([-\d.]+)px, ([-\d.]+)px/,
        );
        return {
          x: Number(match?.[1] ?? 0),
          y: Number(match?.[2] ?? 0),
        };
      };
      dock.getBoundingClientRect = vi.fn(() => {
        const scale = Number(dock.style.scale || 1);
        const translation = readTranslation();
        const horizontal = dock.dataset.previewPlacement === "bottom";
        const width = (horizontal ? 126 : 40) * scale;
        const height = (horizontal ? 48 : 288) * scale;
        const baseLeft =
          placement === "left" ? 56 : 944 - (horizontal ? 126 : 40);
        return testRect(
          baseLeft + translation.x * scale,
          350 - height / 2 + translation.y * scale,
          width,
          height,
        );
      });
      moveButton.getBoundingClientRect = vi.fn(() => {
        const dockBounds = dock.getBoundingClientRect();
        const horizontal = dock.dataset.previewPlacement === "bottom";
        const width = horizontal ? 28 : 32;
        const height = horizontal ? 36 : 32;
        const centerX = horizontal
          ? dockBounds.left + 22
          : dockBounds.left + dockBounds.width / 2;
        return testRect(
          centerX - width / 2,
          dockBounds.bottom - height - 4,
          width,
          height,
        );
      });
      const shell = document.querySelector<HTMLElement>(
        `[data-favorite-dock-shell="${placement}"]`,
      );
      if (shell?.parentElement) {
        shell.parentElement.getBoundingClientRect = vi.fn(() =>
          testRect(0, 0, 1000, 800),
        );
      }
      moveButton.setPointerCapture = vi.fn();
      const initialHandle = moveButton.getBoundingClientRect();
      const startX = initialHandle.left + initialHandle.width / 2 + 5;
      const startY = initialHandle.top + initialHandle.height / 2;

      fireEvent.pointerDown(moveButton, {
        pointerId: placement === "left" ? 31 : 32,
        clientX: startX,
        clientY: startY,
      });
      fireEvent.pointerMove(moveButton, {
        pointerId: placement === "left" ? 31 : 32,
        clientX: 500,
        clientY: 740,
      });

      expect(dock.dataset.previewPlacement).toBe("bottom");
      expect(dock.className).toContain("items-end");
      expect(dock.style.width).toBe("126px");
      expect(dock.style.transition).toContain(
        "width 320ms cubic-bezier(0.4, 0, 0.2, 1)",
      );
      expect(dock.className).toContain("overflow-hidden");
      expect(
        screen.getByTestId("favorite-tools-dock-content").className,
      ).toContain("h-[46px]");
      const morphedHandle = moveButton.getBoundingClientRect();
      expect(morphedHandle.left + morphedHandle.width / 2).toBeCloseTo(495, 5);
    },
  );

  it("finishes an active side-to-bottom morph before starting the drop", () => {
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
      if (dock.dataset.placement === "bottom") {
        return testRect(437, 752, 126, 48);
      }
      if (dock.dataset.previewPlacement === "bottom") {
        return testRect(360, 600, 80, 160);
      }
      return testRect(8, 206, 40, 288);
    });
    Object.defineProperty(dock, "getAnimations", {
      configurable: true,
      value: vi.fn(() => [
        {
          transitionProperty: "height",
          playState: "running",
        } as unknown as Animation,
      ]),
    });
    const shell = document.querySelector<HTMLElement>(
      '[data-favorite-dock-shell="left"]',
    );
    if (shell?.parentElement) {
      shell.parentElement.getBoundingClientRect = vi.fn(() =>
        testRect(0, 0, 1000, 800),
      );
    }
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();

    fireEvent.pointerDown(moveButton, {
      pointerId: 41,
      clientX: 20,
      clientY: 200,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 41,
      clientX: 400,
      clientY: 740,
    });
    fireEvent.pointerUp(moveButton, {
      pointerId: 41,
      clientX: 400,
      clientY: 740,
    });

    expect(dock.dataset.previewPlacement).toBe("bottom");
    expect(dock.dataset.placement).toBe("left");
    expect(dock.dataset.settling).toBe("false");

    fireEvent.transitionEnd(dock, { propertyName: "height" });

    expect(dock.dataset.placement).toBe("bottom");
    expect(dock.dataset.settling).toBe("true");
  });

  it("can start a new drag while the prior drop is settling", () => {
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
    dock.getBoundingClientRect = vi.fn(() =>
      dock.dataset.placement === "bottom"
        ? testRect(400, 752, 126, 48)
        : testRect(8, 206, 40, 288),
    );
    const shell = document.querySelector<HTMLElement>(
      "[data-favorite-dock-shell]",
    );
    if (shell?.parentElement) {
      shell.parentElement.getBoundingClientRect = vi.fn(() =>
        testRect(0, 0, 1000, 800),
      );
    }
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 22,
      clientX: 20,
      clientY: 200,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 22,
      clientX: 400,
      clientY: 740,
    });
    fireEvent.pointerUp(moveButton, {
      pointerId: 22,
      clientX: 400,
      clientY: 740,
    });
    expect(dock.dataset.settling).toBe("true");
    expect(dock.className).not.toContain("pointer-events-none");

    fireEvent.pointerDown(moveButton, {
      pointerId: 23,
      clientX: 450,
      clientY: 760,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 23,
      clientX: 100,
      clientY: 300,
    });
    expect(dock.dataset.dragging).toBe("true");
    expect(dock.dataset.previewPlacement).toBe("left");
  });

  it("moves the dock with arrow keys and exposes preset details", () => {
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
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    fireEvent.keyDown(moveButton, { key: "ArrowLeft" });
    expect(store.getState().placement).toBe("left");
    fireEvent.keyDown(moveButton, { key: "ArrowRight" });
    expect(store.getState().placement).toBe("right");
    fireEvent.keyDown(moveButton, { key: "ArrowDown" });
    expect(store.getState().placement).toBe("bottom");
    const pen = screen.getByRole("button", {
      name: "Use pinned Pen, 3 points, 100% opacity, color #ff0000",
    });
    // The number on the face is the same points, not the stored page pixels.
    expect(pen.textContent).toBe("3");
  });

  it("removes pickup and morph motion when reduced motion is requested", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );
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
    const moveButton = screen.getByRole("button", {
      name: "Move pinned tools",
    });
    moveButton.setPointerCapture = vi.fn();
    fireEvent.pointerDown(moveButton, {
      pointerId: 24,
      clientX: 20,
      clientY: 200,
    });
    fireEvent.pointerMove(moveButton, {
      pointerId: 24,
      clientX: 200,
      clientY: 300,
    });
    expect(dock.style.scale).toBe("1");
    expect(dock.style.transition).toBe("none");
  });

  it("moves focus through the options menu with arrow keys", async () => {
    vi.useFakeTimers();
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
    const trigger = screen.getByRole("button", {
      name: "Open tool set settings",
    });
    fireEvent.click(trigger);
    act(() => vi.advanceTimersByTime(1));
    const activeToolSet = screen.getByRole("menuitemradio", {
      name: "Favorites",
    });
    expect(document.activeElement).toBe(activeToolSet);
    fireEvent.keyDown(activeToolSet, { key: "ArrowDown" });
    expect(document.activeElement).toBe(
      screen.getByRole("menuitemradio", { name: "Dock left" }),
    );
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    await act(async () => Promise.resolve());
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("names a pinned preset in the shared tooltip", () => {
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
    const tool = screen.getByRole("button", { name: /^Use pinned Pen,/ });
    expect(tool.closest("[data-tip]")?.getAttribute("data-tip")).toBe("Pen · 3 pt");
    expect(tool.hasAttribute("title")).toBe(false);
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
      screen.getByRole("button", { name: "Open tool set settings" }),
    );
    expect(
      screen.getAllByRole("menuitemradio", { name: /^Dock / }),
    ).toHaveLength(3);
    expect(screen.queryByText("Dock floating")).toBeNull();
  });

  it("puts compact tool set settings first and manages named sets", () => {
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

    const settings = screen.getByRole("button", {
      name: "Open tool set settings",
    });
    expect(settings.className).toContain("order-1");
    expect(
      screen.getByRole("button", { name: "Move pinned tools" }).className,
    ).toContain("order-5");

    fireEvent.click(settings);
    expect(screen.getByText("Tool sets")).toBeTruthy();
    expect(screen.queryByText("Add or manage pinned tools")).toBeNull();

    const edit = screen.getByRole("menuitem", { name: "Edit pinned tools" });
    const hide = screen.getByRole("menuitem", { name: "Hide pinned tools" });
    expect(edit.textContent).toBe("");
    expect(hide.textContent).toBe("");

    fireEvent.click(
      screen.getByRole("menuitem", {
        name: "Create blank tool set",
      }),
    );
    expect(store.getState().favorites).toEqual([]);
    expect(screen.getByTestId("favorite-tools-dock")).toBeTruthy();
    expect(screen.getByText("Pin a tool")).toBeTruthy();
    expect(
      screen.getByRole("menuitemradio", { name: "Tool set 2" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("menuitem", { name: "Edit tool sets" }));
    expect(
      screen.getByRole("button", { name: "Reorder Tool set 2" }),
    ).toBeTruthy();
    const rename = screen.getByRole("menuitem", { name: "Rename Tool set 2" });
    const actions = screen.getByRole("button", {
      name: "More actions for Tool set 2",
    });
    expect(actions).toBeTruthy();
    expect(rename.previousElementSibling).toBe(
      screen.getByRole("button", { name: "Reorder Tool set 2" }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Delete Tool set 2" }),
    ).toBeNull();

    fireEvent.click(rename);
    const nameInput = screen.getByRole("textbox", { name: "Tool set name" });
    fireEvent.change(nameInput, { target: { value: "Engineering" } });
    fireEvent.keyDown(nameInput, { key: "Enter" });
    expect(
      screen.getByRole("menuitem", { name: "Rename Engineering" }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "More actions for Engineering" }),
    );
    expect(
      screen.getByRole("menu", { name: "Actions for Engineering" }),
    ).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Duplicate" }), {
      key: "Escape",
    });
    expect(
      screen.queryByRole("menu", { name: "Actions for Engineering" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "More actions for Engineering" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(
      screen.getByRole("button", {
        name: "More actions for Engineering copy",
      }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", {
        name: "More actions for Engineering copy",
      }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(
      screen.getByRole("group", { name: "Confirm delete Engineering copy" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm delete Engineering copy" }),
    );
    expect(
      screen.queryByRole("button", {
        name: "More actions for Engineering copy",
      }),
    ).toBeNull();
  });

  it("keeps a settings control while opening its compact menu and edit mode", () => {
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
      screen.getByRole("button", { name: "Open tool set settings" }),
    );
    expect(
      screen.getByRole("button", { name: "Close tool set settings" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Close tool set settings" }),
    );
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Open tool set settings" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Edit pinned tools" }),
    );
    expect(
      screen.getByRole("button", { name: "Remove pinned Pen" }),
    ).toBeTruthy();
    // The cross takes the corner the width number sits in.
    const pen = screen.getByRole("button", { name: /^Use pinned Pen/ });
    expect(pen.textContent).toBe("");
    fireEvent.click(
      screen.getByRole("button", { name: "Open tool set settings" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Done editing pinned tools" }),
    );
    expect(
      screen.queryByRole("button", { name: "Remove pinned Pen" }),
    ).toBeNull();
    expect(pen.textContent).toMatch(/\d/);
  });

  it("lets a bare-page press through while editing pinned tools, and Escape ends editing", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [penFavorite],
    });
    const surface = document.createElement("div");
    surface.setAttribute("data-mobile-pdf-surface", "");
    surface.setAttribute("data-interaction-mode", "pen");
    const paper = document.createElement("div");
    surface.appendChild(paper);
    document.body.appendChild(surface);
    const drew = vi.fn();
    paper.addEventListener("pointerdown", drew);
    try {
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
        screen.getByRole("button", { name: "Open tool set settings" }),
      );
      fireEvent.click(
        screen.getByRole("menuitem", { name: "Edit pinned tools" }),
      );
      expect(screen.queryByRole("menu")).toBeNull();

      const press = new window.PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        isPrimary: true,
        pointerType: "mouse",
      });
      paper.dispatchEvent(press);
      expect(drew).toHaveBeenCalledTimes(1);
      expect(press.defaultPrevented).toBe(false);
      expect(
        screen.getByRole("button", { name: "Remove pinned Pen" }),
      ).toBeTruthy();

      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(
        screen.queryByRole("button", { name: "Remove pinned Pen" }),
      ).toBeNull();
    } finally {
      surface.remove();
    }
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
      screen.getByRole("button", { name: "Open tool set settings" }),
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

  it("drags a pinned tool to a new slot without picking it", () => {
    const onToolChange = vi.fn();
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [
        { id: "a", tool: "pen", label: "Pen" },
        { id: "b", tool: "text", label: "Text" },
        { id: "c", tool: "shape-rect", label: "Rectangle" },
      ],
    });
    render(
      <FavoriteToolsDock
        activeTool="select"
        onToolChange={onToolChange}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );
    const slots = [
      ...document.querySelectorAll<HTMLElement>("[data-favorite-slot]"),
    ];
    slots.forEach((slot, index) => {
      slot.getBoundingClientRect = vi.fn(() =>
        testRect(100 + index * 34, 10, 32, 32),
      );
    });
    const pen = screen.getByRole("button", { name: /Use pinned Pen/ });
    fireEvent.pointerDown(pen, {
      pointerId: 7,
      button: 0,
      pointerType: "mouse",
      clientX: 116,
      clientY: 26,
    });
    fireEvent.pointerMove(window, { pointerId: 7, clientX: 190, clientY: 26 });
    expect(slots[0]?.style.transform).toContain("translateX(74px)");
    expect(slots[1]?.style.transform).toBe("translateX(-34px)");
    fireEvent.pointerUp(window, { pointerId: 7, clientX: 190, clientY: 26 });
    fireEvent.click(pen);
    expect(store.getState().favorites.map((f) => f.id)).toEqual(["b", "c", "a"]);
    expect(onToolChange).not.toHaveBeenCalled();
  });

  it("lifts a pinned tool only after a finger holds it", () => {
    vi.useFakeTimers();
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [
        { id: "a", tool: "pen", label: "Pen" },
        { id: "b", tool: "text", label: "Text" },
      ],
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
    const slots = [
      ...document.querySelectorAll<HTMLElement>("[data-favorite-slot]"),
    ];
    slots.forEach((slot, index) => {
      slot.getBoundingClientRect = vi.fn(() =>
        testRect(100 + index * 34, 10, 32, 32),
      );
    });
    const pen = screen.getByRole("button", { name: /Use pinned Pen/ });
    // A quick swipe scrolls: nothing moves.
    fireEvent.pointerDown(pen, { pointerId: 1, button: 0, pointerType: "touch", clientX: 116, clientY: 26 });
    fireEvent.pointerMove(window, { pointerId: 1, pointerType: "touch", clientX: 160, clientY: 26 });
    fireEvent.pointerUp(window, { pointerId: 1, pointerType: "touch", clientX: 160, clientY: 26 });
    expect(store.getState().favorites.map((f) => f.id)).toEqual(["a", "b"]);
    // Held, then dragged: it moves.
    fireEvent.pointerDown(pen, { pointerId: 2, button: 0, pointerType: "touch", clientX: 116, clientY: 26 });
    act(() => {
      vi.advanceTimersByTime(320);
    });
    fireEvent.pointerMove(window, { pointerId: 2, pointerType: "touch", clientX: 160, clientY: 26 });
    fireEvent.pointerUp(window, { pointerId: 2, pointerType: "touch", clientX: 160, clientY: 26 });
    expect(store.getState().favorites.map((f) => f.id)).toEqual(["b", "a"]);
  });

  it("moves a pinned tool with Alt+arrow keys", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "right",
      favorites: [
        { id: "a", tool: "pen", label: "Pen" },
        { id: "b", tool: "text", label: "Text" },
      ],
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
    fireEvent.keyDown(screen.getByRole("button", { name: /Use pinned Pen/ }), {
      key: "ArrowDown",
      altKey: true,
    });
    expect(store.getState().favorites.map((f) => f.id)).toEqual(["b", "a"]);
  });
});

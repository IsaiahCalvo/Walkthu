// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LaserRulerRailButtons } from "./laser-ruler-rail-buttons";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { setRulerOn, setRulerPlace } from "./ruler";

const flags = new Set(["laser-pointer", "ruler"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  setRulerOn(false);
  setRulerPlace(null);
  flags.clear();
  flags.add("laser-pointer");
  flags.add("ruler");
});

function renderRail(isActive = true) {
  const onViewportDown = vi.fn();
  const utils = render(
    <ViewerActiveStateProvider value={{ walkthroughId: "w", isActive }}>
      <div data-popup-portal>
        <LaserRulerRailButtons />
        <div data-testid="viewer-viewport" onPointerDown={onViewportDown}>
          <div data-testid="page" />
        </div>
      </div>
    </ViewerActiveStateProvider>,
  );
  return { ...utils, onViewportDown };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("LaserRulerRailButtons", () => {
  it("shows nothing while both flags are off", async () => {
    flags.clear();
    renderRail();
    await flush();
    expect(screen.queryByRole("button", { name: "Laser pointer" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ruler" })).toBeNull();
  });

  it("puts the ruler over the drawing and away again", async () => {
    renderRail();
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Ruler" }));
    expect(screen.getByRole("group", { name: /Ruler, 0 degrees/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Put the ruler away" }));
    expect(screen.queryByRole("group", { name: /Ruler/ })).toBeNull();
  });

  it("turns the ruler with the keyboard", async () => {
    renderRail();
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Ruler" }));
    const turn = screen.getByRole("slider", { name: "Turn the ruler" });
    fireEvent.keyDown(turn, { key: "ArrowUp", shiftKey: true });
    expect(screen.getByRole("group", { name: /Ruler, 15 degrees/ })).toBeTruthy();
  });

  it("keeps laser presses away from the drawing tools", async () => {
    const { onViewportDown } = renderRail();
    await flush();
    const page = screen.getByTestId("page");
    fireEvent.pointerDown(page, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    expect(onViewportDown).toHaveBeenCalledTimes(1);

    const laser = screen.getByRole("button", { name: "Laser pointer" });
    fireEvent.click(laser);
    expect(laser.getAttribute("aria-pressed")).toBe("true");
    fireEvent.pointerDown(page, { button: 0, pointerId: 2, clientX: 10, clientY: 10 });
    expect(onViewportDown).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-laser-layer]")).not.toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(laser.getAttribute("aria-pressed")).toBe("false");
    fireEvent.pointerDown(page, { button: 0, pointerId: 3, clientX: 5, clientY: 5 });
    expect(onViewportDown).toHaveBeenCalledTimes(2);
  });

  it("does not show the ruler on a viewer in the background", async () => {
    renderRail(false);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Ruler" }));
    expect(screen.queryByRole("group", { name: /Ruler/ })).toBeNull();
  });
});

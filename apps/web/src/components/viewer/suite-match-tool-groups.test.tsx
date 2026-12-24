// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

const flags = new Set<string>();
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

import { ViewerToolbar, type ToolId } from "./viewer-toolbar";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { LaserRulerRailButtons } from "./laser-ruler-rail-buttons";
import { isLaserOn, setLaserOn } from "./laser-switch";
import { isRulerOn, setRulerOn, setRulerPlace } from "./ruler";

afterEach(() => {
  cleanup();
  flags.clear();
  setLaserOn(false);
  setRulerOn(false);
  setRulerPlace(null);
});

function Harness({ withRail = false, initialTool = "pen" as ToolId }) {
  const [activeTool, setActiveTool] = useState<ToolId>(initialTool);
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <div data-popup-portal>
        <ViewerToolbar activeTool={activeTool} onToolChange={setActiveTool} />
        {withRail ? (
          <div data-testid="left-rail">
            <LaserRulerRailButtons />
          </div>
        ) : null}
        <div data-testid="viewer-viewport">
          <div data-testid="page" />
        </div>
      </div>
    </ViewerActiveStateProvider>
  );
}

async function renderHarness(props: { withRail?: boolean; initialTool?: ToolId } = {}) {
  render(<Harness {...props} />);
  // The flags load a tick after mounting.
  await act(async () => {
    await Promise.resolve();
  });
}

function setRowNames() {
  return Array.from(screen.getByTestId("viewer-set-tools").querySelectorAll("button")).map((button) =>
    button.getAttribute("aria-label"),
  );
}

describe("tool groups (Nightly suite-match)", () => {
  it("flag off: the Draw row is Pen, Highlighter, Eraser and the switches stay on the rail", async () => {
    flags.add("laser-pointer");
    flags.add("ruler");
    await renderHarness({ withRail: true });
    expect(setRowNames()).toEqual(["Pen tool", "Highlighter tool", "Eraser tool"]);
    const rail = screen.getByTestId("left-rail");
    expect(within(rail).getByRole("button", { name: "Laser pointer" })).toBeTruthy();
    expect(within(rail).getByRole("button", { name: "Ruler" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Measure tools" }));
    expect(setRowNames()).toEqual([
      "Measure length tool",
      "Measure area tool",
      "Measure perimeter tool",
      "Measure angle tool",
      "Measure polylength tool",
      "Measure wall area tool",
      "Measure volume tool",
      "Counter tool",
      "Page scale",
    ]);
  });

  it("flag on: Pen, Highlighter, Eraser, then the Laser pointer; the Ruler is last in Measure", async () => {
    flags.add("suite-match");
    flags.add("laser-pointer");
    flags.add("ruler");
    await renderHarness({ withRail: true });
    expect(setRowNames()).toEqual(["Pen tool", "Highlighter tool", "Eraser tool", "Laser pointer"]);

    // The switches moved off the rail; nothing is drawn twice.
    const rail = screen.getByTestId("left-rail");
    expect(within(rail).queryByRole("button")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Laser pointer" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Measure tools" }));
    expect(setRowNames()).toEqual([
      "Page scale",
      "Measure length tool",
      "Measure polylength tool",
      "Measure perimeter tool",
      "Measure area tool",
      "Measure wall area tool",
      "Measure volume tool",
      "Measure angle tool",
      "Counter tool",
      "Ruler",
    ]);
    expect(screen.getAllByRole("button", { name: "Ruler" })).toHaveLength(1);
  });

  it("flag on: the moved switches work the rail's layers and never arm a tool", async () => {
    flags.add("suite-match");
    flags.add("laser-pointer");
    flags.add("ruler");
    await renderHarness({ withRail: true });

    const laser = screen.getByRole("button", { name: "Laser pointer" });
    fireEvent.click(laser);
    expect(isLaserOn()).toBe(true);
    expect(laser.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("viewer-viewport").getAttribute("data-laser-pointer")).toBe("true");
    // Only the laser lights while it is on, as in Survey.
    const pen = screen.getByRole("button", { name: "Pen tool" });
    expect(pen.getAttribute("aria-pressed")).toBe("false");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(isLaserOn()).toBe(false);
    expect(laser.getAttribute("aria-pressed")).toBe("false");
    // The armed tool is still the Pen.
    expect(pen.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("viewer-viewport").hasAttribute("data-laser-pointer")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Measure tools" }));
    fireEvent.click(screen.getByRole("button", { name: "Ruler" }));
    expect(isRulerOn()).toBe(true);
    expect(screen.getByRole("group", { name: /Ruler, 0 degrees/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Measure length tool" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("flag on: a switch whose own flag is off does not show", async () => {
    flags.add("suite-match");
    await renderHarness();
    expect(setRowNames()).toEqual(["Pen tool", "Highlighter tool", "Eraser tool"]);
    fireEvent.click(screen.getByRole("button", { name: "Measure tools" }));
    expect(setRowNames()).not.toContain("Ruler");
  });
});

// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));

import { isLaserOn, setLaserOn } from "./laser-switch";
import { ViewerToolbar, type ToolId } from "./viewer-toolbar";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { createFavoriteToolsStore } from "./favorite-tools-store";
import { DEFAULT_STROKE_STYLE_STATE } from "./stroke-layer/stroke-style-store";

let pickTool: (tool: ToolId) => void = () => {};
function ToolbarHarness() {
  const [activeTool, setActiveTool] = useState<ToolId>("pen");
  pickTool = setActiveTool;
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <ViewerToolbar activeTool={activeTool} onToolChange={setActiveTool} />
    </ViewerActiveStateProvider>
  );
}
const button = (name: string) => screen.getByRole("button", { name });
const lit = (name: string) => button(name).getAttribute("aria-pressed") === "true";

afterEach(() => {
  cleanup();
  setLaserOn(false);
});

describe("ViewerToolbar laser pointer", () => {
  it("is the one lit tool while on, and any tool picked puts it down", () => {
    render(<ToolbarHarness />);
    expect(lit("Pen tool")).toBe(true);

    fireEvent.click(button("Laser pointer"));
    expect(lit("Laser pointer")).toBe(true);
    expect(lit("Pen tool")).toBe(false);

    // The tool that was in use before.
    fireEvent.click(button("Pen tool"));
    expect(isLaserOn()).toBe(false);
    expect(lit("Pen tool")).toBe(true);

    // Another one, and one picked by its key or from a pin.
    fireEvent.click(button("Laser pointer"));
    fireEvent.click(button("Highlighter tool"));
    expect(isLaserOn()).toBe(false);
    fireEvent.click(button("Laser pointer"));
    act(() => pickTool("eraser"));
    expect(isLaserOn()).toBe(false);
  });

  it("leaves the pinned Pen unlit while on, and a tap on it puts the laser down", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "right",
      favorites: [
        { id: "pin", tool: "pen", label: "Pen", strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen },
      ],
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
    const pin = screen.getByRole("button", { name: /pinned Pen/ });
    expect(pin.getAttribute("aria-pressed")).toBe("true");
    act(() => setLaserOn(true));
    expect(pin.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(pin);
    expect(isLaserOn()).toBe(false);
    expect(pin.getAttribute("aria-pressed")).toBe("true");
  });
});

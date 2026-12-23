// @vitest-environment jsdom
// Walkthru #953 (suite keyboard pass, Dec 8): Tab went through the pinned
// tools bar as Move (bottom), the pin, + and Settings (top), and through the
// zoom buttons as Zoom out (bottom) before Zoom in (top). CSS `order` drew
// them one way and the markup read the other. The markup now follows the
// screen, so Tab does too.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { createFavoriteToolsStore } from "./favorite-tools-store";
import { DEFAULT_STROKE_STYLE_STATE } from "./stroke-layer/stroke-style-store";
import { ZoomPercentControl } from "./zoom-percent-control";

afterEach(cleanup);

function tabOrder(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>("button:not([disabled])")).map(
    (button) => button.getAttribute("aria-label") ?? "",
  );
}

describe("Tab follows the screen (#953)", () => {
  it("goes through the pinned tools bar as drawn: Settings, the pins, +, then Move", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "right",
      favorites: [{ id: "default-pen", tool: "pen" as const, label: "Pen", strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen }],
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
    const content = screen.getByTestId("favorite-tools-dock-content");
    const order = tabOrder(content);
    const at = (pattern: RegExp) => order.findIndex((label) => pattern.test(label));
    expect(at(/tool set settings/)).toBe(0);
    expect(at(/Pen/)).toBeGreaterThan(at(/tool set settings/));
    expect(at(/^Pin the tool in use$/)).toBeGreaterThan(at(/Pen/));
    expect(order[order.length - 1]).toBe("Move pinned tools");
  });

  it("puts Zoom in first on the closed rail, where it stands on top", () => {
    render(<ZoomPercentControl percentValue={100} railOpen={false} onZoomIn={() => undefined} onZoomOut={() => undefined} onZoomPercentChange={() => undefined} />);
    const buttons = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    expect(buttons).toEqual(["Zoom in", "Zoom 100%", "Zoom out"]);
  });

  it("puts Zoom out first in a row, where it stands on the left", () => {
    render(<ZoomPercentControl percentValue={100} railOpen onZoomIn={() => undefined} onZoomOut={() => undefined} onZoomPercentChange={() => undefined} />);
    const buttons = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    expect(buttons).toEqual(["Zoom out", "Zoom 100%", "Zoom in"]);
  });
});

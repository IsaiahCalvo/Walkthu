// @vitest-environment jsdom
// Walkthru #953 (suite keyboard pass, Dec 8): Tab went through the pinned
// tools bar as Move (bottom), the pin, + and Settings (top), and through the
// zoom buttons as Zoom out (bottom) before Zoom in (top). CSS `order` drew
// them one way and the markup read the other. The markup now follows the
// screen, so Tab does too.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PinnedToolsDock } from "./pinned-tools-dock";
import { createWalkthruPinnedToolsStore } from "./pinned-tools";
import { ZoomPercentControl } from "./zoom-percent-control";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function tabOrder(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>("button:not([disabled])")).map(
    (button) => button.getAttribute("aria-label") ?? "",
  );
}

describe("Tab follows the screen (#953)", () => {
  it("goes through the pinned tools bar as drawn: the pins, +, its menu, then Move", () => {
    const store = createWalkthruPinnedToolsStore();
    store.addPin({ id: "pen", kind: "pen", style: { strokeColor: "#ff0000", strokeWidth: 3 } });
    render(
      <PinnedToolsDock
        activeTool="select"
        onToolChange={() => undefined}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => undefined}
        store={store}
      />,
    );
    expect(tabOrder(screen.getByRole("toolbar", { name: "Pinned tools" }))).toEqual([
      "Pinned Pen, red, 3 pt",
      "Pin a tool",
      "Pinned tools menu",
      "Move pinned tools",
    ]);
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

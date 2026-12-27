// @vitest-environment jsdom
// Walkthru #957 (tester on PR 956): hold-Space-to-pan cancelled Space on
// every button in a walk, so Space pressed nothing (Share, User menu, View).
// A control reached with the keyboard now takes Space; one last clicked with
// the mouse still lets Space pan.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useViewerToolState } from "./use-viewer-tool-state";

function Harness() {
  const { activeTool } = useViewerToolState({ initialTool: "select", readonly: false, isActive: true });
  return (
    <div>
      <span data-testid="tool">{activeTool}</span>
      <button type="button">Share</button>
    </div>
  );
}

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-focus-ring");
});

/** Space down on `target`; true when the page let it through. */
function spaceOn(target: Element) {
  return fireEvent.keyDown(target, { key: " ", code: "Space" });
}

describe("Space on a button in a walk (#957)", () => {
  it("presses a button reached with the keyboard instead of starting a pan", () => {
    render(<Harness />);
    document.documentElement.setAttribute("data-focus-ring", "keyboard");
    const share = screen.getByRole("button", { name: "Share" });
    share.focus();
    expect(spaceOn(share)).toBe(true);
    expect(screen.getByTestId("tool").textContent).toBe("select");
  });

  it("still pans when the button was last clicked with the mouse", () => {
    render(<Harness />);
    document.documentElement.setAttribute("data-focus-ring", "pointer");
    const share = screen.getByRole("button", { name: "Share" });
    share.focus();
    expect(spaceOn(share)).toBe(false);
    expect(screen.getByTestId("tool").textContent).toBe("pan");
    // A drag makes it a pan, not a tap.
    fireEvent.pointerDown(document.body);
    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("tool").textContent).toBe("select");
  });
});

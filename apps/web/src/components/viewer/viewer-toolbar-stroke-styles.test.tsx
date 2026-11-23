// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";
import { ViewerToolbar } from "./viewer-toolbar";

afterEach(cleanup);

describe("viewer saved-stroke style controls", () => {
  it("dispatches a bounded restyle request only from the active exact viewer", () => {
    const listener = vi.fn();
    const remove = addWalkthroughEventListener(
      "walkthrough.stroke.style.requested",
      ({ detail }) => listener(detail),
    );
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    act(() => {
      dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
        walkthroughId: "walk-a",
        selection: { kind: "pen", color: "#000000", widthPx: 2 },
      });
    });
    act(() => {
      dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
        walkthroughId: "walk-in-a-different-tab",
        selection: null,
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "Red" }));
    expect(listener).toHaveBeenCalledWith({
      walkthroughId: "walk-a",
      patch: expect.objectContaining({ color: "#ff0000" }),
    });
    remove();
  });

  it("shows no controls without selection and uses selected highlighter state", () => {
    const { rerender } = render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    expect(screen.queryByText("Select a stroke")).toBeNull();
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
    expect(screen.queryByRole("button", { name: "Red" })).toBeNull();

    act(() => {
      dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
        walkthroughId: "walk-a",
        selection: { kind: "highlighter", color: "#22d3ee", widthPx: 20 },
      });
    });
    // The highlighter keeps its own quick colours; a colour outside them
    // marks the custom disc, as in Survey.
    expect(screen.getByTestId("stroke-style-panel")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Yellow" })).not.toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Custom color" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "Width: 15 pt" })).not.toBeNull();

    rerender(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="pan" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    expect(screen.getByTestId("stroke-style-panel")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Highlighter tool" }).getAttribute("aria-pressed")).toBe("true");

    rerender(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    expect(
      screen
        .getByRole("button", { name: "Custom color" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("moves eraser controls out of the side toolbar and hides mutation styles in readonly", () => {
    const { rerender } = render(
      <ViewerToolbar activeTool="eraser" onToolChange={() => {}} />,
    );
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();

    rerender(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerModeProvider>,
    );
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
  });

  it("moves shape controls out of the side toolbar", () => {
    render(<ViewerToolbar activeTool="shape-arrow" onToolChange={() => {}} />);
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
  });

  it("never exposes shape mutation styles in readonly mode", () => {
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerToolbar activeTool="shape-rect" onToolChange={() => {}} />
      </ViewerModeProvider>,
    );
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
  });
});
